import {cos,sin,rad,mod} from './solar.js';
export const scale=p=>[111320*cos(p[1]),110980];
export function displacement(p,q){const k=scale(p);return [(q[0]-p[0])*k[0],(q[1]-p[1])*k[1]]}
export function metres(p,x,y){const k=scale(p);return [p[0]+x/k[0],p[1]+y/k[1]]}
export const dist=(p,q)=>Math.hypot(...displacement(p,q));
export const madrid=([x,y])=>x>=-3.91&&x<=-3.49&&y>=40.3&&y<=40.67;
export const santiago=p=>dist(p,[-8.5449,42.8806])<=11000;
export const spain=([x,y])=>(x>-9.55&&x<4.6&&y>35&&y<44)||(x>-19&&x<-12&&y>27&&y<30);
export const xy=(s,p)=>[(p[0]-s.center[0])*s.k[0],(p[1]-s.center[1])*s.k[1]];
export const ll=(s,[x,y])=>[s.center[0]+x/s.k[0],s.center[1]+y/s.k[1]];
export function inRing([x,y],r){
  let inside=false;
  for(let i=0,j=r.length-1;i<r.length;j=i++){
    const [a,b]=r[i],[c,d]=r[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }
  return inside;
}
export const within=(p,b)=>p[0]>=b.box[0]&&p[0]<=b.box[2]&&p[1]>=b.box[1]&&p[1]<=b.box[3]&&inRing(p,b.rings[0])&&!b.rings.slice(1).some(r=>inRing(p,r));
const spatial=new WeakMap();
export function containing(s,p){
  let grid=spatial.get(s);
  const tile=x=>Math.floor(x/32);
  if(!grid){
    grid=new Map();
    for(const b of s.blocks){
      if(b.min>=.5)continue;
      const [l,d,r,u]=b.box.map(tile);
      if((r-l+1)*(u-d+1)>20000)continue;
      for(let x=l;x<=r;x++)for(let y=d;y<=u;y++){
        const k=x*65536+y;
        if(!grid.has(k))grid.set(k,[]);
        grid.get(k).push(b);
      }
    }
    spatial.set(s,grid);
  }
  return grid.get(tile(p[0])*65536+tile(p[1]))?.find(b=>within(p,b));
}
export function ground(s,[x,y]){
  if(!s.dem)return 0;
  const {data,n,span}=s.dem, j=Math.floor((.5+x/span)*n),i=Math.floor((.5-y/span)*n);
  const a=i>=0&&j>=0&&j<n&&i<n?data[i*n+j]:NaN;
  return Number.isFinite(a)&&a>-200&&a<5000?a:s.dem.mean;
}
export function scene(center,raw,dem,trees,meta){
  const s={center,k:scale(center),dem,trees:[],blocks:[],...meta};
  for(const entry of raw){
    const rings=entry.rings.map(r=>r.map(p=>xy(s,p))).map(r=>{
      if(r.length>2&&r[0][0]===r.at(-1)[0]&&r[0][1]===r.at(-1)[1])r.pop();
      return r;
    }).filter(r=>r.length>=3&&r.every(([x,y])=>Number.isFinite(x+y)));
    if(!rings.length)continue;
    const box=[Infinity,Infinity,-Infinity,-Infinity];
    for(const [x,y] of rings[0]){
      box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);
      box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
    }
    const base=ground(s,[(box[0]+box[2])/2,(box[1]+box[3])/2]);
    const roof=dem&&entry.z>base&&Math.abs(entry.z-entry.h-base)<15?entry.z:base+entry.h;
    s.blocks.push({rings,box,base,roof,min:entry.min||0,h:entry.h,quality:entry.quality});
  }
  s.trees=trees.map(([lon,lat,h])=>[...xy(s,[lon,lat]),h]);
  return s;
}
export function edges(b,fn){
  for(const r of b.rings)for(let i=0,j=r.length-1;i<r.length;j=i++)fn(r[j],r[i]);
}
export function walls(s,p,max=35,all=false,level=0){
  let best=max,found=null;
  const hits=[];
  for(const b of s.blocks){
    const [l,d,r,u]=b.box;
    if(b.h<level||l>p[0]+best||r<p[0]-best||d>p[1]+best||u<p[1]-best)continue;
    edges(b,(a,c)=>{
      const x=c[0]-a[0], y=c[1]-a[1], len=Math.hypot(x,y);
      if(len<(all?2.5:.6))return;
      const t=all?.5:Math.min(.97,Math.max(.03,((p[0]-a[0])*x+(p[1]-a[1])*y)/(len*len)));
      const q=[a[0]+x*t,a[1]+y*t], distance=Math.hypot(q[0]-p[0],q[1]-p[1]);
      if(distance>best)return;
      let nx=y/len,ny=-x/len;
      if(within([q[0]+nx*.1,q[1]+ny*.1],b)){nx=-nx;ny=-ny}
      const outside=[q[0]+nx*.35,q[1]+ny*.35];
      if(containing(s,outside))return;
      const hit={a,c,q:outside,az:mod(Math.round(Math.atan2(nx,ny)/rad)),distance,len,height:b.h};
      if(all)hits.push(hit);else {best=distance;found=hit}
    });
  }
  return all?hits:found;
}
export function facadeCandidates(s,point,radius,level,angle,limit=140){
  const hits=walls(s,xy(s,point),radius,true,level)
    .filter(w=>angle==null||Math.abs(mod(w.az-angle+180)-180)<=45)
    .sort((a,b)=>b.len-a.len);
  const uniq=new Map();
  for(const w of hits){
    const key=Math.floor(w.q[0]/10)+','+Math.floor(w.q[1]/10)+','+Math.round(w.az/45);
    if(!uniq.has(key))uniq.set(key,w);
  }
  const opts=Array.from(uniq.values()).sort((a,b)=>a.distance-b.distance);
  const selected=opts.length<=limit?opts:Array.from({length:limit},(_,i)=>opts[Math.floor(i*opts.length/limit)]);
  return {total:opts.length,points:selected.map(w=>({p:ll(s,w.q),az:w.az,line:[ll(s,w.a),ll(s,w.c)],d:w.distance}))};
}
export function pavement(s,w,offset=2){
  for(let a=offset;a>=.5;a-=.5){
    const q=[w.q[0]+a*sin(w.az),w.q[1]+a*cos(w.az)];
    if(!containing(s,q))return ll(s,q);
  }
  return ll(s,w.q);
}

// Sección de un volumen por encima del plano horizontal del observador.
export function shadowSection(b,z){
  if(b.roof<=z)return null;
  return {top:b.roof-z,bottom:Math.max(0,b.base+b.min-z)};
}
