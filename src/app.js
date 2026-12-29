import {sun,civil,instant,iso,zone,localDay,shift,keyDays,seasons,niceDate,hh,duration,mod} from './solar.js';
import {map,pin,draw,focus,latLng,coords,toggleLayer,highlight,resetResults,circle} from './map.js';
import {detail,stateAt,timeline} from './engine.js';
import {dist,madrid} from './geometry.js';
import {loadScene,withRelief} from './providers.js';
import {search,resolveStreet,nearby,weather,geoKey,distanceLabel,norm} from './search.js';
import {read,write,pref,keep,analytics,all,save,remove,imported} from './storage.js';

const $=id=>document.getElementById(id),root=document.documentElement;
const text=(id,value)=>$(id).textContent=value;
const on=(id,fn)=>$(id).onclick=fn;
function node(tag,content,cl=''){
  const n=document.createElement(tag);if(content!=null)n.textContent=content;n.className=cl;return n;
}
function btn(label,fn,cl='wide'){
  const b=node('button',label,cl);b.onclick=fn;return b;
}
const escape=s=>String(s??'').replace(/[<>"'&]/g,c=>'&#'+c.charCodeAt(0)+';');
function row(title,info,right,run){
  const b=btn('',run,'item'),s=node('span',title);
  s.append(node('small',info));b.append(s,node('b',right));return b;
}
let toast;
function notify(s){clearTimeout(toast);text('status',s);$('status').hidden=false;toast=setTimeout(()=>$('status').hidden=true,4200)}
let generation=0, controller, worker, dialogTask;
const dlg=$('sheet'),content=$('content');
function close(){if(dlg.open)dlg.close();dialogTask?.abort();dialogTask=null}
function show(title,html=''){
  dialogTask?.abort();dialogTask=new AbortController();
  text('sheetTitle',title);content.innerHTML=html;
  if(!dlg.open)dlg.showModal();dlg.scrollTop=0;return dialogTask.signal;
}
on('close',close);
dlg.addEventListener('cancel',()=>dialogTask?.abort());
dlg.onclick=e=>{if(e.target===dlg){const r=dlg.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)close()}};
function progress(msg){$('run').hidden=!msg;text('progress',msg||'')}
function cancel(){
  generation++;controller?.abort();worker?.terminate();worker=null;progress('');
}
function compute(s,c,action,signal,update){
  return new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(new DOMException('Cancelado','AbortError'));
    const w=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
    if(action!=='year')worker=w;
    const finish=()=>{w.terminate();signal.removeEventListener('abort',abort)};
    const abort=()=>{finish();reject(new DOMException('Cancelado','AbortError'))};
    signal.addEventListener('abort',abort,{once:true});
    w.onerror=e=>{finish();reject(Error(e.message))};
    w.onmessage=({data})=>{
      if('done' in data){update?.(data.done,data.total);return}
      finish();if(data.error)reject(Error(data.error));else resolve(data.result);
    };
    w.postMessage({s,c,action});
  });
}
const startPoint=[-3.70379,40.41658],panel=$('panel');
let mode=read('sys:mode')==='bar'?'bar':'home',city=read('sys:scope',norm(read('sys:city'))==='madrid'?'':read('sys:city',''));
let p=null,name='',terrace='',windowName='',az=null,manual=false,confirmed=false;
let floor=pref('planta',2),height=pref('altura',7.5),veg=pref('arbol',false);
let tz='Europe/Madrid',time=null,playing=null,data=null,area=null,fault='',loading=false,weatherJob;
let searchJob,searchTimer,scan=null;
const home=()=>mode==='home';
const center=()=>coords(map.getCenter().wrap());
const now=()=>time??Date.now();
const clock=()=>civil(now(),tz);
const config=()=>({mode,p,name,day:clock().day,tz,az,floor,height,manual,veg,window:windowName,pin:confirmed});
const compass=a=>['N','NE','E','SE','S','SO','O','NO'][Math.round(mod(a)/45)%8];
const angle=a=>a==null?'Elegir fachada':compass(a)+' · '+Math.round(a)+'°';
const palette={night:'#39496e',sun:'#ffbf4a',shade:'#458cf0',back:'#458cf0',unknown:'#939dab'};
const labels={night:'De noche',sun:'Al sol',shade:'En sombra',back:'Sol detrás',unknown:'Sin estimación'};
const months=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const localTime=ms=>hh(civil(ms,tz).min);
function barStyle(d){
  return 'linear-gradient(90deg,'+d.spans.map(x=>palette[x.type]+' '+100*x.start/d.length+'% '+100*x.end/d.length+'%').join(',')+')';
}
function intervals(d,kind='sun',z=tz){
  const at=t=>t===d.length?'24:00':hh(civil(d.start+t*60000,z).min);
  return d.spans.filter(k=>k.type===kind).map(k=>at(k.start)+'–'+at(k.end)).join(' · ');
}
function track(d,z=tz){
  return '<div class="track" style="background:'+barStyle(d)+'"></div><small>'+(intervals(d,'sun',z)||'Sin tramos de sol calculados')+'</small>';
}
function changeTheme(alt){
  root.dataset.theme=alt?'solar':'eclipse';
  text('themeName',alt?'Solar':'Eclipse');
  document.querySelector('meta[name=theme-color]').content=alt?'#f4f0e6':'#0b1220';
}
function modalMode(){
  root.dataset.use=mode;
  $('toHome').setAttribute('aria-pressed',home());$('toBar').setAttribute('aria-pressed',!home());
  $('q').placeholder=home()?'Calle, nº y municipio':'Bar, café o restaurante';
  text('municipality',city||'Toda España');
  $('municipality').title=city||'Toda España · elige municipio';
  $('save').disabled=!p;$('shareBtn').disabled=!p;
}
function useMode(next){
  if(mode===next)return;
  stop();dismissSearch();clearScan();mode=next;write('sys:mode',mode);
  modalMode();optionsForm();refresh();
}
function size(value,move=false){
  panel.dataset.size=value;panel.scrollTop=0;
  if(value==='full'){optionsForm();weatherInfo()}
  if(move&&p&&value!=='full')focus(p,map.getZoom());
}
on('collapse',()=>size('small',true));on('expand',()=>size('full'));
on('handle',()=>size(panel.dataset.size==='mid'?'small':'mid',true));
let touchY;
$('grip').ontouchstart=e=>touchY=e.touches[0].clientY;
$('grip').ontouchend=e=>{
  const dy=e.changedTouches[0].clientY-touchY;
  if(Math.abs(dy)>18){e.preventDefault();size(dy<0?panel.dataset.size==='small'?'mid':'full':panel.dataset.size==='full'?'mid':'small',true)}
};
on('theme',()=>{changeTheme(root.dataset.theme!=='solar');write('sys-theme',root.dataset.theme);render()});
on('toHome',()=>useMode('home'));on('toBar',()=>useMode('bar'));
on('plus',()=>map.zoomIn());on('minus',()=>map.zoomOut());on('aerial',toggleLayer);

