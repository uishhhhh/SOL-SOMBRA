import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {sun,keyDays,localDay,zone,instant,civil} from '../src/solar.js';
import {metres,scene,containing,walls,dist,facadeCandidates} from '../src/geometry.js';
import {profile,stateAt,timeline,match,detail,annual,sampleYear} from '../src/engine.js';
import {target,calculate,inverse} from '../src/compute.js';
import {osmBlocks,cityBlocks,decodeCell} from '../src/providers.js';
import {norm,rank} from '../src/search.js';
import {validate} from '../src/storage.js';

const p=[-3.70379,40.41658],tz='Europe/Madrid',day='2026-12-21';
function ring(x,y,r,u){return [[x,y],[r,y],[r,u],[x,u],[x,y]].map(([a,b])=>metres(p,a,b))}
const obstacle={h:20,quality:'altura OSM',rings:[ring(-20,-40,20,-30)]};
const fixture=(arr=[obstacle],trees=[])=>scene(p,arr,null,trees,{radius:300});
const noon={alt:25,az:180};
const base={p,tz,day,mode:'home',height:7.5,az:180,manual:true,veg:false};
test('Posición solar, ejemplo SPA de NREL de 17/10/2003. Margen para la refracción',()=>{
  const pos=sun(Date.parse('2003-10-17T19:30:30Z'),[-105.1786,39.742476]);
  assert.ok(Math.abs(pos.az-194.34024)<.03);
  assert.ok(Math.abs(pos.alt-39.88838)<.05);
});
test('Las cuatro estaciones se calculan para cada año en hora local',()=>{
  assert.deepEqual(keyDays(2026,tz),['2026-03-20','2026-06-21','2026-09-23','2026-12-21']);
  assert.equal(keyDays(2024,tz)[1],'2024-06-20');
  assert.equal(zone([-15.43,28.12]),'Atlantic/Canary');
});
test('Cambio de hora peninsular. No se pierde ni se inventa una hora',()=>{
  assert.equal(localDay('2026-03-29',tz).length,1380);
  assert.equal(localDay('2026-10-25',tz).length,1500);
  assert.equal(civil(instant('2026-03-29',150,tz),tz).min,210);
  assert.equal(instant('2026-10-25',150,tz,true)-instant('2026-10-25',150,tz),3600000);
});
test('Un volumen de 20 m a 30 m da sombra a la acera y deja pasar el sol a 9 m',()=>{
  const s=fixture(),street=profile(s,p),window=profile(s,p,9,180);
  assert.equal(stateAt(street,noon),'shade');
  assert.equal(stateAt(window,noon),'sun');
  assert.equal(stateAt(profile(s,p,9,0),noon),'back');
  assert.equal(stateAt(profile(s,p,9,90),noon),'back');
  assert.equal(stateAt(window,{alt:-1,az:180}),'night');
  assert.ok(detail(street,noon,s).reasons[0].includes('20 m'));
});
test('Sin cobertura o dentro de un edificio no se anuncia sol',()=>{
  assert.equal(profile(fixture([]),p),null);
  assert.equal(profile(fixture(),metres(p,0,-34)),null);
  assert.equal(stateAt(null,noon),'unknown');
  assert.equal(stateAt(null,{alt:-4,az:180}),'night');
});
test('El patio permanece vacío y la normal sale de la pared',()=>{
  const s=fixture([{...obstacle,rings:[ring(-30,-30,30,30),ring(-10,-10,10,10)]}]);
  assert.ok(!containing(s,[0,0]));
  assert.ok(containing(s,[15,0]));
  const w=walls(s,[0,-9]);
  assert.equal(w.az,0);assert.ok(!containing(s,w.q));
  assert.equal(facadeCandidates(s,p,40,25,null).total,0);
});
test('Una ventana por encima de la altura estimada requiere revisar la planta',()=>{
  const r=calculate(fixture(),{...base,p:metres(p,0,-31),height:25});
  assert.equal(r.t.invalid,true);assert.ok(!r.day);
});
test('No se asigna un rumbo de ventana a un punto manual sin fachada',()=>{
  const r=calculate(fixture(),{...base,az:null});
  assert.equal(r.t.az,null);assert.ok(!r.day);
});
test('Mesa documentada frente a mesa confirmada en el mapa',()=>{
  const s=fixture(),c={...base,mode:'bar',p:metres(p,0,-33),manual:false};
  const estimated=target(s,c),fixed=target(s,{...c,pin:true});
  assert.ok(estimated.moved>2&&!estimated.blocked);
  assert.ok(fixed.blocked);assert.equal(dist(c.p,fixed.p),0);
});
test('Exposición anual y tramos diarios coherentes',()=>{
  const s=fixture(),pr=profile(s,p,25,180),d=timeline(pr,p,day,tz);
  assert.equal(d.spans[0].start,0);
  assert.equal(d.spans.at(-1).end,1440);
  assert.ok(d.total>490&&d.total<600);
  assert.equal(d.total,d.spans.filter(k=>k.type==='sun').reduce((n,k)=>n+k.end-k.start,0));
  const months=sampleYear(p,2024,tz);
  assert.equal(months[1].length,29);
  assert.equal(annual(pr,months).means.length,12);
});
test('La sombra de noche no cuenta y se exige permanencia si se activa el filtro',()=>{
  const pr=profile(fixture(),p,25);
  assert.equal(match(pr,p,instant(day,0,tz),60,'shade',1,false),-1);
  assert.equal(match(pr,p,instant(day,720,tz),120,'sun',120,true),120);
  assert.equal(match(pr,p,instant(day,1020,tz),120,'sun',1,true),-1);
  assert.ok(match(pr,p,instant(day,1020,tz),120,'sun',1,false)>0);
});
test('Búsqueda inversa. Se exige el radio, el intervalo y la condición',()=>{
  const filters={radius:100,want:'shade',continuous:true,required:60,duration:60,from:780};
  const c={...base,mode:'bar',places:[{p,pin:true},{p:metres(p,0,180),pin:true}],filters};
  const r=inverse(fixture(),c);assert.equal(r.rows.length,1);assert.equal(r.rows[0].n,60);
  assert.equal(inverse(fixture(),{...c,filters:{...filters,from:60}}).rows.length,0);
});
test('Edificio elevado y copa optativa dejan pasar el sol por debajo',()=>{
  const raised=fixture([{...obstacle,min:12}]);
  assert.equal(stateAt(profile(raised,p),{alt:10,az:180}),'sun');
  assert.equal(stateAt(profile(raised,p),noon),'shade');
  const woods=fixture([{...obstacle,h:1}],[[...metres(p,0,-10),10]]);
  assert.equal(stateAt(profile(woods,p),noon),'sun');
  assert.equal(stateAt(profile(woods,p,0,null,true),noon),'shade');
});
test('El terreno se evalúa en el horizonte del observador',()=>{
  const s=fixture([{...obstacle,h:1}]);
  const data=new Float32Array(400);
  data.fill(20,12*20,13*20);
  s.dem={n:20,span:100,mean:0,data};
  assert.equal(stateAt(profile(s,p),noon),'shade');
});
test('OSM ensambla una relación con hueco, interpreta unidades y separa partes',()=>{
  const geom=r=>r.map(([lon,lat])=>({lon,lat}));
  const r=ring(-8,-8,8,8);
  const a=osmBlocks([{type:'relation',tags:{building:'yes',height:'30 ft'},members:[
    {type:'way',ref:1,role:'outer',geometry:geom(r.slice(0,3))},
    {type:'way',ref:2,role:'outer',geometry:geom(r.slice(2))},
    {type:'way',ref:3,role:'inner',geometry:geom(ring(-2,-2,2,2))}
  ]}]);
  assert.equal(a.length,1);assert.equal(a[0].rings.length,2);
  assert.ok(Math.abs(a[0].h-9.144)<.001);
  const part=osmBlocks([{type:'way',id:10,tags:{building:'yes'},geometry:geom(r)},
    {type:'way',id:12,tags:{'building:part':'yes','building:levels':4,'roof:height':'2 m'},geometry:geom(r)}]);
  assert.equal(part.length,1);assert.equal(part[0].h,14);
});
test('Dos cuerpos municipales, un multipolígono',()=>{
  const g=cityBlocks({features:[{properties:{ALTURA:'17.5'},geometry:{type:'MultiPolygon',coordinates:[[ring(0,0,1,1)],[ring(2,2,3,3)]]}}]});
  assert.equal(g.length,2);assert.equal(g[0].h,17.5);
});
test('Variantes lingüísticas, duplicados, orden y coordenada de longitud cero',()=>{
  assert.equal(norm(' VÍA'),'via');
  const near=metres(p,1,1);
  const list=rank([{name:'Rúa do Sol',p:near},{name:'Calle del Sol',p},{name:'Sol',p:[0,40]}],p);
  assert.equal(list.length,2);assert.deepEqual(list[0].p,p);
});
test('Se rechazan favoritos inválidos o fuera de rango',()=>{
  const item={...base,name:'Piso',floor:2};
  assert.ok(validate(item));
  assert.ok(!validate({...item,p:[0,430]}));
  assert.ok(!validate({...item,az:360}));
  assert.ok(!validate({...item,mode:'otro'}));
});
test('Los paquetes de obstáculos se descomprimen y cubren la Puerta del Sol',()=>{
  const file=path=>readFileSync(new URL('../datos/sol/'+path,import.meta.url));
  const data=JSON.parse(file('indice.json'));
  let count=0;const out=[];
  const chunks=new Map();
  for(const [x,y,a,b,id,start,len] of data.celdas){
    if(!chunks.has(id))chunks.set(id,gunzipSync(file(id+'.bin')));
    const bytes=chunks.get(id);assert.ok(start+len<=bytes.length);
    const entries=[];
    decodeCell(bytes,start,len,[x-.001,y-.001,a+.001,b+.001],entries);
    count+=entries.length;
    if(x<=p[0]&&p[0]<=a&&y<=p[1]&&p[1]<=b)out.push(...entries);
  }
  assert.equal(count,data.prismas);
  const s=fixture(out),w=walls(s,[0,0]);
  assert.ok(w&&w.distance<20&&w.height>0);
});

