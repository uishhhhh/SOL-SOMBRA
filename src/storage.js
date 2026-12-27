export function read(k,d=null){try{return localStorage.getItem(k)??d}catch{return d}}
export function write(k,v){try{localStorage.setItem(k,v);return true}catch{return false}}
export function pref(k,d){try{return JSON.parse(read('sys:'+k))??d}catch{return d}}
export function keep(k,v){return write('sys:'+k,JSON.stringify(v))}
const id='G-TFETQKRHR4';
let started=false;
export function analytics(choice){
  if(choice)write('terraza-consent',choice);
  const allow=(choice||read('terraza-consent'))==='yes';
  window['ga-disable-'+id]=!allow;
  if(!allow&&started)window.gtag('consent','update',{analytics_storage:'denied'});
  if(!allow)return;
  window.dataLayer=window.dataLayer||[];
  window.gtag=function(){window.dataLayer.push(arguments)};
  window.gtag('consent','update',{analytics_storage:'granted',ad_storage:'denied',ad_personalization:'denied',ad_user_data:'denied'});
  if(started)return;
  started=true;
  const tag=document.createElement('script');
  tag.async=true;tag.src='https://www.googletagmanager.com/gtag/js?id='+id;
  document.head.appendChild(tag);
  window.gtag('js',new Date());
  window.gtag('config',id,{page_location:location.origin+location.pathname,page_title:'Sol y Sombra',page_referrer:'',allow_google_signals:false,allow_ad_personalization_signals:false});
}
let db;
function open(){
  return db??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('sys-favoritos',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('sites',{keyPath:'id'});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
async function sites(fn,mode='readonly'){
  const conn=await open();
  return new Promise((resolve,reject)=>{
    const tx=conn.transaction('sites',mode),req=fn(tx.objectStore('sites'));
    tx.oncomplete=()=>resolve(req?.result);tx.onabort=tx.onerror=()=>reject(tx.error);
  });
}
export const all=async mode=>(await sites(s=>s.getAll())).filter(f=>!mode||f.mode===mode).sort((a,b)=>b.updated-a.updated);
export const save=f=>sites(s=>s.put(f),'readwrite');
export const remove=id=>sites(s=>s.delete(id),'readwrite');
export function validate(f){
  return f&&typeof f.name==='string'&&f.name.trim().length>0&&f.name.length<=100&&['bar','home'].includes(f.mode)
    &&Array.isArray(f.p)&&f.p.length===2&&f.p.every(Number.isFinite)&&Math.abs(f.p[0])<=180&&Math.abs(f.p[1])<=85
    &&Number.isFinite(f.height)&&f.height>=0&&f.height<=450&&Number.isInteger(f.floor)&&f.floor>=0&&f.floor<=140
    &&(f.az===null||Number.isFinite(f.az)&&f.az>=0&&f.az<360)
    &&(!f.window||typeof f.window==='string'&&f.window.length<=60);
}
export function imported(rows){
  if(!Array.isArray(rows)||!rows.length||rows.length>500||!rows.every(validate))throw Error('Copia de favoritos no válida');
  return sites(s=>{for(const r of rows)s.put({id:crypto.randomUUID(),mode:r.mode,name:r.name,p:r.p,height:r.height,floor:r.floor,az:r.az,
    manual:!!r.manual,pin:!!r.pin,window:r.window||'',updated:Date.now()})},'readwrite');
}

