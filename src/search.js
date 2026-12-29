import {madrid,dist} from './geometry.js';
import {localFile,fetchData,overpass} from './providers.js';
export const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[^a-z0-9]+/g,' ').trim();
const street=s=>norm(s).replace(/^(?:c|cl|calle|rua|carrer|av|avda|avenida|avinguda|pza|plaza|praza|placa|paseo|pso)\s+/,'').replace(/\b(del|de|da|do|las|los|la|el)\b/g,'').replace(/\s+/g,' ').trim();
export const distanceLabel=m=>m>=1000?(m/1000).toFixed(1).replace('.',',')+' km':Math.round(m)+' m';
export const geoKey=()=>{try{return localStorage.getItem('sys:geoapify')||''}catch{return ''}};
function similar(a,b){
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,edit=0;
  while(i<a.length&&j<b.length){
    if(a[i]===b[j]){i++;j++;continue}
    if(++edit>1)return false;
    if(a.length>=b.length)i++;
    if(b.length>=a.length)j++;
  }
  return edit+(a.length-i)+(b.length-j)<=1;
}
function score(q,s){
  if(q===s)return 0;
  if(s.startsWith(q))return 1;
  if(s.includes(q))return 2;
  if(q.length>4&&similar(q,s.slice(0,q.length)))return 3;
  return 90;
}
export function rank(items,center){
  const valid=items.filter(o=>o.p?.length===2&&o.p.every(Number.isFinite)&&Math.abs(o.p[0])<=180&&Math.abs(o.p[1])<=85&&(o.p[0]||o.p[1])).map(o=>({...o,d:dist(center,o.p)}));
  valid.sort((a,b)=>(a.rank||0)-(b.rank||0)||a.d-b.d);
  const out=[];
  for(const a of valid){
    const same=out.find(b=>a.kind===b.kind&&street(a.name)===street(b.name)&&dist(a.p,b.p)<25);
    if(!same)out.push(a);
    else if(a.terrace&&!same.terrace)same.terrace=a.terrace;
    if(out.length>=15)break;
  }
  return out;
}
let vias,places;
export async function madridSearch(q,center){
  if(!vias)vias=Object.entries(await localFile('vias')).map(([id,[label,a,b]])=>({id,label,k:street(label),p:[b/1e5,a/1e5]}));
  const raw=norm(q).replace(/\bmadrid\b/g,'').replace(/\b(n|numero|no)\s+(\d)/g,'$2').trim();
  const number=raw.match(/(?:^|\s)(\d+)\s*([a-z]|bis)?$/), text=street(number?raw.slice(0,number.index):raw);
  if(text.length<2)return [];
  const matches=[];
  for(const v of vias){
    const weight=score(text,v.k);
    if(weight<5)matches.push({...v,weight,d:dist(center,v.p)});
  }
  matches.sort((a,b)=>a.weight-b.weight||a.d-b.d);
  const result=[];
  for(const v of matches.slice(0,number?3:12)){
    if(!number){
      result.push({name:v.label,p:v.p,kind:'vía',detail:'Madrid · elige el portal',rank:v.weight});
      continue;
    }
    const numbers=await localFile('numeros'+(+v.id%13)),wanted=number[1]+(number[2]||'');
    for(const [num,a,b,kind] of numbers[v.id]||[]){
      const n=norm(num).replaceAll(' ','');
      if(!n.startsWith(wanted))continue;
      result.push({name:v.label+' '+num,p:[b/1e5,a/1e5],kind:kind==='POR'?'portal':kind==='FRE'?'fachada':'parcela',
        detail:'Madrid · callejero municipal',rank:v.weight+(n===wanted?0:/[a-z]/.test(n)?1:4)+(kind==='POR'?0:2)});
    }
  }
  return rank(result,center);
}
async function madridPlaces(){
  if(!places)places=(await localFile('bares')).map(([name,detail,a,b,kind,terrace])=>({name,detail,kind,p:[b/1e5,a/1e5],terrace,k:norm(name)}));
  return places;
}
async function carto(q,center,city,signal,resolve=false){
  const args=new URLSearchParams({q,limit:12});
  if(city)args.set('municipio_filter',city);
  const rows=await fetchData('https://www.cartociudad.es/geocoder/api/geocoder/'+(resolve?'find':'candidates')+'?'+args,signal,10500);
  const result=[];
  for(const r of Array.isArray(rows)?rows:[rows]){
    if(!r.address||(!resolve&&!['portal','callejero','municipio','poblacion','toponimo','Codpost'].includes(r.type)))continue;
    if(city&&r.muni&&norm(r.muni)!==norm(city))continue;
    let p=[+r.lng,+r.lat];
    if(!Number.isFinite(p[0])||!p[1]||r.lng==null){
      if(resolve&&typeof r.geom==='string'){
        const pair=r.geom.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)/i);
        if(pair)p=[+pair[1],+pair[2]];
      }
      if(!(Number.isFinite(p[0])&&p[1])){
        if(!resolve)result.push({name:r.address,detail:'CartoCiudad · localizar',kind:r.type,resolve:true});
        continue;
      }
    }
    const number=norm(q).match(/\b(\d+)\b/)?.[1];
    const weight=r.type==='portal'&&String(r.portalNumber)===number?0:r.type==='portal'?2:3;
    const similar=number&&r.type==='portal'&&String(r.portalNumber)!==number;
    result.push({name:r.address.split(',')[0],detail:(r.muni||r.poblacion||r.province||'España')+' · CartoCiudad',kind:similar?'otro número':r.type,p,rank:weight});
  }
  return [...rank(result,center),...result.filter(r=>r.resolve)].slice(0,10);
}
export const resolveStreet=async (q,center,city,signal)=>(await carto(q,center,city,signal,true))[0];
async function geo(q,p,bars,radius,signal){
  const [lon,lat]=p;
  const args=new URLSearchParams({apiKey:geoKey(),lang:'es',limit:bars?20:8,bias:'proximity:'+lon+','+lat});
  if(bars){
    args.set('filter','circle:'+lon+','+lat+','+radius);
    args.set('categories','catering.bar,catering.cafe,catering.restaurant,catering.pub');
    if(q)args.set('name',q);
  }else{
    args.set('text',q);args.set('filter','countrycode:es');
  }
  const r=await fetchData('https://api.geoapify.com/'+(bars?'v2/places':'v1/geocode/autocomplete')+'?'+args,signal);
  return (r.features||[]).map(({geometry:g,properties:t})=>({p:g.coordinates,name:t.name||t.address_line1||t.formatted,
    detail:t.address_line2||t.formatted,kind:bars?'local':'dirección',geo:true,terrace:t.datasource?.raw?.outdoor_seating==='yes'?'Declarada en OSM':''}));
}
async function osmPlaces(p,r,signal){
  const query='[out:json][timeout:10];nwr["amenity"~"^(bar|pub|cafe|restaurant|biergarten)$"]["name"](around:'+r+','+p[1]+','+p[0]+');out center 300;';
  return (await overpass(query,signal)).map(e=>{
    const t=e.tags,l=e.center||e;
    return {p:[l.lon,l.lat],name:t.name,kind:'local',detail:[t['addr:street'],t['addr:housenumber']].filter(Boolean).join(' ')||'OpenStreetMap',
      terrace:t.outdoor_seating&&t.outdoor_seating!=='no'?'Declarada en OSM':''};
  });
}
let lastNearby,santiagoPlaces;
async function compostelaPlaces(){
  santiagoPlaces??=(await localFile('bares-santiago')).lugares.map(([name,detail,a,b,kind,terrace])=>({
    name,detail:[detail,'© OpenStreetMap'].filter(Boolean).join(' · '),p:[b/1e5,a/1e5],kind,terrace,k:norm(name)
  }));
  return santiagoPlaces;
}
const cleanName=s=>norm(s).replace(/^(?:bar|cafe|cafeteria|restaurante|cerveceria|pub|meson)\s+/,'');
function nameScore(q,name){
  const key=cleanName(q),label=cleanName(name);
  if(!key||!label)return 90;
  const n=Math.min(score(norm(q),norm(name)),score(key,label));
  if(n<=3)return n;
  const words=label.split(' ');
  return key.split(' ').every(k=>words.some(w=>w.startsWith(k)))?3:90;
}
const kinds=['bar','pub','cafe','restaurant','biergarten','fast_food','ice_cream'];
async function nationalPlaces(q,city,signal){
  const args=new URLSearchParams({q:[q,city].filter(Boolean).join(', '),limit:40,bbox:'-18.5,27.5,4.5,44'});
  for(const kind of kinds)args.append('osm_tag','amenity:'+kind);
  const {features}=await fetchData('https://photon.komoot.io/api/?'+args,signal,5500);
  const out=[];
  for(const {properties:t,geometry:g} of features){
    if(t.countrycode?.toUpperCase()!=='ES'||!t.name||!kinds.includes(t.osm_value))continue;
    const town=t.city||t.locality||t.district;
    if(city&&![t.city,t.locality,t.district,t.county].some(v=>norm(v)===norm(city)))continue;
    const key=town?norm(q).replace(' '+norm(town),''):q;
    out.push({p:g.coordinates,name:t.name,kind:'local',rank:Math.min(4,nameScore(key,t.name)),
      detail:[[t.street,t.housenumber].filter(Boolean).join(' '),town,t.state,'© OpenStreetMap'].filter(Boolean).join(' · ')});
  }
  return out;
}
async function namedPlaces(q,center,city,signal,preview){
  const found=[];
  const tasks=[['Madrid',madridPlaces],['Santiago de Compostela',compostelaPlaces]].map(async ([town,get])=>{
    if(city&&norm(city)!==norm(town))return;
    const key=norm(q).replace(' '+norm(town),'').replace(town==='Madrid'?/ madrid$/:/ santiago$/,'').trim();
    const rows=await get();
    if(signal.aborted||!key)return;
    for(const o of rows){
      const n=nameScore(key,o.k);
      if(n<=3)found.push({...o,kind:'local',rank:n,detail:[town,o.detail].filter(Boolean).join(' · ')});
    }
    if(found.length)preview?.(rank(found,center));
  });
  const remote=nationalPlaces(q,city,signal);
  const [result]=await Promise.allSettled([remote,...tasks]);
  if(signal.aborted)return [];
  if(result.status==='fulfilled')found.push(...result.value);
  if(result.status==='rejected'&&!city&&!found.length&&!madrid(center)){
    try{found.push(...await nearby(center,1800,signal,q))}catch{}
  }
  const rows=rank(found,center);
  if(result.status==='rejected')rows.partial=true;
  return rows;
}
export async function nearby(p,r,signal,q=''){
  let data;
  if(madrid(p))try{data=await madridPlaces()}catch{}
  if(dist(p,[-8.5449,42.8806])+r<=5500)try{
    data=await compostelaPlaces();
  }catch{}
  if(!data&&geoKey())try{data=await geo(q,p,true,r,signal)}catch{}
  if(!data){
    if(lastNearby&&Date.now()-lastNearby.t<600000&&dist(p,lastNearby.p)+r<=lastNearby.r)data=lastNearby.data;
    else{
      data=await osmPlaces(p,r,signal);
      lastNearby={p,r,t:Date.now(),data};
    }
  }
  const key=norm(q),matches=[];
  for(const o of data){
    const n=key?score(key,o.k||norm(o.name)):0;if(n>3)continue;
    const d=dist(o.p,p);
    if(d<=r)matches.push({...o,rank:n,d});
  }
  return matches.sort((a,b)=>a.rank-b.rank||a.d-b.d);
}
export async function search(q,mode,center,city,signal,preview){
  const isMadrid=norm(city)==='madrid'||!city&&/\bmadrid\b/.test(norm(q));
  if(mode==='bar'){
    const list=await namedPlaces(q,center,city,signal,preview);
    if(list.length||signal.aborted)return list;
    const addresses=await carto(q,center,city,signal).catch(err=>{
      if(list.partial)throw err;
      return [];
    });
    addresses.partial=list.partial;
    addresses.addresses=true;
    return addresses;
  }
  if(!city&&!isMadrid){
    // Combinar el callejero local con los resultados nacionales, incluso sin conexión.
    const local=madridSearch(q,center).then(rows=>{
      if(rows.length&&!signal.aborted)preview?.(rows);
      return rows;
    }).catch(()=>[]);
    const remote=geoKey()?geo(q,center,false,0,signal).then(rows=>rows.length?rows:carto(q,center,'',signal)).catch(()=>carto(q,center,'',signal)):carto(q,center,'',signal);
    const [names,other]=await Promise.allSettled([local,remote]);
    if(signal.aborted)return [];
    if(other.status==='rejected'&&!names.value.length)throw other.reason;
    const rows=other.value||[];
    return [...rank([...names.value,...rows],center),...rows.filter(r=>r.resolve)];
  }
  if(isMadrid){
    try{
      const names=await madridSearch(q,center);
      if(names.length)return names;
    }catch{}
  }
  if(signal.aborted)return [];
  return carto(q,center,city||(/\bmadrid\b/.test(norm(q))?'Madrid':''),signal);
}
export async function weather(p,day,tz,signal){
  const query=new URLSearchParams({latitude:p[1].toFixed(2),longitude:p[0].toFixed(2),start_date:day,end_date:day,timezone:tz,hourly:'temperature_2m,precipitation_probability,cloud_cover,wind_speed_10m'});
  return (await fetchData('https://api.open-meteo.com/v1/forecast?'+query,signal,15000)).hourly;
}