function clearScan(){
  scan=null;resetResults();text('scanBtn','Buscar en zona');
  $('scanBtn').insertAdjacentHTML('afterbegin','<svg><use href="#scan"/></svg>');
}
function pick(point,label='',opts={}){
  dismissSearch();clearScan();close();
  p=point;name=label;manual=!!opts.manual;az=opts.az??null;windowName=opts.window||'';
  terrace=opts.terrace||'';confirmed=!!opts.pin;
  if(home()&&opts.floor!=null){floor=opts.floor;height=opts.height}
  const before=clock(),newZone=opts.tz||zone(p);
  if(time!==null&&tz!==newZone)time=instant(before.day,before.min,newZone);
  tz=newZone;
  if(opts.time!==undefined)time=opts.time;
  $('q').value=label;
  modalMode();size('mid');pin(p,drag);focus(p);refresh();
}
function drag(point){pick(point,name,{manual:true,pin:!home(),window:windowName,az,terrace})}
map.on('click',e=>{
  if(!$('suggest').hidden){dismissSearch();return}
  if(scan?.rows?.length){clearScan();size('mid')}
  pick(coords(e.latlng.wrap()),'',{manual:!home(),pin:!home()});
});
on('gps',()=>{
  if(!navigator.geolocation)return notify('GPS no disponible. Toca el mapa.');
  $('gps').disabled=true;
  navigator.geolocation.getCurrentPosition(r=>{
    $('gps').disabled=false;pick([r.coords.longitude,r.coords.latitude],'Mi ubicación');
  },()=>{$('gps').disabled=false;notify('No se pudo acceder al GPS. Revisa los permisos o toca el mapa.')},{timeout:10000,enableHighAccuracy:true});
});
async function refresh(){
  cancel();data=null;area=null;fault='';loading=!!p;weatherJob?.abort();
  const version=generation;
  render();renderMore();if(!home())text('weather','');if(!p)return;
  controller=new AbortController();const signal=controller.signal;
  try{
    const s=await loadScene(p,0,veg,signal,msg=>{if(version===generation)progress(msg)},true);
    if(version!==generation)return;
    progress('Calculando exposición y estaciones…');
    const result=await compute(s,config(),'point',signal);
    if(version!==generation)return;
    area=s;data=result;
    if(home()&&result.t.az==null)fault='Falta orientación';
    if(result.t.blocked)fault='Sobre un edificio';
    if(result.t.invalid)fault='Revisa la altura';
    const update=withRelief(s);
    if(update&&result.pr&&!fault){
      loading=false;render();renderMore();
      progress('Estimación inicial · consultando relieve…');
      const improved=await update;
      if(improved&&version===generation){
        const refined=await compute(improved,config(),'point',signal).catch(()=>null);
        if(version===generation&&refined?.pr){area=improved;data=refined}
      }
    }
  }catch(e){if(version===generation)fault='Sin datos suficientes'}
  finally{
    if(version===generation){
      progress('');loading=false;render();renderMore();
      if(panel.dataset.size==='full')weatherInfo();
    }
  }
}
on('cancel',()=>{cancel();clearScan();loading=false;if(!data)fault='Cálculo cancelado';size('mid');render();renderMore()});
function why(sunPos){
  const d=detail(data?.pr,sunPos,area);
  if(home()&&data?.t.wall?.distance>12){
    d.level='baja';d.reasons.push('La fachada elegida dista más de 12 m del marcador. Comprueba el tramo naranja.');
  }
  if(home()&&data?.t.wall&&az!=null&&Math.abs(mod(az-data.t.wall.az+180)-180)>65){
    d.level='baja';d.reasons.push('La orientación indicada difiere de la fachada elegida.');
  }
  if(!home()&&!confirmed){
    d.level='baja';d.reasons.push('La posición del local es aproximada. Arrastra el punto a tu mesa.');
    if(data.t.moved>1)d.reasons.push('El marcador cae dentro del edificio. Se calcula en un punto exterior a '+Math.round(data.t.moved)+' m, señalado en naranja.');
  }
  return d;
}
function render(){
  const stamp=now(),{day,min}=civil(stamp,tz),pos=sun(stamp,data?.t.p||p||center());
  const bounds=localDay(day,tz),index=Math.floor((stamp-bounds.start)/60000);
  text('timeLabel',hh(min));$('time').value=hh(min);$('date').value=day;
  text('dateText',niceDate(day));text('live',time===null?'En directo':'Simulación');
  $('live').classList.toggle('sim',time!==null);
  const slider=$('slider');slider.max=bounds.length-5;slider.value=Math.min(index,bounds.length-5);
  slider.setAttribute('aria-valuetext',hh(min));
  $('ticks').innerHTML=Array.from({length:5},(_,i)=>'<span>'+(i===4?'24':hh(civil(bounds.start+i*bounds.length*15000,tz).min).slice(0,2))+'</span>').join('');
  slider.style.setProperty('--knob',pos.alt>0?'#ffb537':'#4488ff');
  if(data?.day&&!fault)slider.style.setProperty('--track',barStyle(data.day));else slider.style.removeProperty('--track');
  $('bearing').setAttribute('transform','rotate('+pos.az+' 60 60)');
  $('bearing').classList.toggle('night',pos.alt<=0);
  text('azimuth',Math.round(pos.az)%360+'°');text('altitude','Elev. '+Math.round(pos.alt)+'°');
  $('dial').setAttribute('aria-label','Azimut '+Math.round(pos.az)+' grados, elevación '+Math.round(pos.alt)+' grados');
  text('address',name||(home()?'Vivienda':'Terraza'));
  text('options',home()?('Planta '+floor+' · '+height.toLocaleString('es-ES')+' m · '+angle(az??data?.t.az)):(terrace||'Mesa y tiempo previsto'));
  let main,sub,state=null,style='',conf=$('confidence');conf.hidden=true;
  if(!p){
    main=home()?'Elige una fachada':'Elige una terraza';
    sub=home()?'Busca un portal o toca el mapa.':'Busca un bar o marca tu mesa en el mapa.';
  }else if(loading){main='Calculando…';sub='Puedes seguir moviendo el reloj.'}
  else if(fault||!data?.pr){
    main=fault||'Sin cobertura';
    sub=fault==='Sobre un edificio'?'Arrastra el punto a la terraza o a una fachada.':fault==='Falta orientación'?'Selecciona una fachada o indica el rumbo.':'Prueba otra vez o mueve el marcador.';
    conf.hidden=false;conf.className='baja';conf.textContent=fault==='Falta orientación'?'Elegir orientación':'Datos insuficientes · Reintentar';
    if(fault==='Revisa la altura'){
      sub='La fachada elegida mide unos '+Math.round(data.t.wall.height)+' m. Ajusta la planta o el punto.';
      conf.textContent='Cambiar altura';
    }
    conf.onclick=['Falta orientación','Revisa la altura'].includes(fault)?()=>size('full'):refresh;
  }else{
    const d=why(pos),dayData=data.day;
    const active=dayData.spans.find(x=>x.start<=index&&x.end>index);
    const next=dayData.spans.find(x=>x.start>index&&x.type==='sun');
    state=d.state;
    style=d.state==='sun'?'sun':d.state==='night'?'':'shade';
    if(home()){
      main=d.state==='night'?'De noche':d.state==='back'?'Sol detrás de la fachada':'Ventana '+labels[d.state].toLowerCase();
      sub='≈ '+duration(dayData.total)+' de sol en el día · Calle '+labels[stateAt(data.street,pos)].toLowerCase();
    }else{
      main=d.state==='sun'?'Al sol':labels[d.state];
      const nextState=dayData.spans.find(x=>x.start===active?.end);
      if(active?.type===d.state&&nextState&&d.state!=='night'){
        sub=labels[nextState.type]+' en '+duration(active.end-index)+' · '+localTime(dayData.start+active.end*60000);
      }else if(next)sub='Próximo sol · '+localTime(dayData.start+next.start*60000);
      else{
        const tomorrow=data.tomorrow??=timeline(data.pr,data.t.p,shift(day,1),tz);
        const first=tomorrow.spans.find(t=>t.type==='sun');
        sub=first?'Sol mañana · '+localTime(tomorrow.start+first.start*60000):'Sin otro tramo de sol hoy';
      }
      if(!confirmed)sub+=' · Ajusta la mesa';
    }
    conf.hidden=false;conf.className=d.level;
    conf.textContent=d.state==='night'?'Fiabilidad · Ver datos':'Confianza '+d.level+' · Ver datos';
    conf.onclick=()=>confidence(d);
  }
  text('mainText',main);$('mainText').className=style;text('subText',sub);
  if(!scan)draw(area,state?data.t:null,pos,home()?height:null,state);
}


