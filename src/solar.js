// Tiempo civil del punto consultado. El reloj del teléfono puede estar en otro huso.
export const rad=Math.PI/180, sin=x=>Math.sin(x*rad), cos=x=>Math.cos(x*rad);
export const mod=(a,n=360)=>((a%n)+n)%n;
const fmt=new Map(), offsets=new Map();
export function civil(ms,tz){
  if(!fmt.has(tz)) fmt.set(tz,new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
  const parts=Object.fromEntries(fmt.get(tz).formatToParts(ms).map(i=>[i.type,i.value]));
  return {day:parts.year+'-'+parts.month+'-'+parts.day,min:+parts.hour*60 + +parts.minute};
}
export function hh(m){return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
export const iso=ms=>new Date(ms).toISOString().slice(0,10);
export const shift=(day,n)=>iso(Date.parse(day)+n*86400000);
function offset(ms,tz){
  const k=tz+Math.floor(ms/3600000);
  if(!offsets.has(k)){
    const c=civil(ms,tz);
    if(offsets.size>18000) offsets.clear();
    offsets.set(k,(Date.parse(c.day)/60000+c.min-Math.floor(ms/60000))*60000);
  }
  return offsets.get(k);
}
// En el hueco de marzo avanza a la hora válida. En otoño distingue instantes repetidos.
export function instant(day,min,tz,late=false){
  const t=Date.parse(day)+min*60000, a=t-offset(t-43200000,tz), b=t-offset(t+43200000,tz);
  if(a===b)return a;
  const valid=[a,b].filter(x=>x+offset(x,tz)===t);
  return valid.length?(late?Math.max(...valid):Math.min(...valid)):Math.max(a,b);
}
export function zone([lon,lat]){
  if(lon<=-12&&lon>=-19&&lat>27&&lat<30)return 'Atlantic/Canary';
  if(lon>=-9.6&&lon<=4.6&&lat>35&&lat<44.3)return 'Europe/Madrid';
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
// Coordenadas ecuatoriales aparentes y tiempo sidéreo de Greenwich (Meeus).
export function sun(ms,[lng,lat]){
  const d=ms/86400000-10957.5, t=d/36525;
  const m=357.52911+t*(35999.05029-.0001537*t), o=125.04-1934.136*t;
  const l=280.46646+t*(36000.76983+.0003032*t)
    +(1.914602-t*(.004817+.000014*t))*sin(m)+(.019993-.000101*t)*sin(2*m)+.000289*sin(3*m)-.00569-.00478*sin(o);
  const e=23.439291-.01300417*t+.00256*cos(o);
  const dec=Math.asin(sin(e)*sin(l)), ra=Math.atan2(cos(e)*sin(l),cos(l))/rad;
  const h=mod(280.46061837+360.98564736629*d+.000387933*t*t+lng-ra-.00478*sin(o)*cos(e));
  const alt=Math.asin(sin(lat)*Math.sin(dec)+cos(lat)*Math.cos(dec)*cos(h))/rad;
  const az=mod(180+Math.atan2(sin(h),cos(h)*sin(lat)-Math.tan(dec)*cos(lat))/rad);
  return {az,alt};
}
export const seasons=['Equinoccio de primavera','Solsticio de verano','Equinoccio de otoño','Solsticio de invierno'];
// Instantes de las estaciones boreales, Meeus cap. 27. Fechas locales, no días fijos.
const poly=[[2451623.80984,365242.37404,.05169,-.00411,-.00057],[2451716.56767,365241.62603,.00325,.00888,-.00030],[2451810.21715,365242.01767,-.11575,.00337,.00078],[2451900.05952,365242.74049,-.06223,-.00823,.00032]];
const terms=[[485,324.96,1934.136],[203,337.23,32964.467],[199,342.08,20.186],[182,27.85,445267.112],[156,73.14,45036.886],[136,171.52,22518.443],[77,222.54,65928.934],[74,296.72,3034.906],[70,243.58,9037.513],[58,119.81,33718.147],[52,297.17,150.678],[50,21.02,2281.226],[45,247.54,29929.562],[44,325.15,31555.956],[29,60.93,4443.417],[18,155.12,67555.328],[17,288.79,4562.452],[16,198.04,62894.029],[14,199.76,31436.921],[12,95.39,14577.848],[12,287.11,31931.756],[12,320.81,34777.259],[9,227.73,1222.114],[8,15.45,16859.074]];
export function keyDays(year,tz){
  return poly.map(p=>{
    const j=p.reduceRight((s,c)=>s*(year-2000)/1000+c,0), t=(j-2451545)/36525,w=35999.373*t-2.47;
    const corr=.00001*terms.reduce((s,[a,b,c])=>s+a*cos(b+c*t),0)/(1+.0334*cos(w)+.0007*cos(2*w));
    const delta=year<2005?64:year<2030?69:62.92+.32217*(year-2000)+.005589*(year-2000)**2;
    return civil((j+corr-2440587.5)*86400000-delta*1000,tz).day;
  });
}
export function localDay(day,tz){
  const start=instant(day,0,tz), end=instant(shift(day,1),0,tz);
  return {start,end,length:(end-start)/60000};
}
export const niceDate=(day,year=true)=>new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',...(year?{year:'numeric'}:{}),timeZone:'UTC'}).format(Date.parse(day));
export const duration=m=>m>=60?Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':''):m+' min';

