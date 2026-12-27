import {sun,localDay,instant,mod} from './solar.js';
import {walls,facadeCandidates,xy,ll,dist,containing,pavement} from './geometry.js';
import {profile,detail,timeline,match,annual,sampleYear,seasonsFor} from './engine.js';
export function target(s,c){
  const pt=xy(s,c.p), blocked=containing(s,pt), home=c.mode==='home';
  const w=walls(s,pt,blocked?70:home||c.guess?30:6);
  const wall=home&&w&&(!c.manual||!!blocked||w.distance<1)?w:null;
  const p=wall?ll(s,wall.q):!home&&w&&(c.guess||(blocked&&!c.pin&&!c.manual))?pavement(s,w,2.6):c.p;
  const street=wall?pavement(s,wall):p;
  const az=home?(c.az??wall?.az??null):null;
  return {p,street,az,wall:wall?{line:[ll(s,w.a),ll(s,w.c)],az:w.az,distance:w.distance,height:w.height}:null,
   blocked:!!containing(s,xy(s,p)),moved:dist(c.p,p),invalid:!!wall&&c.height>wall.height};
}
export function calculate(s,c,yearOnly=false){
  const t=target(s,c), home=c.mode==='home';
  const pr=profile(s,t.p,home?c.height:0,t.az,c.veg);
  if(!pr||t.invalid||(home&&t.az==null))return {t};
  const day=timeline(pr,t.p,c.day,c.tz);
  const out={t,day};
  if(yearOnly){
    out.year=annual(pr,sampleYear(t.p,+c.day.slice(0,4),c.tz));
    out.seasons=seasonsFor(pr,t.p,+c.day.slice(0,4),c.tz);
  }else{
    out.pr=pr;
    if(home)out.street=profile(s,t.street,0,null,c.veg);
    out.seasons=seasonsFor(pr,t.p,+c.day.slice(0,4),c.tz);
  }
  return out;
}
export function inverse(s,c,progress=()=>{}){
  const f=c.filters, home=c.mode==='home', rows=[];
  const radius=Math.min(f.radius,Math.max(0,Math.floor(s.radius-45-dist(c.p,s.center))));
  const places=home?[]:c.places.filter(o=>dist(c.p,o.p)<=radius);
  const opts=home?facadeCandidates(s,c.p,radius,c.height,f.angle):
    {total:places.length,points:places.slice(0,75)};
  if(!opts.points.length)return {rows,total:0,checked:0,usable:0,radius};
  const times=localDay(c.day,c.tz), start=f.all?times.start:instant(c.day,f.from,c.tz);
  const length=f.all?times.length:f.duration;
  const yr=f.year?sampleYear(c.p,+c.day.slice(0,4),c.tz):null;
  let usable=0;
  for(let i=0;i<opts.points.length;i++){
    const a=opts.points[i];if(i%3===0)progress(i,opts.points.length);
    const v=home?{p:a.p,az:a.az}:target(s,{...c,p:a.p,guess:!a.pin});
    if(dist(v.p,c.p)>radius||v.blocked)continue;
    const pr=profile(s,v.p,home?c.height:0,v.az,c.veg,720);
    if(!pr)continue;
    usable++;
    const n=match(pr,v.p,start,length,f.want,f.required,f.continuous);
    if(n<0)continue;
    const levels=[];
    for(let t=0;t<length;t+=15){
      const d=detail(pr,sun(start+(t+.5)*60000,v.p),s);
      if(d.state===f.want)levels.push(d.level);
    }
    const low=levels.includes('baja')||!levels.length||(!home&&!a.pin);
    if(f.strict&&low)continue;
    const year=yr?annual(pr,yr):null;
    rows.push({...a,p:v.p,az:v.az,n,low,year,guess:!home&&!a.pin,d:dist(c.p,v.p)});
  }
  rows.sort((a,b)=>f.year?b.year.hours-a.year.hours:a.low-b.low||b.n-a.n||a.d-b.d);
  return {rows,checked:opts.points.length,total:opts.total,usable,radius};
}