function confidence(d){
  const u=data.t;
  show('Fiabilidad de la estimación','<p>El mapa proyecta las sombras de edificios en un plano horizontal a la altura elegida. El resultado puntual también tiene en cuenta la orientación de la ventana cuando procede, el relieve disponible y la vegetación si está activada.</p><p>Confianza '+d.level+' para la hora seleccionada.</p>'+
    d.reasons.map(r=>'<p class="card">'+escape(r)+'</p>').join('')+
    '<p>'+escape(area.source)+' · '+area.blocks.length+' partes de edificio · alcance de consulta '+area.radius+' m.</p>'+
    '<p>'+data.pr.count+' volúmenes a menos de 150 m. Hay '+data.pr.estimated+' con altura por plantas y '+data.pr.defaults+' con altura supuesta.</p>'+
    (u.wall?'<p>Fachada a '+Math.round(u.wall.distance)+' m del marcador. Altura estimada del bloque '+Math.round(u.wall.height)+' m. Orientación de la pared '+angle(u.wall.az)+'.</p>':'')+
    '<p>'+(area.dem?'Con relieve del IGN.':'Sin relieve disponible.')+' '+(veg?area.trees.length+' árboles en la consulta.':'Arbolado desactivado.')+'</p>'+
    '<p class="note">La barra estima la exposición exterior en pasos de 5 minutos. Dorado indica sol, azul indica sombra, azul oscuro indica noche y gris indica falta de datos. El mapa representa la proyección aproximada de edificios sobre el suelo. La ventana se evalúa por separado. Pueden faltar obstáculos, balcones, cubiertas, toldos, vegetación o desniveles. Las nubes se consultan aparte.</p>');
}
function stop(){clearInterval(playing);playing=null;$('playBtn').querySelector('use').setAttribute('href','#play');$('playBtn').setAttribute('aria-label','Reproducir sombras')}
function changeTime(ms){
  const before=clock().day;time=ms;const after=clock().day;
  if(scan)clearScan();
  if(before!==after)refresh();
  else{render();if(panel.dataset.size==='full'){renderMore();weatherInfo()}}
}
on('playBtn',()=>{
  if(playing)return stop();
  $('playBtn').querySelector('use').setAttribute('href','#pause');$('playBtn').setAttribute('aria-label','Pausar sombras');
  playing=setInterval(()=>{const t=now()+600000;if(civil(t,tz).day!==clock().day)return stop();changeTime(t)},450);
});
$('slider').oninput=e=>{stop();changeTime(localDay(clock().day,tz).start+e.target.valueAsNumber*60000)};
function minutes(s){const [h,m]=s.split(':').map(Number);return h*60+m}
$('time').onchange=e=>{stop();if(e.target.value)changeTime(instant(clock().day,minutes(e.target.value),tz));else render()};
$('date').onchange=e=>{stop();if(e.target.value&&e.target.validity.valid)changeTime(instant(e.target.value,clock().min,tz));else render()};
on('now',()=>{stop();changeTime(null)});
on('seasons',()=>{
  stop();const {day,min}=clock(),year=+day.slice(0,4);
  show('Fechas clave · '+year,'<p>Se mantiene la hora elegida, '+hh(min)+'.</p>');
  keyDays(year,tz).forEach((date,i)=>content.append(row(seasons[i],niceDate(date),data?.seasons&&!fault?duration(data.seasons[i].total):'›',()=>{close();changeTime(instant(date,min,tz))})));
  content.append(btn('Comparar las cuatro fechas',compare));
});
function orientation(value,initial='Automática'){
  return '<option value="">'+initial+'</option>'+Array.from({length:8},(_,i)=>'<option value="'+45*i+'" '+(value===45*i?'selected':'')+'>'+angle(45*i)+'</option>').join('');
}
function optionsForm(){
  const el=$('settingsHere');
  if(!home()){
    el.innerHTML='<p class="mini">Arrastra el marcador hasta tu mesa. Las coordenadas de los locales suelen corresponder a la entrada.</p>';
    if(p)el.append(btn('Confirmar posición de la mesa',()=>{
      if(!data?.pr||fault)return notify('Sitúa el marcador en una zona exterior con datos.');
      pick(data.t.p,name,{manual:true,pin:true,terrace,window:windowName,az});
      notify('Mesa confirmada en este punto');
    }));
    el.append(btn('Buscar bares cercanos',listNear));return;
  }
  el.innerHTML='<div class="fieldset"><label>Planta<input id="floor" type="number" min="0" max="140" step="1" value="'+floor+'"></label><label>Altura de la ventana (m)<input id="height" type="number" min="0" max="450" step="0.1" value="'+height+'"></label>'+
  '<label>Orientación<select id="orientation">'+orientation(az)+'<option value="custom" '+(az!=null&&az%45?'selected':'')+'>Personalizada</option></select></label>'+
  '<label>Grados desde el norte<input id="degrees" min="0" max="359" step="1" type="number" placeholder="Auto" value="'+(az??'')+'"></label></div>'+
  '<p class="mini">Toca el borde de la fachada. La línea naranja indica la pared elegida. Altura inicial de 3 m por planta más 1,5 m hasta el centro de la ventana. Ajusta la altura si la conoces.</p>';
  $('floor').onchange=()=>{
    if(!$('floor').checkValidity()||!$('floor').value)return optionsForm();
    floor=+$('floor').value;height=floor*3+1.5;$('height').value=height;keep('planta',floor);keep('altura',height);refresh();
  };
  $('height').onchange=()=>{
    if(!$('height').checkValidity()||!$('height').value)return optionsForm();
    height=+$('height').value;keep('altura',height);refresh();
  };
  $('orientation').onchange=e=>{
    if(e.target.value==='custom')return $('degrees').focus();
    az=e.target.value===''?null:+e.target.value;$('degrees').value=az??'';refresh();
  };
  $('degrees').onchange=e=>{
    if(!e.target.checkValidity())return optionsForm();
    az=e.target.value===''?null:+e.target.value;optionsForm();refresh();
  };
  el.append(btn('Usar la fachada más próxima',()=>{manual=false;az=null;optionsForm();refresh()}));
}
on('options',()=>size(panel.dataset.size==='full'?'mid':'full'));
function renderMore(){
  const el=$('periods');el.replaceChildren();text('origin','');
  if(!data?.day||fault)return;
  const d=data.day;
  el.innerHTML='<h3>Sol directo · '+duration(d.total)+'</h3>'+track(d)+
    '<p class="mini">Sombra diurna · '+(d.spans.filter(x=>['shade','back'].includes(x.type)).map(x=>localTime(d.start+x.start*60000)+'–'+localTime(d.start+x.end*60000)).join(' · ')||'Sin intervalos')+'</p>'+
    (d.unknown?'<p class="mini">'+duration(d.unknown)+' sin estimación por sol muy bajo.</p>':'');
  if(home()&&data.street){
    const street=data.pavement??=timeline(data.street,data.t.street,d.day,tz);
    el.insertAdjacentHTML('beforeend','<h3>A pie de calle · '+duration(street.total)+'</h3>'+track(street)+'<p class="mini">Comparación a nivel del suelo, frente a la fachada, sin restringir la orientación.</p>');
  }else if(!home()){
    const n=d.spans.filter(x=>x.type==='sun'&&d.start+x.start*60000>now())[0];
    if(n)el.append(node('p','Próximo sol · '+localTime(d.start+n.start*60000)));
    else{
      const tomorrow=data.tomorrow??=timeline(data.pr,data.t.p,shift(d.day,1),tz);
      el.append(node('p','Mañana · '+(intervals(tomorrow)||'Sin tramos de sol calculados')));
    }
  }
  text('origin',area.source+' · '+tz+' · Exposición exterior orientativa, sin nubosidad.');
}
let forecast;
async function weatherInfo(){
  if(home()||!p)return;
  const {day}=clock(),today=civil(Date.now(),tz).day;
  const key=p.map(v=>v.toFixed(2)).join()+'/'+day+'/'+tz;
  if(weatherJob?.key===key&&!weatherJob.signal.aborted)return;
  if(day<today||day>shift(today,15)){text('weather','Sin previsión para la fecha elegida.');return}
  weatherJob?.abort();const ctrl=weatherJob=new AbortController();
  ctrl.key=key;
  try{
    if(forecast?.key!==key||Date.now()-forecast.t>1200000){
      text('weather','Consultando previsión…');
      const hourly=await weather(p,day,tz,ctrl.signal);if(ctrl.signal.aborted)return;
      forecast={key,hourly,t:Date.now()};
    }
    const hour=clock().min;
    const a=forecast.hourly,i=a.time.indexOf(day+'T'+hh(hour-hour%60));
    const showVal=(k,u)=>Number.isFinite(a[k]?.[i])?Math.round(a[k][i])+u:'s/d';
    $('weather').innerHTML='<div class="card"><b>Previsión · '+hh(hour-hour%60)+'</b><p>'+showVal('temperature_2m',' °C')+' · Nubes '+showVal('cloud_cover',' %')+' · Lluvia '+showVal('precipitation_probability',' %')+' · Viento '+showVal('wind_speed_10m',' km/h')+'</p><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · CC BY 4.0</div>';
  }catch{if(!ctrl.signal.aborted)text('weather','Previsión meteorológica no disponible.')}
  finally{if(weatherJob===ctrl)weatherJob=null}
}


