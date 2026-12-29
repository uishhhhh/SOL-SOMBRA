import {ll,xy,edges,scale,ground,shadowSection} from './geometry.js';
import {sin,cos,rad} from './solar.js';
export const latLng=([x,y])=>[y,x], coords=({lat,lng})=>[lng,lat];
export const map=L.map('map',{zoomControl:false,preferCanvas:true,maxZoom:19,minZoom:3});
map.attributionControl.setPrefix(false);
const base=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
const sat=L.tileLayer('https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg',{maxZoom:19,attribution:'<a href="https://pnoa.ign.es">PNOA · IGN/CNIG</a>'});
export function toggleLayer(){
  const yes=map.hasLayer(base);
  if(yes){base.remove();sat.addTo(map)}else{sat.remove();base.addTo(map)}
  document.getElementById('map').classList.toggle('aerial',yes);
  document.getElementById('aerial').setAttribute('aria-pressed',yes);
}
const pins=L.layerGroup().addTo(map), graphics=L.layerGroup().addTo(map), output=L.layerGroup().addTo(map);
const mapMessage=document.getElementById('mapState');
let loadTimer;
for(const layer of [base,sat]){
  let visible=false;
  layer.on('loading',()=>{
    clearTimeout(loadTimer);
    if(!visible)loadTimer=setTimeout(()=>{
      if(!visible&&map.hasLayer(layer)){
        mapMessage.hidden=false;mapMessage.textContent='Cargando mapa…';mapMessage.disabled=true;
      }
    },650);
  });
  layer.on('tileload',()=>{
    visible=true;
    if(map.hasLayer(layer)){clearTimeout(loadTimer);mapMessage.hidden=true}
  });
  layer.on('remove',()=>{visible=false;mapMessage.hidden=true;clearTimeout(loadTimer)});
  layer.on('load',()=>{
    if(visible||!map.hasLayer(layer))return;
    clearTimeout(loadTimer);mapMessage.hidden=false;mapMessage.disabled=false;
    mapMessage.textContent=(layer===sat?'Sin ortofoto':'Mapa no disponible')+' · Reintentar';
    mapMessage.onclick=()=>{mapMessage.hidden=true;layer.redraw()};
  });
}
const field=L.DomUtil.create('canvas','field leaflet-zoom-hide',map.getPane('overlayPane'));
field.hidden=true;
export function focus(p,zoom=Math.max(map.getZoom(),17)){
  const panel=document.getElementById('panel').getBoundingClientRect();
  const top=document.getElementById('mapTools').getBoundingClientRect().bottom;
  const size=map.getSize();
  const target=size.x-panel.right>300?L.point((size.x+panel.right)/2,(top+size.y)/2):L.point(size.x/2,(top+panel.top)/2);
  map.setView(map.unproject(map.project(latLng(p),zoom).add(size.divideBy(2)).subtract(target),zoom),zoom,{animate:false});
}
export function pin(p,move){
  pins.clearLayers();
  if(p)L.marker(latLng(p),{draggable:true,autoPan:true,title:'Arrastra para ajustar el punto',icon:L.divIcon({className:'point',html:'<i></i>',iconSize:[38,38]})})
    .on('dragend',e=>move(coords(e.target.getLatLng().wrap()))).addTo(pins);
}
let current;
export function draw(s,t,pos,height=null,state=null){
  current=s&&t?{s,t,pos,height,state}:null;
  paint();
}
function paint(){
  field.hidden=true;graphics.clearLayers();
  const key=document.getElementById('key');key.hidden=true;
  const dot=document.querySelector('#map .point i');
  const color=({sun:'#ffc138',shade:'#337ce8',back:'#337ce8',night:'#454c61',unknown:'#999'})[current?.state];
  if(dot)dot.style.backgroundColor=color||'';
  if(!current||map.getZoom()<13)return;
  const {s,t,pos,height,state}=current;
  const center=latLng(s.center),origin=map.latLngToLayerPoint(center),factor=256*2**map.getZoom()/(360*scale(s.center)[0]);
  const range=s.radius-Math.max(...xy(s,t.p).map(Math.abs));
  const radius=Math.min(145,Math.max(1,range*.72)),r=radius*factor,px=Math.min(devicePixelRatio||1,2,900/r);
  const [x,y]=xy(s,t.p),ox=origin.x+x*factor,oy=origin.y-y*factor;
  if(t.wall)L.polyline(t.wall.line.map(latLng),{color:'#ff9d24',weight:6,interactive:false}).addTo(graphics);
  if(t.moved>1)L.circleMarker(latLng(t.p),{radius:7,weight:2,color:'#fff',fillColor:color||'#f88734',fillOpacity:1,interactive:false}).addTo(graphics);
  if(t.az!=null){
    const q=ll(s,[x+12*sin(t.az),y+12*cos(t.az)]);
    L.polyline([latLng(t.p),latLng(q)],{color:'#f88734',weight:4,interactive:false}).addTo(graphics);
  }
  if(pos.alt<.5)return;
  const z=ground(s,[x,y])+(height??0);
  key.lastChild.textContent=height==null?'Sombra en calle':'Sombra a '+height.toLocaleString('es-ES')+' m';
  const sol=latLng(ll(s,[x+62*sin(pos.az),y+62*cos(pos.az)]));
  L.polyline([latLng(t.p),sol],{color:'#f5ad26',weight:2.5,dashArray:'4 6',interactive:false}).addTo(graphics);
  L.circleMarker(sol,{radius:6,color:'#fff6c1',weight:2,fillColor:'#ffb42c',fillOpacity:1,interactive:false}).addTo(graphics);
  if(!s.blocks.length)return;
  const size=Math.ceil(2*r*px);
  if(field.width!==size)field.width=field.height=size;
  field.style.width=field.style.height=2*r+'px';
  L.DomUtil.setPosition(field,L.point(ox-r,oy-r));
  const ctx=field.getContext('2d');
  ctx.resetTransform();ctx.clearRect(0,0,size,size);ctx.save();
  ctx.translate(size/2,size/2);ctx.scale(factor*px,-factor*px);ctx.translate(-x,-y);
  ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.clip();
  ctx.fillStyle='#ffbe479e';ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
  function polygon(rings,dx=0,dy=0){
    ctx.beginPath();
    for(const ring of rings){
      ctx.moveTo(ring[0][0]+dx,ring[0][1]+dy);
      for(let i=1;i<ring.length;i++)ctx.lineTo(ring[i][0]+dx,ring[i][1]+dy);
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }
  ctx.fillStyle='#337ce8';
  const dx=-sin(pos.az)/Math.tan(pos.alt*rad),dy=-cos(pos.az)/Math.tan(pos.alt*rad);
  for(const b of s.blocks){
    const section=shadowSection(b,z);
    if(!section)continue;
    const {top,bottom}=section;
    const ax=top*dx,ay=top*dy,bx=bottom*dx,by=bottom*dy;
    const [l,d,h,u]=b.box;
    if(l+Math.min(ax,0)>x+radius||d+Math.min(ay,0)>y+radius||h+Math.max(ax,0)<x-radius||u+Math.max(ay,0)<y-radius)continue;
    polygon(b.rings,ax,ay);
    ctx.beginPath();
    edges(b,([a,c],[e,f])=>{
      // El sentido de las caras laterales se unifica para no dejar huecos en solapes.
      if((e-a)*ay-(f-c)*ax<0){[a,e]=[e,a];[c,f]=[f,c]}
      ctx.moveTo(a+bx,c+by);ctx.lineTo(e+bx,f+by);ctx.lineTo(e+ax,f+ay);ctx.lineTo(a+ax,c+ay);ctx.closePath();
    });ctx.fill();
  }
  const dark=document.documentElement.dataset.theme==='eclipse';
  ctx.fillStyle=dark?'#26344c':'#d7d4ca';ctx.strokeStyle=dark?'#8094b5':'#86827a';ctx.lineWidth=.85/factor;
  for(const b of s.blocks){
    if(b.roof<=z||b.base+b.min>z+.5)continue;
    const [l,d,h,u]=b.box;
    if(l>x+radius||h<x-radius||d>y+radius||u<y-radius)continue;
    polygon(b.rings);ctx.stroke();
  }
  ctx.fillStyle='#43805c99';
  for(const [a,b,h] of s.trees){
    if(Math.hypot(a-x,b-y)>radius)continue;
    ctx.beginPath();ctx.arc(a,b,Math.min(h*.2,4),0,Math.PI*2);ctx.fill();
  }
  ctx.restore();key.hidden=false;field.hidden=false;
}
map.on('zoomend viewreset',paint);
export function resetResults(){output.clearLayers()}
export function circle(p,r,fit=false){
  resetResults();
  const ring=L.circle(latLng(p),{radius:r,color:'#548efa',dashArray:'5,7',weight:2,fillOpacity:.04,interactive:false}).addTo(output);
  if(fit)map.fitBounds(ring.getBounds(),{paddingTopLeft:[16,202],paddingBottomRight:[16,145],animate:false,maxZoom:18});
}
export function highlight(p,r,rows,want,choose){
  circle(p,r,true);
  for(const row of rows){
    const color=want==='sun'?'#ffab18':'#418bff';
    const layer=row.line?L.polyline(row.line.map(latLng),{color,weight:7,opacity:.93,bubblingMouseEvents:false}):L.circleMarker(latLng(row.p),{color:'#fff',weight:2,fillColor:color,radius:8,fillOpacity:1,bubblingMouseEvents:false});
    layer.on('click',()=>choose(row)).addTo(output);
  }
}
