import {sun,cos,sin,rad,mod,localDay,keyDays,iso} from './solar.js';
import {xy,edges,ground,containing} from './geometry.js';
const vectors=new Map();
export function profile(s,p,height=0,az=null,vegetation=false,N=1440){
  const q=xy(s,p),[x,y]=q, z=ground(s,q)+height;
  const h=new Float32Array(N), uncertain=new Float32Array(N),ids=new Int32Array(N),floating=new Map();
  const space=s.radius-Math.max(Math.abs(x),Math.abs(y));
  if(!s.blocks.length||containing(s,q)||space<10)return null;
  if(!vectors.has(N))vectors.set(N,Array.from({length:N},(_,i)=>[sin(i*360/N),cos(i*360/N)]));
  const rays=vectors.get(N);
  let count=0,defaults=0,estimated=0;
  // Se barre el intervalo angular de cada arista. La pendiente mayor define el horizonte.
  function wall(a,b,roof,floor,id,error,raised){
    const ax=a[0]-x,ay=a[1]-y,bx=b[0]-x,by=b[1]-y;
    const start=Math.atan2(ax,ay)*N/(2*Math.PI);
    const delta=mod(Math.atan2(bx,by)*N/(2*Math.PI)-start+N/2,N)-N/2;
    const first=Math.ceil(Math.min(start,start+delta)),last=Math.floor(Math.max(start,start+delta));
    const cross=ax*by-ay*bx,dx=bx-ax,dy=by-ay;
    if(Math.abs(cross)<1e-8)return;
    for(let i=first;i<=last;i++){
      const index=(i+N)%N, ray=rays[index],d=cross/(ray[0]*dy-ray[1]*dx);
      if(!(d>.02))continue;
      const slope=(roof-z)/d;
      if(raised&&floor>z){
        if(!floating.has(index))floating.set(index,[]);
        floating.get(index).push([(floor-z)/d,slope,id]);
      }else if(slope>h[index]){
        h[index]=slope;ids[index]=id;
        uncertain[index]=(error+.5*slope)/d;
      }
    }
  }
  for(let i=0;i<s.blocks.length;i++){
    const b=s.blocks[i],[l,d,r,u]=b.box;
    const near=Math.hypot(Math.max(l-x,x-r,0),Math.max(d-y,y-u,0));
    if(near<150){count++;if(b.quality==='supuesto')defaults++;if(b.quality==='plantas')estimated++}
    if(b.roof<=z)continue;
    const error=b.quality==='supuesto'?5:b.quality==='plantas'?2:1;
    edges(b,(a,c)=>wall(a,c,b.roof,b.base+b.min,i+1,error,b.min>0));
  }
  if(s.dem){
    const step=Math.max(5,s.dem.span/s.dem.n);
    for(let i=0;i<N;i++){
      const [rx,ry]=rays[i];
      for(let d=Math.max(10,step);d<Math.min(s.dem.span/2,space);d+=step){
        const slope=(ground(s,[x+d*rx,y+d*ry])-z)/d;
        if(slope>h[i]){h[i]=slope;ids[i]=-1;uncertain[i]=1/d}
      }
    }
  }
  // Copa orientativa. Solo se incluye a petición del usuario, como escenario.
  if(vegetation)for(const [tx,ty,th] of s.trees){
    const d=Math.hypot(tx-x,ty-y),top=ground(s,[tx,ty])+th;
    if(top<=z||d>200)continue;
    const r=Math.min(th*.2,4), center=Math.atan2(tx-x,ty-y)*N/(2*Math.PI);
    const arc=Math.asin(Math.min(1,r/Math.max(.01,d)))*N/(2*Math.PI);
    for(let k=Math.ceil(center-arc);k<=center+arc;k++){
      const j=mod(k,N), slope=(top-z)/Math.max(.5,d);
      if(!floating.has(j))floating.set(j,[]);
      floating.get(j).push([(top-.6*th-z)/Math.max(.5,d),slope,-2]);
    }
  }
  return {h,ids,floating,uncertain,N,az,count,defaults,estimated,space,vegetation};
}
export function stateAt(pr,sunPos){
  const {alt,az}=sunPos;
  if(alt<=0)return 'night';
  if(!pr||alt<.5)return 'unknown';
  if(pr.az!=null&&cos(az-pr.az)<=1e-8)return 'back';
  const i=Math.round(az*pr.N/360)%pr.N, slope=Math.tan(alt*rad);
  if(slope<=pr.h[i])return 'shade';
  if(pr.floating.get(i)?.some(([lo,hi])=>slope>=lo&&slope<=hi))return 'shade';
  return 'sun';
}
export function detail(pr,pos,s){
  const state=stateAt(pr,pos), reasons=[];
  if(!pr||state==='night'||state==='unknown')return {state,level:'insuficiente',reasons:[]};
  const i=Math.round(pos.az*pr.N/360)%pr.N, slope=Math.tan(pos.alt*rad);
  const object=pr.h[i]>=slope?pr.ids[i]:pr.floating.get(i)?.find(([lo,hi])=>slope>=lo&&slope<=hi)?.[2];
  const src=s.blocks[object-1];
  let quality=3;
  function warn(n,msg){quality=Math.min(quality,n);reasons.push(msg)}
  if(state==='back')reasons.push('El sol queda detrás de esta fachada.');
  if(object===-1)reasons.push('El terreno intercepta el sol.');
  if(object===-2)warn(1,'Posible sombra de una copa estimada.');
  if(src)reasons.push('Obstáculo de unos '+Math.round(src.h)+' m · '+src.quality+'.');
  if(pos.alt<10||pr.space*slope<20)warn(1,'Sol bajo o alcance insuficiente para sombras largas.');
  if(src?.quality==='supuesto'||pr.defaults>pr.count*.35)warn(1,'Hay alturas sin datos, estimadas en 9 m.');
  if(pr.estimated||pr.defaults||!pr.count)warn(2,'Cobertura parcial o alturas deducidas de plantas.');
  if(!s.dem)warn(2,'No hay relieve disponible.');
  if(s.partial)warn(1,'Cobertura incompleta.');
  if(pr.vegetation)warn(2,'Copa y follaje orientativos.');
  if(Math.abs(slope-pr.h[i])<=pr.uncertain[i]+.012||
   (pr.h[mod(i-2,pr.N)]>slope)!==(pr.h[(i+2)%pr.N]>slope)||
   (pr.az!=null&&Math.abs(cos(pos.az-pr.az))<.055))warn(1,'Cerca de un cambio de exposición. Pequeños desplazamientos pueden cambiarlo.');
  if(!reasons.length)reasons.push('Alturas documentadas y resultado estable en la dirección del sol.');
  return {state,level:['insuficiente','baja','media','alta'][quality],reasons};
}
export function timeline(pr,p,day,tz,step=5,pre){
  const {start,end,length}=localDay(day,tz),spans=[];
  let total=0,unknown=0;
  for(let i=0;i<length;i+=step){
    const stop=Math.min(i+step,length), pos=pre?.[i/step]||sun(start+(i+stop)*30000,p), type=stateAt(pr,pos);
    if(type==='sun')total+=stop-i;
    if(type==='unknown')unknown+=stop-i;
    const last=spans.at(-1);
    if(last?.type===type)last.end=stop;else spans.push({type,start:i,end:stop});
  }
  return {day,start,end,length,spans,total,unknown};
}
export function sampleYear(p,year,tz){
  const months=Array.from({length:12},()=>[]);
  for(let ms=Date.UTC(year,0,1);ms<Date.UTC(year+1,0,1);ms+=86400000){
    const d=iso(ms),{start,end}=localDay(d,tz),samples=[];
    for(let t=start+300000;t<end;t+=600000){
      const pos=sun(t,p);if(pos.alt>=.5)samples.push(pos);
    }
    months[new Date(ms).getUTCMonth()].push(samples);
  }
  return months;
}
export function annual(pr,months){
  let sum=0;
  const means=months.map(days=>{
    let n=0;
    for(const entries of days)for(const pos of entries)if(stateAt(pr,pos)==='sun')n+=10;
    sum+=n;
    return Math.round(n/days.length);
  });
  return {means,hours:Math.round(sum/60)};
}
export function seasonsFor(pr,p,year,tz){
  return keyDays(year,tz).map(day=>timeline(pr,p,day,tz));
}
// Las condiciones continuas excluyen la noche y los huecos sin datos, también en sombra.
export function match(pr,p,from,duration,want,required,continuous){
  let n=0;
  for(let i=0;i<duration;i++){
    const state=stateAt(pr,sun(from+(i+.5)*60000,p));
    if(state===want)n++;
    else if(continuous)return -1;
  }
  return n>=required?n:-1;
}