function setCity(value){city=value.trim();write('sys:scope',city);text('municipality',city||'Toda España');$('municipality').title=city||'Toda España'}
function dismissSearch(){clearTimeout(searchTimer);searchJob?.abort();$('suggest').hidden=true;$('q').blur()}
function historyList(){return pref('history:'+mode,[])}
function remember(r){
  keep('history:'+mode,[{name:r.name,p:r.p,kind:r.kind,detail:r.detail,terrace:r.terrace},...historyList().filter(v=>v.name!==r.name||dist(r.p,v.p)>12)].slice(0,12));
}
async function selectResult(r){
  dismissSearch();close();
  if(r.resolve){
    const c=searchJob=new AbortController();
    try{r=await resolveStreet(r.name,center(),city,c.signal)}catch{r=null}
    if(c.signal.aborted)return;
    if(!r?.p)return notify('No se pudo situar la calle. Añade el número de portal.');
  }
  remember(r);
  pick(r.p,r.name,{terrace:r.terrace,pin:r.pin});
}
function listResults(box,rs){
  box.replaceChildren();
  for(const r of rs)box.append(row(r.name,[r.terrace?'Terraza · '+r.terrace:r.kind,r.detail].filter(Boolean).join(' · '),
    r.p?distanceLabel(dist(p||center(),r.p)):'›',()=>selectResult(r)));
  if(rs.some(r=>r.geo))box.insertAdjacentHTML('beforeend','<p><a href="https://www.geoapify.com/" target="_blank" rel="noopener">Powered by Geoapify</a></p>');
}
function recent(){
  const el=$('suggest'),items=historyList();el.hidden=false;listResults(el,items);
  if(items.length)el.append(btn('Borrar historial',()=>{keep('history:'+mode,[]);recent()}));
  else el.append(node('p',home()?'Escribe calle y número. Puedes cambiar el municipio a la derecha.':'Busca por nombre o toca Cerca para ver los locales del mapa.'));
}
async function doSearch(){
  clearTimeout(searchTimer);searchJob?.abort();
  const q=$('q').value.trim(),el=$('suggest');
  if(q.length<2)return recent();
  const job=searchJob=new AbortController();
  el.hidden=false;el.replaceChildren(node('p','Buscando…'));
  try{
    const c=norm(city)==='madrid'&&!madrid(center())?startPoint:center();
    const results=await search(q,mode,c,city,job.signal,rows=>{
      if(job.signal.aborted)return;
      listResults(el,rows);
      el.append(node('p',home()?'Buscando más direcciones…':'Buscando más locales…'));
    });
    if(job.signal.aborted)return;
    if(results.length)listResults(el,results);
    else el.replaceChildren(node('p',home()?'Sin coincidencias. Comprueba el número o cambia el municipio.':'Sin locales. Prueba con el nombre y la localidad.'));
    if(results.addresses&&results.length)el.prepend(node('p','Direcciones alternativas'));
    if(results.partial)el.prepend(node('p','Búsqueda nacional no disponible. Resultados parciales.'));
    if(city)el.append(btn('Buscar en toda España',()=>{setCity('');doSearch()}));
  }catch{if(!job.signal.aborted)el.replaceChildren(node('p','No se pudo consultar el servicio.'),btn('Reintentar',doSearch))}
}
$('q').onfocus=()=>{if(!$('q').value)recent();else $('q').select()};
$('q').oninput=()=>{
  clearTimeout(searchTimer);searchJob?.abort();
  if($('q').value.trim().length<2)return recent();
  searchTimer=setTimeout(doSearch,home()?300:650);
};
$('q').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();doSearch()}else if(e.key==='Escape')dismissSearch()};
on('submit',doSearch);
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.query'))dismissSearch()});
on('municipality',()=>{
  dismissSearch();
  show('Municipio de búsqueda','<label>Municipio<input id="city" maxlength="70" placeholder="Toda España" value="'+escape(city)+'"></label><p class="note">El municipio filtra las direcciones y los nombres de locales. El botón Cerca siempre busca alrededor del mapa.</p>');
  const choose=async v=>{
    setCity(v);close();$('q').value='';
    if(!city)return;
    if(norm(city)==='madrid')map.setView(latLng(startPoint),16);
    else if(norm(city)==='santiago de compostela')map.setView([42.8806,-8.5449],16);
    else{
      const current=city;
      try{
        const r=await resolveStreet(current,center(),'',new AbortController().signal);
        if(current===city&&r?.p)map.setView(latLng(r.p),15);
      }catch{notify('Filtro guardado. Busca una calle del municipio.')}
    }
  };
  content.append(btn('Usar municipio',()=>choose($('city').value),'wide primary'));
  for(const v of ['Madrid','Santiago de Compostela',''])content.append(btn(v||'Toda España',()=>choose(v)));
  $('city').onkeydown=e=>{if(e.key==='Enter')choose(e.target.value)};
});
async function listNear(){
  const pivot=p&&map.getBounds().contains(latLng(p))?p:center();
  const sig=show('Bares cercanos','<div class="fieldset"><label>Radio (m)<select id="nearDistance"><option>250</option><option selected>500</option><option>1000</option><option>1500</option></select></label><label><input id="nearTerrace" type="checkbox">Con terraza</label></div><div id="nearRows"></div>');
  let seq=0;
  async function fill(){
    const n=++seq,box=$('nearRows');box.textContent='Buscando alrededor del punto…';
    try{
      const list=await nearby(pivot,+$('nearDistance').value,sig);
      if(sig.aborted||n!==seq)return;
      const rs=list.filter(o=>!$('nearTerrace').checked||o.terrace);
      if(rs.length)listResults(box,rs.slice(0,60));else box.textContent='Sin establecimientos documentados para ese filtro.';
    }catch{if(!sig.aborted)box.textContent='No se pudieron consultar los locales. Prueba otra vez.'}
  }
  $('nearDistance').onchange=fill;$('nearTerrace').onchange=fill;fill();
}
on('near',listNear);