import {shadowSection} from '../src/geometry.js';
test('Madrid 29/12, 13:25. Calle en sombra y ventana SO al sol',()=>{
  const pos=sun(Date.parse('2026-12-29T12:25:00Z'),p);
  assert.equal(Math.round(pos.az),182);
  assert.equal(Math.round(pos.alt),26);
  const s=fixture(),b=s.blocks[0],tan=Math.tan(pos.alt*Math.PI/180);
  for(const height of [0,1.5,10.5,19,21]){
    const length=(shadowSection(b,height)?.top??0)/tan;
    const state=stateAt(profile(s,p,height,242),pos);
    assert.equal(state,length*Math.abs(Math.cos(pos.az*Math.PI/180))>=30?'shade':'sun');
    if(height===0)assert.equal(state,'shade');
    if(height===10.5)assert.equal(state,'sun');
  }
  assert.equal(stateAt(profile(s,p,10.5,0),pos),'back');
});
test('Cota del terreno y volúmenes elevados',()=>{
  const b={base:610,min:4,roof:625};
  assert.deepEqual(shadowSection(b,609),{bottom:5,top:16});
  assert.deepEqual(shadowSection(b,620),{bottom:0,top:5});
  assert.equal(shadowSection(b,625),null);
});

test('Bares por nombre en España, filtro voluntario y búsqueda local sin red',async t=>{
  const {search,nearby}=await import('../src/search.js');
  const {gzipSync}=await import('node:zlib');
  const signal=new AbortController().signal;
  const remote=(city,countrycode,coordinates)=>({properties:{name:'Café Ámbar',city,countrycode,osm_value:'cafe'},geometry:{coordinates}});
  let offline=false;
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.startsWith('./datos/')){
      const data=url.includes('santiago')?{lugares:[['Café do Río','',4288060,-854490,'café','']]}:[['Café Ámbar','',4041658,-370379,'café','Censada']];
      return new Response(gzipSync(JSON.stringify(data)));
    }
    if(offline)throw Error('offline');
    const u=new URL(url);
    assert.equal(u.hostname,'photon.komoot.io');
    assert.ok(u.searchParams.getAll('osm_tag').includes('amenity:bar'));
    return Response.json({features:[remote('Madrid','ES',p),remote('Sevilla','ES',[-5.99,37.39]),remote('Faro','PT',[-7.93,37.01])]});
  });
  const find=(q,city='')=>search(q,'bar',p,city,signal);
  const hits=await find('ambar');
  assert.equal(hits.length,2);
  assert.equal(hits[0].terrace,'Censada');
  assert.match(hits[1].detail,/Sevilla/);
  assert.equal((await find('ambar','Sevilla')).length,1);
  assert.equal((await nearby(p,500,signal)).length,1);
  offline=true;
  const local=await find('bar rio, Santiago de Compostela');
  assert.equal(local[0].name,'Café do Río');
  assert.ok(local.partial);
  assert.deepEqual(await search('ambar','bar',p,'',AbortSignal.abort()),[]);
});
