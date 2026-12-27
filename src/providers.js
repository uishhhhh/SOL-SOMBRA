import {madrid,santiago,spain,scale,dist,inRing,scene} from './geometry.js';
const memory=new Map();
export async function fetchData(url,signal,ms=6500,mode='json',opts={}){
  const c=new AbortController(), abort=()=>c.abort();
  if(signal?.aborted)throw new DOMException('Cancelado','AbortError');
  signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,ms);
  try{
    const r=await fetch(url,{...opts,signal:c.signal,credentials:'omit'});
    if(!r.ok)throw Error('HTTP '+r.status);
    return await r[mode]();
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
export function localFile(name){
  if(!memory.has(name)){
    const job=fetchData('./datos/'+name+'.bin?v=261227',null,9500,'arrayBuffer').then(async bytes=>{
      const r=new Response(new Response(bytes).body.pipeThrough(new DecompressionStream('gzip')));
      return name.startsWith('sol')?new Uint8Array(await r.arrayBuffer()):r.json();
    }).catch(e=>{memory.delete(name);throw e});
    memory.set(name,job);
    if(memory.size>17)memory.delete(memory.keys().next().value);
  }
  return memory.get(name);
}
// Prismas solares con medianeras disueltas. Coordenadas relativas en millonésimas de grado.
const models={};
export function decodeCell(bytes,start,len,box,out){
  let j=start;
  const end=start+len;
  function read(){
    let value=0,shift=0;
    for(;;){
      if(j>=end||j>=bytes.length||shift>=32)throw Error('Modelo incompleto');
      const b=bytes[j++];value|=(b&127)<<shift;
      if(b<128)return value;
      shift+=7;
    }
  }
  const delta=()=>{const v=read();return (v>>>1)^-(v&1)};
  while(j<end){
    const h=read(),n=read(),rings=[];
    let left=Infinity,top=-Infinity,right=-Infinity,bottom=Infinity;
    for(let i=0;i<n;i++){
      const num=read(),ring=[];
      let a=0,b=0;
      for(let k=0;k<num;k++){
        a+=delta();b+=delta();
        const x=a/1e6,y=b/1e6;
        left=Math.min(x,left);right=Math.max(x,right);bottom=Math.min(y,bottom);top=Math.max(y,top);
        ring.push([x,y]);
      }
      rings.push(ring);
    }
    if(left<=box[2]&&bottom<=box[3]&&right>=box[0]&&top>=box[1])out.push({rings,h,quality:'plantas'});
  }
}
async function localSolar(p,r,signal){
  const dir=santiago(p)?'sol-santiago':'sol';
  const model=models[dir]??=await fetchData('./datos/'+dir+'/indice.json?v=261227',signal);
  const box=bounds(p,r),entries=[];
  const cells=model.celdas.filter(([a,b,c,d])=>a<=box[2]&&b<=box[3]&&c>=box[0]&&d>=box[1]);
  const packs=new Map();
  await Promise.all([...new Set(cells.map(c=>c[4]))].map(async id=>packs.set(id,await localFile(dir+'/'+id))));
  for(const [,,,,id,start,length] of cells){
    if(signal.aborted)throw new DOMException('Cancelado','AbortError');
    decodeCell(packs.get(id),start,length,box,entries);
  }
  if(!entries.length)throw Error('Sin modelo de esta zona');
  return {entries,source:'Modelo solar · plantas del Catastro · '+model.fecha,radius:r};
}
let sources;
async function trees(p,radius,signal){
  if(!madrid(p))return [];
  sources??=await fetchData('./datos/fuentes.json?v=261227',signal);
  const out=[],k=scale(p);
  for(const key of sources.zonas){
    const [a,b]=key.split('_').map(Number);
    const low=a*.065,left=b*.075;
    if(p[1]<low-radius/k[1]||p[1]>low+.065+radius/k[1]||p[0]<left-radius/k[0]||p[0]>left+.075+radius/k[0])continue;
    const points=await localFile('arboles'+key);
    for(const [lat,lon,height] of points){
      if(Math.abs(lon/1e5-p[0])*k[0]<radius&&Math.abs(lat/1e5-p[1])*k[1]<radius)
        out.push([lon/1e5,lat/1e5,height/2]);
    }
  }
  return out;
}
export function bounds(p,r){
  const [dx,dy]=scale(p).map(k=>r/k);
  return [p[0]-dx,p[1]-dy,p[0]+dx,p[1]+dy].map(v=>+v.toFixed(7));
}
async function terrain(p,r,signal,timeout){
  if(!spain(p))return null;
  const n=Math.min(218,Math.ceil(r*2/5));
  const args=new URLSearchParams({SERVICE:'WCS',VERSION:'1.0.0',REQUEST:'GetCoverage',COVERAGE:'Elevacion4258_5',CRS:'EPSG:4258',BBOX:bounds(p,r).join(','),WIDTH:n,HEIGHT:n,FORMAT:'ArcGrid'});
  const src=await fetchData('https://servicios.idee.es/wcs-inspire/mdt?'+args,signal,timeout,'text');
  const data=src.trim().split(/\r?\n/).filter(line=>/^\s*[-0-9]/.test(line)).join(' ').trim().split(/\s+/).map(Number);
  if(data.length!==n*n)return null;
  const good=data.filter(v=>v>-200&&v<5000);
  if(good.length<n*n*.95)return null;
  return {data:Float32Array.from(data),n,span:r*2,mean:good.reduce((a,b)=>a+b)/good.length};
}
export function cityBlocks(collection){
  const out=[];
  for(const f of collection.features||[]){
    const g=f.geometry,t=f.properties;
    if(!g||!(t?.ALTURA>0&&t.ALTURA<600))continue;
    const polys=g.type==='MultiPolygon'?g.coordinates:g.type==='Polygon'?[g.coordinates]:[];
    for(const rings of polys)out.push({rings,h:+t.ALTURA,z:+t.Z_EDIFICIO_CAMBIO_ALTURA,quality:'altura municipal'});
  }
  return out;
}
async function municipal(p,r,signal){
  const entries=[], seen=new Set();
  for(let page=0;page<6;page++){
    const args=new URLSearchParams({geometry:bounds(p,r).join(','),geometryType:'esriGeometryEnvelope',inSR:4326,spatialRel:'esriSpatialRelIntersects',returnGeometry:true,outSR:4326,returnZ:false,returnM:false,outFields:'ALTURA,Z_EDIFICIO_CAMBIO_ALTURA,OBJECTID,ID_3D',orderByFields:'OBJECTID',resultRecordCount:2000,resultOffset:2000*page,f:'geojson'});
    const result=await fetchData('https://sigma.madrid.es/hosted/rest/services/CARTOGRAFIA/EDIFICIOS_ALTURAS/MapServer/0/query?'+args,signal,5000);
    if(!result.features||!result.features.length)break;
    const id=result.features[0].properties.OBJECTID;
    if(seen.has(id))throw Error('Paginación incompleta');
    seen.add(id);
    entries.push(...cityBlocks(result));
    if(!result.exceededTransferLimit&&!result.properties?.exceededTransferLimit&&result.features.length<2000)break;
    if(page===5)throw Error('Zona demasiado extensa');
  }
  if(!entries.length)throw Error('Faltan alturas municipales');
  return {entries,source:'Ayuntamiento de Madrid',radius:r};
}
export function parseCatastro(xml){
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  const all=(el,key)=>Array.from(el.getElementsByTagNameNS('*',key)),out=[];
  for(const part of all(doc,'BuildingPart')){
    const floors=Number(all(part,'numberOfFloorsAboveGround')[0]?.textContent);
    if(!(floors>0&&floors<180))continue;
    for(const patch of [...all(part,'PolygonPatch'),...all(part,'Polygon')]){
      const rings=[];
      for(const edge of [...all(patch,'exterior'),...all(patch,'interior')]){
        const list=all(edge,'posList')[0];if(!list)continue;
        const values=list.textContent.trim().split(/\s+/).map(Number), ring=[];
        for(let i=0;i<values.length-1;i+=Number(list.getAttribute('srsDimension'))===3?3:2)ring.push([values[i+1],values[i]]);
        if(ring.length>=3)rings.push(ring);
      }
      if(rings.length)out.push({rings,h:floors*3,quality:'plantas'});
    }
  }
  if(doc.querySelector('parsererror')||all(doc,'ExceptionReport').length||out.length>=5000)throw Error('Catastro incompleto');
  return out;
}
async function cadastre(p,r,signal){
  const [a,b,c,d]=bounds(p,r);
  const args=new URLSearchParams({service:'WFS',version:'2.0.0',request:'GetFeature',typeNames:'bu:BuildingPart',srsName:'EPSG:4326',bbox:[b,a,d,c,'urn:ogc:def:crs:EPSG::4326'].join(',')});
  const xml=await fetchData('https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?'+args,signal,22000,'text');
  const entries=parseCatastro(xml);
  if(!entries.length)throw Error('Faltan plantas');
  return {entries,source:'Catastro · plantas estimadas',radius:r};
}
export async function overpass(query,signal,ms=10500){
  let data;
  const body=new URLSearchParams({data:query}).toString();
  try{
    data=await fetchData('https://overpass.private.coffee/api/interpreter?'+body,signal,ms);
  }catch(e){
    if(signal?.aborted||/429/.test(e.message))throw e;
    data=await fetchData('https://overpass-api.de/api/interpreter?'+body,signal,8500);
  }
  if(data.remark||!data.elements)throw Error('Respuesta incompleta');
  return data.elements;
}
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
function ringsOf(segments){
  const pending=segments.map(r=>r.slice()),out=[];
  while(pending.length){
    let ring=pending.pop();
    while(!same(ring[0],ring.at(-1))){
      const i=pending.findIndex(r=>same(r[0],ring.at(-1))||same(r.at(-1),ring.at(-1)));
      if(i<0)break;
      const r=pending.splice(i,1)[0];if(!same(r[0],ring.at(-1)))r.reverse();
      ring=ring.concat(r.slice(1));
    }
    if(ring.length>3&&same(ring[0],ring.at(-1)))out.push(ring);
  }
  return out;
}
function height(value){
  const m=String(value??'').trim().match(/^(\d+(?:[.,]\d+)?)\s*(m|ft|')?$/i);
  return m?Number(m[1].replace(',','.'))*(m[2]&&m[2].toLowerCase()!=='m'?0.3048:1):0;
}
export function osmBlocks(elements){
  const ways=new Map(elements.filter(e=>e.type==='way').map(e=>[e.id,e]));
  const covered=new Set(),out=[];
  const geom=e=>e?.geometry?.filter(Boolean).map(g=>[g.lon,g.lat])||[];
  function add(rings,t){
    if(!rings.length||rings[0].length<4)return;
    const h=height(t.height),floors=height(t['building:levels']),min=height(t.min_height)||height(t['building:min_level'])*3;
    const total=h||(floors?floors*3+(height(t['roof:height'])||height(t['roof:levels'])*2.5):9);
    if(total<=min||total>950)return;
    out.push({rings,h:total,min,part:!!t['building:part'],quality:h?'altura OSM':floors?'plantas':'supuesto'});
  }
  for(const e of elements.filter(e=>e.type==='relation')){
    const segs=inner=>(e.members||[]).filter(m=>m.type==='way'&&(m.role==='inner')===inner&&['','outer','inner'].includes(m.role)).map(m=>geom(m.geometry?m:ways.get(m.ref))).filter(r=>r.length>1);
    const outer=ringsOf(segs(false)),holes=ringsOf(segs(true));
    if(!outer.length)continue;
    for(const r of outer)add([r,...holes.filter(h=>inRing(h[0],r))],e.tags||{});
    for(const m of e.members)if(m.type==='way'&&['outer','inner',''].includes(m.role))covered.add(m.ref);
  }
  for(const e of ways.values())if(!covered.has(e.id)&&(e.tags?.building||e.tags?.['building:part']))add([geom(e)],e.tags);
  const parts=out.filter(b=>b.part);
  return out.filter(b=>b.part||!parts.some(part=>{
    const center=part.rings[0].reduce((a,p)=>[a[0]+p[0]/part.rings[0].length,a[1]+p[1]/part.rings[0].length],[0,0]);
    return inRing(center,b.rings[0])&&!b.rings.slice(1).some(r=>inRing(center,r));
  }));
}
async function osm(p,r,signal){
  const [a,b,c,d]=bounds(p,r),area='('+[b,a,d,c].join(',')+')';
  const query='[out:json][timeout:12];(wr["building"]'+area+';wr["building:part"]'+area+';);out geom;';
  const entries=osmBlocks(await overpass(query,signal,13500));
  if(!entries.length)throw Error('Sin edificios útiles');
  return {entries,source:'OpenStreetMap',radius:r,partial:entries.some(e=>e.quality==='supuesto')};
}
const cache=[],pendingTerrain=new WeakMap();
export const withRelief=s=>pendingTerrain.get(s);
export async function loadScene(p,area,veg,signal,progress=()=>{},quick=false){
  if(signal.aborted)throw new DOMException('Cancelado','AbortError');
  const prior=cache.find(x=>Date.now()-x.saved<900000&&veg===x.vegetationLoaded&&dist(x.center,p)+area<=x.radius-65);
  if(prior)return quick?prior:((await withRelief(prior))||prior);
  const r=Math.ceil(madrid(p)||santiago(p)?Math.max(210,area+155):Math.max(320,area+240));
  const ctrl=new AbortController(), stop=()=>ctrl.abort();
  signal.addEventListener('abort',stop,{once:true});
  const sig=ctrl.signal;
  const dem=terrain(p,r,quick?signal:sig,quick?11000:6500).catch(()=>null);
  const initial=quick?Promise.race([dem,new Promise(resolve=>setTimeout(resolve,1500))]):dem;
  const greenery=veg?trees(p,r,sig).catch(()=>[]):[];
  try{
    let data;
    if(madrid(p)||santiago(p)){
      progress(madrid(p)?'Consultando alturas de Madrid…':'Cargando el modelo de Santiago…');
      const live=madrid(p)?municipal(p,r,sig).catch(()=>null):Promise.resolve(null);
      const local=localSolar(p,r,sig).catch(()=>null);
      // Preferir alturas documentadas si están disponibles sin bloquear el modelo local.
      data=await Promise.race([live,new Promise(resolve=>setTimeout(resolve,1150))]);
      data??=await local;
      data??=await live;
    }
    if(!data&&!sig.aborted){
      progress(spain(p)?'Contrastando edificios y plantas…':'Consultando edificios…');
      const cr=Math.min(670,Math.max(145,area+100));
      // El Catastro tiene prioridad sobre alturas OSM omitidas. Se conserva la fuente completa.
      const cat=spain(p)?cadastre(p,cr,sig).catch(()=>null):Promise.resolve(null);
      const os=async()=>{
        if(spain(p))await new Promise(resolve=>setTimeout(resolve,2400));
        if(sig.aborted)return null;
        return osm(p,r,sig).catch(()=>null);
      };
      const fallback=os();
      const first=await Promise.race([cat,fallback]);
      if(first&&(first.source!=='OpenStreetMap'||!first.partial))data=first;
      else data=(await cat)||(await fallback);
    }
    if(!data&&!sig.aborted&&area>0){
      const prev=cache.find(x=>veg===x.vegetationLoaded&&dist(x.center,p)<=15&&Date.now()-x.saved<900000);
      if(prev)return {...prev,partial:true};
      if(spain(p)){
        progress('Cobertura parcial · ajustando la zona…');
        data=await cadastre(p,125,sig).catch(()=>null);
        if(data)data.partial=true;
      }
    }
    if(!data||sig.aborted)throw Error('Sin cobertura de edificios');
    const [terrainData,treeList]=await Promise.all([initial,greenery]);
    if(sig.aborted)throw new DOMException('Cancelado','AbortError');
    const {entries,...meta}=data;
    const create=relief=>scene(p,entries,relief,treeList,{...meta,saved:Date.now(),vegetationLoaded:veg});
    const s=create(terrainData);
    if(!s.blocks.length)throw Error('Geometría insuficiente');
    cache.unshift(s);if(cache.length>5)cache.pop();
    if(quick&&!terrainData){
      // Devolver un primer resultado sin bloquear la interfaz con una consulta WCS lenta.
      pendingTerrain.set(s,dem.then(relief=>{
        if(!relief||signal.aborted)return null;
        const index=cache.indexOf(s);
        if(index<0)return null;
        const upgraded=create(relief);
        cache[index]=upgraded;
        return upgraded;
      }).catch(()=>null));
    }
    return s;
  }finally{stop();signal.removeEventListener('abort',stop)}
}