function newFav(){
  if(!p)return;
  show(home()?'Guardar vivienda':'Guardar terraza','<label>Nombre<input id="favName" maxlength="90" value="'+escape(name)+'" placeholder="'+(home()?'Piso de Chamberí':'Mi terraza')+'"></label>'+
    (home()?'<label>Ventana o estancia<input id="room" maxlength="50" value="'+escape(windowName)+'" placeholder="Salón, cocina…"></label><p class="mini">Guarda otro punto con el mismo nombre para añadir una ventana a esta vivienda.</p>':'<p class="mini">Guarda el punto exacto de la mesa para recuperarlo más tarde.</p>'));
  content.append(btn('Guardar favorito',async()=>{
    const label=$('favName').value.trim();if(!label)return $('favName').focus();
    const room=home()?$('room').value.trim():'';
    const item={id:crypto.randomUUID(),mode,name:label,p:[...p],manual,floor,height,az:az??data?.t?.az??null,window:room,pin:confirmed,updated:Date.now()};
    try{
      const list=await all(mode);
      if(list.some(x=>x.name===label&&x.window===room&&dist(x.p,p)<.3&&x.height===height&&x.az===item.az)){content.append(node('p','Ya has guardado ese punto.'));return}
      await save(item);name=label;windowName=room;close();render();notify('Guardado en '+(home()?'Vivienda':'Bares'));
    }catch{content.append(node('p','No se pudo guardar en este navegador. Comprueba el espacio disponible.','error'))}
  },'wide primary'));
}
on('save',newFav);
const titleOf=v=>v.name+(v.window?' · '+v.window:'');
async function favorites(){
  const sig=show(home()?'Viviendas favoritas':'Terrazas favoritas');
  let list;try{list=await all(mode)}catch{content.textContent='No se puede acceder a los datos locales.';return}
  if(sig.aborted)return;
  if(!list.length)content.append(node('p','Selecciona un punto y pulsa Guardar para añadirlo aquí.'));
  const selected=new Set();
  const action=btn('Comparar selección (0/4)',()=>table([...selected]),'wide primary');
  action.disabled=true;
  if(list.length)content.append(action);
  for(const f of list){
    const box=node('div',null,'card');
    box.append(row(titleOf(f),home()?'Planta '+f.floor+' · '+angle(f.az):f.pin?'Mesa confirmada':'Ubicación aproximada','Abrir',()=>pick(f.p,f.name,f)));
    const ops=node('div',null,'row');
    const check=node('label','Comparar'),input=node('input');input.type='checkbox';check.prepend(input);
    input.onchange=()=>{
      if(input.checked&&selected.size>=4){input.checked=false;return}
      if(input.checked)selected.add(f);else selected.delete(f);
      action.disabled=!selected.size;action.textContent='Comparar selección ('+selected.size+'/4)';
    };
    ops.append(check,btn('Eliminar',e=>{
      const b=e.currentTarget;b.textContent='¿Confirmas?';b.onclick=async()=>{await remove(f.id);favorites()};
    },''));
    box.append(ops);content.append(box);
  }
  content.append(node('p','Los favoritos se guardan en este navegador. En Ajustes puedes crear una copia local.','note'));
}
on('saved',favorites);
async function table(items){
  const sig=show('Comparar favoritos','<p id="compareStatus">Preparando datos…</p><div class="scroller"><table id="favCompare"></table></div>');
  const year=+clock().day.slice(0,4),rows=[['Lugar'],[niceDate(clock().day)],['Primavera'],['Verano'],['Otoño'],['Invierno'],['Año '+year],...months.map(n=>[n])];
  for(let i=0;i<items.length;i++){
    const f=items[i];text('compareStatus','Calculando '+(i+1)+' de '+items.length+'…');
    rows[0].push(titleOf(f));
    try{
      const s=await loadScene(f.p,0,veg,sig);
      if(sig.aborted)return;
      const r=await compute(s,{...config(),...f,tz:zone(f.p)},'year',sig);
      if(!r.year||(home()&&r.t.az==null))throw Error();
      const values=[duration(r.day.total),...r.seasons.map(t=>duration(t.total)),r.year.hours+' h',...r.year.means.map(duration)];
      values.forEach((v,j)=>rows[j+1].push(v));
    }catch{if(sig.aborted)return;rows.slice(1).forEach(r=>r.push('Sin datos'))}
    const grid=$('favCompare');grid.replaceChildren();
    rows.forEach((values,j)=>{const tr=node('tr');values.forEach(v=>tr.append(node(j?'td':'th',v)));grid.append(tr)});
  }
  text('compareStatus','Sol directo estimado · '+year+'. Los meses muestran la media diaria.');
}
function compare(){
  stop();
  show('Comparativa temporal','<p>Exposición exterior · '+clock().day.slice(0,4)+'</p>');
  if(data?.seasons&&!fault){
    data.seasons.forEach((d,i)=>{
      const card=node('div',null,'card');
      card.append(row(seasons[i],niceDate(d.day),duration(d.total),()=>{close();changeTime(instant(d.day,clock().min,tz))}));
      card.insertAdjacentHTML('beforeend',track(d));content.append(card);
    });
    content.append(btn('Ver los doce meses',annualView,'wide primary'));
    const pair=btn('Comparar dos fechas',comparePair);
    content.append(pair);
  }else content.append(node('p','Selecciona un punto con datos para comparar sus estaciones.'));
  content.append(btn('Comparar favoritos',favorites));
}
on('compare',compare);
function comparePair(){
  const d=clock().day;
  show('Comparar dos fechas','<div class="fieldset">'+['Primera fecha','Segunda fecha'].map((title,i)=>
    '<label>'+title+'<input id="pair'+i+'" type="date" min="1900-01-01" max="2100-12-31" value="'+(i?shift(d,d>'2100-06-30'?-182:182):d)+'"></label>').join('')+'</div><div id="pairResult"></div>');
  function update(){
    const el=$('pairResult');el.replaceChildren();
    const dates=[$('pair0'),$('pair1')];
    if(!data?.pr||dates.some(x=>!x.value||!x.validity.valid))return;
    const days=dates.map(x=>timeline(data.pr,data.t.p,x.value,tz));
    for(const period of days){
      const card=node('div',null,'card');
      card.append(row(niceDate(period.day),'Ver a las '+hh(clock().min),duration(period.total),()=>{close();changeTime(instant(period.day,clock().min,tz))}));
      card.insertAdjacentHTML('beforeend',track(period));el.append(card);
    }
    const diff=days[1].total-days[0].total;
    el.append(node('p',diff?'La segunda fecha tiene aproximadamente '+duration(Math.abs(diff))+(diff>0?' más':' menos')+' de sol.':'El tiempo de sol estimado es el mismo.'));
  }
  $('pair0').onchange=$('pair1').onchange=update;update();
  content.append(btn('Ver estaciones',compare));
}
async function annualView(){
  if(!data?.pr||fault)return notify('Elige primero un punto con datos.');
  const sig=show('Exposición anual · '+clock().day.slice(0,4),'<p>Calculando los doce meses…</p>');
  try{
    const result=await compute(area,config(),'year',sig);if(sig.aborted)return;
    const yr=result.year;
    content.innerHTML='<h2>≈ '+yr.hours+' h de sol al año</h2><p>Media diaria por mes</p>';
    yr.means.forEach((m,i)=>{
      const bar=node('div',null,'month'),fill=node('i');
      fill.style.width=(m/Math.max(1,...yr.means)*100)+'%';
      bar.append(node('span',months[i]),fill,node('span',duration(m)));content.append(bar);
    });
    content.append(node('p','Se simulan todos los días en intervalos de 10 minutos. Las condiciones meteorológicas y los cambios de follaje quedan fuera del cálculo.','note'));
    content.append(btn('Comparar estaciones',compare));
  }catch{if(!sig.aborted)content.textContent='No se pudo calcular el año.'}
}
on('annual',annualView);


function scanForm(){
  stop();
  const saved=pref('scan:'+mode,{});
  const day=clock().day, year=+day.slice(0,4);
  show('Buscar en zona',
    '<p>'+(home()?'Localiza fachadas a la altura de tu ventana. No indica pisos disponibles.':'Busca terrazas que cumplan tu plan durante la estancia.')+'</p>'+
    '<div class="fieldset"><label>Centro de la zona<select id="pivot">'+(p?'<option value="pin">Marcador</option>':'')+'<option value="map">Centro del mapa</option></select></label>'+
    '<label>Radio<select id="radius">'+[75,100,150,250,500].map(r=>'<option value="'+r+'" '+(r===(saved.radius||100)?'selected':'')+'>'+r+' m</option>').join('')+'</select></label>'+
    '<label>Condición<select id="want"><option value="sun">Sol</option><option value="shade">Sombra</option></select></label>'+
    '<label>Fecha<input id="scanDay" type="date" min="1900-01-01" max="2100-12-31" value="'+day+'"></label></div>'+
    '<div class="row"><button id="winter">Invierno</button><button id="summer">Verano</button><button id="morning">Mañanas</button></div>'+
    (home()?'<div class="fieldset"><label>Altura (m)<input id="scanHeight" type="number" step="0.1" min="0" max="450" value="'+height+'"></label><label>Orientación<select id="scanAngle">'+orientation(saved.angle,'Cualquiera')+'</select></label></div><label><input id="allDay" type="checkbox" checked>Día completo</label>':'')+
    '<div class="fieldset" id="hours"><label>'+(home()?'Desde':'Llegada')+'<input id="from" type="time" value="'+hh(clock().min)+'"></label>'+
    '<label>'+(home()?'Hasta<input id="until" type="time" value="'+hh(Math.min(1439,clock().min+180))+'">':'Estancia (min)<input type="number" id="stay" min="5" max="720" value="'+(saved.duration||120)+'">')+'</label></div>'+
    '<label id="every"><input id="continuous" type="checkbox" '+(!home()?'checked':'')+'>Durante toda la franja</label>'+
    '<label id="minLabel">Horas mínimas acumuladas<input type="number" min="0.1" max="24" step="0.1" id="minHours" value="'+(home()?4:1)+'"></label>'+
    (home()?'<label><input type="checkbox" id="yearSearch">Comparar también el sol anual</label>':'<label><input type="checkbox" id="documented" checked>Solo con terraza documentada</label>')+
    '<label><input type="checkbox" id="strict">Excluir estimaciones de confianza baja</label>'+
    '<p class="note">Se analizan hasta 140 segmentos de fachada o 75 locales por búsqueda. Los puntos de locales son aproximados salvo mesas confirmadas. Puedes reducir el radio para ver más detalle.</p><p id="bad" class="error"></p>');
  $('want').value=saved.want||'sun';
  function toggle(){
    const a=!!$('allDay')?.checked;
    $('hours').hidden=a;$('every').hidden=a;$('minLabel').hidden=!a&&$('continuous').checked;
  }
  $('continuous').onchange=toggle;if(home())$('allDay').onchange=toggle;toggle();
  const scanYear=()=>+$('scanDay').value.slice(0,4)||year;
  on('winter',()=>$('scanDay').value=keyDays(scanYear(),tz)[3]);on('summer',()=>$('scanDay').value=keyDays(scanYear(),tz)[1]);
  on('morning',()=>{
    if(home()){$('allDay').checked=false;$('until').value='12:00';$('minHours').value='1'}
    $('from').value='08:00';toggle();
  });
  content.append(btn('Analizar zona',async()=>{
    const point=$('pivot').value==='map'?center():p,chosen=$('scanDay').value;
    const allDay=!!$('allDay')?.checked,continuous=!allDay&&$('continuous').checked;
    const z=zone(point),from=allDay?0:minutes($('from').value);
    if(!chosen||!$('scanDay').validity.valid||!Number.isFinite(from)||(!allDay&&home()&&!$('until').value))return text('bad','Elige la fecha y las horas.');
    const length=allDay?localDay(chosen||day,z).length:home()?(instant(chosen,minutes($('until').value),z)-instant(chosen,from,z))/60000:+$('stay').value;
    const f={radius:+$('radius').value,angle:$('scanAngle')?.value?+$('scanAngle').value:null,want:$('want').value,
      year:!!$('yearSearch')?.checked,all:allDay,continuous,from,duration:length,required:continuous?length:Math.round(60*Number($('minHours').value)),strict:$('strict').checked,documented:!!$('documented')?.checked};
    if(!Number.isInteger(length)||length<1||!(f.required>0&&f.required<=length)||(!continuous&&!$('minHours').checkValidity())||
       (!home()&&(!$('stay').validity.valid||!$('stay').value))||(home()&&(!$('scanHeight').validity.valid||!$('scanHeight').value)))return text('bad','Revisa fecha, altura y horas. El mínimo debe caber en la franja.');
    keep('scan:'+mode,f);
    const c={...config(),day:chosen,tz:z,filters:f,p:point,height:home()?+$('scanHeight').value:0};
    close();runScan(c);
  },'wide primary'));
}
async function runScan(c){
  cancel();clearScan();loading=false;weatherJob?.abort();
  const id=generation,ctrl=controller=new AbortController(),sig=ctrl.signal;
  size('small');draw(null);circle(c.p,c.filters.radius,true);
  try{
    if(!home()){
      progress('Localizando terrazas…');
      const pins=(await all('bar').catch(()=>[])).filter(f=>f.pin&&dist(f.p,c.p)<=c.filters.radius).map(a=>({...a,d:dist(a.p,c.p),terrace:'Mesa confirmada'}));
      const pois=await nearby(c.p,c.filters.radius,sig).catch(e=>{if(pins.length)return [];throw e});
      c.places=[...pins,...pois.filter(a=>(!c.filters.documented||a.terrace)&&!pins.some(f=>norm(f.name)===norm(a.name)&&dist(f.p,a.p)<30))];
      if(!c.places.length)throw Error('Sin locales documentados en el radio elegido. Prueba a cambiar los filtros.');
    }
    if(sig.aborted)return;
    const s=await loadScene(c.p,c.filters.radius,c.veg,sig,m=>{if(!sig.aborted)progress(m)});
    progress('Analizando obstáculos…');
    const result=await compute(s,c,'inverse',sig,(a,b)=>progress('Analizando '+(a+1)+' de '+b+'…'));
    if(id!==generation)return;
    scan={...result,c,source:s.source,partial:s.partial};
    $('scanBtn').textContent='Resultados · '+result.rows.length;
    highlight(c.p,result.radius,result.rows,c.filters.want,chooseScan);
    showScan();
  }catch(e){
    if(id!==generation)return;
    clearScan();size('mid');render();
    show('Búsqueda en zona','<p>'+escape(e.message.startsWith('Sin locales')?e.message:'No hay cobertura suficiente para esta zona. Intenta un radio menor o vuelve a probar más tarde.')+'</p>');
    content.append(btn('Cambiar filtros',scanForm));
  }finally{if(id===generation)progress('')}
}
function chooseScan(r){
  const c=scan.c,f=c.filters;
  time=instant(c.day,f.all?clock().min:f.from,c.tz);
  pick(r.p,home()?'Fachada · '+angle(r.az):r.name,{height:c.height,floor:home()?Math.max(0,Math.round((c.height-1.5)/3)):0,manual:true,az:r.az,pin:r.pin,terrace:r.terrace});
}
function showScan(){
  const {c,rows,total,checked,usable,source}=scan,f=c.filters;
  show('Resultados · '+rows.length,'<p>'+niceDate(c.day)+' · '+(f.all?'Día completo':hh(f.from)+' · '+duration(f.duration))+' · '+(f.want==='sun'?'Sol':'Sombra')+'</p>'+
    '<p class="note">'+source+' · '+usable+' evaluables de '+checked+' examinados, '+total+' candidatos. '+(home()?'Altura '+c.height.toLocaleString('es-ES')+' m.':'Confirma siempre dónde está la mesa.')+'</p>'+
    (scan.radius<f.radius?'<p class="error">Cobertura parcial. Solo se han analizado '+scan.radius+' m de los '+f.radius+' m solicitados.</p>':''));
  const actions=node('div',null,'row');
  actions.append(btn('Ver mapa',close,'primary'),btn('Cambiar filtros',scanForm,''),btn('Salir',()=>{clearScan();close();size('mid');refresh()},''));
  content.append(actions);
  if(!rows.length)content.append(node('p','Sin coincidencias entre los puntos evaluados. Amplía la franja o cambia el radio.'));
  for(const a of rows){
    content.append(row(home()?'Fachada '+angle(a.az):a.name,
      [distanceLabel(a.d),a.year?'≈ '+a.year.hours+' h/año':'',a.low?'Confianza baja':'',a.guess?'Mesa estimada':''].filter(Boolean).join(' · '),
      '≈ '+duration(a.n),()=>chooseScan(a)));
  }
}
on('scanBtn',()=>scan?showScan():scanForm());


on('shareBtn',async()=>{
  if(!p)return;
  const stamp=now(),u=new URL(location.origin+location.pathname);
  u.hash=new URLSearchParams({bar:'1',x:p[0].toFixed(6),y:p[1].toFixed(6),t:Math.floor(stamp/60000),pin:confirmed?'1':'0'}).toString();
  try{
    if(navigator.share)return await navigator.share({title:'Sol y Sombra',text:'Terraza · '+niceDate(clock().day)+' · '+hh(clock().min),url:u.href});
    await navigator.clipboard.writeText(u.href);notify('Enlace copiado');
  }catch(e){if(e.name!=='AbortError')show('Enlace de la terraza','<label>Ubicación, fecha y hora<input readonly value="'+escape(u.href)+'"></label>')}
});
function settings(){
  show('Ajustes y privacidad','<label><input id="trees" type="checkbox" '+(veg?'checked':'')+'>Estimar arbolado de Madrid</label>'+
    '<p class="note">Usa alturas del inventario municipal y una copa aproximada. No conoce la poda ni el follaje del día.</p>'+
    '<h3>Google Analytics</h3><p class="mini">Analítica de visitas '+(read('terraza-consent')==='yes'?'activada':'desactivada')+'. La elección se guarda en este navegador. La app no incluye tus búsquedas ni favoritos en los eventos de medición.</p>'+
    '<div class="row"><button id="noGA">Rechazar</button><button id="yesGA">Aceptar</button></div>'+
    '<h3>Datos locales</h3><p class="mini">Si borras los datos del navegador puedes perder los favoritos.</p><div class="row"><button id="backup">Exportar</button><button id="restore">Importar</button></div><input hidden type="file" id="file" accept=".json,application/json"><button id="clear" class="wide">Borrar historial de ambos modos</button>'+
    '<p id="storageStatus"></p><details><summary>Proveedor opcional · Geoapify</summary><p>Solo para claves públicas de navegador restringidas a este origen. No introduzcas credenciales privadas. La clave se guarda en este dispositivo.</p><label>Clave pública de navegador<input id="api" type="password" maxlength="160" autocomplete="off" value="'+escape(geoKey())+'"></label><button id="applyKey">Guardar proveedor</button></details>'+
    '<h3>Fuentes y límites</h3><p class="mini">El sol directo se estima en exteriores. La posición aproximada de una entrada no identifica una ventana ni una mesa. La distancia es en línea recta. La búsqueda y las consultas de mapa, meteorología y edificios pueden transmitir a sus respectivos proveedores el texto de consulta o la zona seleccionada.</p>'+
    '<p class="mini">Origen de los datos · <a href="https://datos.madrid.es/pages/condiciones-generales-ayuntamiento-de-madrid">Ayuntamiento de Madrid</a>. <a href="./datos/fuentes.json" target="_blank">Fuentes y fechas del callejero, censo y arbolado</a>. Alturas estimadas del <a href="https://geoportal.madrid.es/IDEAM_WBGEOPORTAL/dataset.iam?id=ALTURAS_EDIFICIOS">Geoportal de Madrid</a> · 01/07/2026 · CC BY 4.0. Índices transformados para búsqueda y cálculo local.</p>'+
    '<p class="mini">© <a href="https://www.openstreetmap.org/copyright">Colaboradores de OpenStreetMap</a> · ODbL. Consulta de edificios y lugares por Overpass. Al buscar bares se envían el texto y el municipio seleccionado a Photon (Komoot). Geometría también a partir de <a href="https://www.catastro.hacienda.gob.es/webinspire/index.html">D. G. del Catastro · INSPIRE</a>, sin validez catastral. <a href="https://www.scne.es/productos.html#CartoCiudad">CC BY 4.0 CartoCiudad</a>. Ortofotos PNOA y terreno MDT05 derivado del PNOA-LiDAR © <a href="https://www.ign.es/">IGN</a> · CC BY 4.0. Predicción de <a href="https://open-meteo.com/">Open-Meteo</a> · CC BY 4.0. <a href="https://www.geoapify.com/">Powered by Geoapify</a> si está configurado. <a href="./vendor/LEAFLET-LICENSE.txt">Leaflet</a>.</p>'+
    '<p class="mini">Los modelos solares de <a href="./datos/sol/indice.json">Madrid</a> y <a href="./datos/sol-santiago/indice.json">Santiago</a> se han elaborado a partir de datos de la Dirección General del Catastro del Ministerio de Hacienda, titular de la información original. Edición de 21/08/2026. Volúmenes simplificados con alturas estimadas de 3 m por planta. Sin validez catastral.</p>'+
    '<p class="mini">Locales del centro de Santiago · <a href="./datos/bares-santiago.bin" download>extracto independiente</a> de 27/12/2026, © colaboradores de OpenStreetMap, <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>.</p>'+
    '<p class="mini">Hora local de España peninsular y Canarias. Fuera de España se usa la zona del dispositivo. Versión web 2.0.</p>');
  $('trees').onchange=e=>{veg=e.target.checked;keep('arbol',veg);close();clearScan();refresh()};
  for(const [id,value] of [['noGA','no'],['yesGA','yes']])on(id,()=>{analytics(value);$('consent').hidden=true;settings()});
  on('applyKey',()=>{write('sys:geoapify',$('api').value.trim());close();notify('Preferencia guardada')});
  on('clear',()=>{keep('history:home',[]);keep('history:bar',[]);text('storageStatus','Historial borrado.')});
  on('backup',async()=>{
    try{
      const data=await all();
      if(!data.length)return text('storageStatus','Todavía no hay favoritos.');
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
      link.download='Sol-y-Sombra-favoritos.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }catch{text('storageStatus','Error de almacenamiento.')}
  });
  on('restore',()=>$('file').click());
  $('file').onchange=async e=>{
    try{
      const file=e.target.files[0];if(!file||file.size>2e6)throw Error();
      const f=JSON.parse(await file.text());await imported(f);
      text('storageStatus',f.length+' favoritos importados. Los anteriores se conservan.');
    }catch{text('storageStatus','La copia no es válida o no se pudo guardar.')}
  };
}
on('settings',settings);
for(const [id,choice] of [['reject','no'],['accept','yes']])on(id,()=>{analytics(choice);$('consent').hidden=true});
function init(){
  const url=new URLSearchParams(location.hash.slice(1));
  if(location.hash||location.search)history.replaceState(null,'',location.pathname);
  const x=+url.get('x'),y=+url.get('y'),stamp=+url.get('t')*60000;
  const shared=url.get('bar')==='1'&&url.has('x')&&url.has('y')&&url.has('t')&&Math.abs(x)<=180&&Math.abs(y)<=85&&stamp>=Date.UTC(1900,0)&&stamp<Date.UTC(2101,0);
  if(shared){mode='bar';time=stamp;write('sys:mode',mode)}
  const base=shared?[x,y]:norm(city)==='santiago de compostela'?[-8.5449,42.8806]:startPoint;
  changeTheme(read('sys-theme')==='solar');map.setView(latLng(base),17);modalMode();optionsForm();
  if(shared)pick(base,'Terraza compartida',{pin:url.get('pin')==='1',manual:true});
  else render();
  map.on('moveend',()=>{if(!p)render()});
  setInterval(()=>{if(time===null&&!document.hidden){
    if(data?.day?.day&&data.day.day!==clock().day)refresh();else render();
    if(panel.dataset.size==='full')weatherInfo();
  }},60000);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)stop();else if(time===null){if(data?.day?.day!==clock().day&&p)refresh();else render()}
  });
  $('consent').hidden=['yes','no'].includes(read('terraza-consent'));analytics();
  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
      const announce=()=>{
        if(!reg.waiting||!navigator.serviceWorker.controller)return;
        const b=btn('Nueva versión · Actualizar',()=>{
          navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});
          reg.waiting?.postMessage('ACTIVATE');
        },'glass');
        b.style.cssText='position:fixed;bottom:25px;left:15px;z-index:18;background:var(--solid)';document.body.append(b);
      };
      announce();reg.onupdatefound=()=>{const w=reg.installing;if(w)w.onstatechange=()=>{if(w.state==='installed')setTimeout(announce,200)}};
    }).catch(()=>{});
  }
}
init();
