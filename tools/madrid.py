"""Índices municipales para GitHub Pages. Uso desde la raíz: python tools/madrid.py [carpeta_con_csv]."""
from pathlib import Path
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import csv, json, gzip, re, sys, urllib.request, collections
from pyproj import Transformer

base=Path(sys.argv[1] if len(sys.argv)>1 else '.descargas')
base.mkdir(exist_ok=True)
root=Path('datos')
root.mkdir(exist_ok=True)
sources={
 'streets':'213605-0-callejero-oficial-madrid/resource/213605-4-callejero-oficial-madrid-csv',
 'bars':'200085-0-censo-locales/resource/200085-5-censo-locales',
 'terraces':'200085-0-censo-locales/resource/200085-6-censo-locales',
 'arbol':'300761-0-arbolado-especies/resource/300761-8-arbolado-especies'
}
info={}
def rows(name):
    key=sources[name]
    slug=key.split('/')[-1] if name!='arbol' else '300761-6-arbolado-especies'
    url='https://datos.madrid.es/dataset/'+key+'/download/'+slug+'.csv'
    path=base/(name+'.csv')
    hdr=base/(name+'.h')
    if len(sys.argv)==1 or not path.exists():
        with urllib.request.urlopen(url,timeout=150) as resp:
            hdr.write_text(str(resp.headers))
            path.write_bytes(resp.read())
    m=re.search(r'(?im)^last-modified:\s*(.*)',hdr.read_text()) if hdr.exists() else None
    date=parsedate_to_datetime(m[1]).date().isoformat() if m else None
    info[name]={'url':url,'actualizado':date}
    with path.open(encoding='cp1252' if name=='streets' else 'utf-8-sig',newline='') as f:
        yield from csv.DictReader(f,delimiter=';')
def pack(name,obj):
    data=json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode()
    (root/(name+'.bin')).write_bytes(gzip.compress(data,compresslevel=9,mtime=0))
def coords(x,y):
    if not x or not y:return
    lon,lat=transform(float(x.replace(',','.')),float(y.replace(',','.')))
    if 40.3<lat<40.67 and -3.91<lon<-3.49:
        return round(lat*100000), round(lon*100000)
transform=Transformer.from_crs(25830,4326,always_xy=True).transform
names={}
portals=collections.defaultdict(list)
for r in rows('streets'):
    if r['TIPO_NDP'].strip() not in ('PORTAL','FRENTE FACHADA','PARCELA','ACCESORIO'):continue
    pt=coords(r['UTMX_ETRS'],r['UTMY_ETRS'])
    if not pt:continue
    i=r['COD_VIA']
    label=' '.join(s.strip() for s in (r['VIA_CLASE'],r['VIA_PAR'],r['VIA_NOMBRE_ACENTOS'] or r['VIA_NOMBRE']) if s.strip()).title()
    names.setdefault(i,[label,*pt])
    portals[i].append([r['NUMERO'].strip().lstrip('0')+r['CALIFICADOR'].strip(),*pt,r['TIPO_NDP'].strip()[0:3]])
assert len(names)>6000
pack('vias',names)
for n in range(13):
    pack('numeros'+str(n),{k:v for k,v in portals.items() if int(k)%13==n})
terraces={r['id_local']:r for r in rows('terraces') if r['id_situacion_terraza']=='1' and r['id_situacion_local']=='1'}
def bar(r,kind):
    i=r['id_local']
    if r['id_tipo_acceso_local']!='1' or r['id_situacion_local']!='1':return
    pt=coords(r['coordenada_x_local'],r['coordenada_y_local'])
    if not pt:return
    t=terraces.get(i,{})
    label=r['rotulo'].strip()
    if not label or label in ['SIN ROTULO','SIN RÓTULO']:return
    addr=' '.join(s.strip() for s in [r['clase_vial_edificio'],r['desc_vial_edificio'],r['num_edificio'].lstrip('0')+r['cal_edificio'].strip()]).strip().title()
    terrace=' · '.join(v for v in [t.get('desc_periodo_terraza','').strip(),t.get('desc_ubicacion_terraza','').strip()] if v)
    places[i]=[label.title(),addr,*pt,kind,terrace or ('Censada' if t else '')]
places={}
for r in rows('bars'):
    if r['id_division']!='56':continue
    kind=r['desc_epigrafe'].strip()
    if kind.startswith(('BAR','CAFE','RESTAURAN','CHOCOLAT','TABERNA','AUTOSERVICIO','CIBER-CAFE')):
        bar(r, 'Restaurante' if 'RESTAURA' in kind else 'Bar' if kind.startswith(('BAR','TABERNA')) else 'Cafetería')
for i,r in terraces.items():
    if i not in places:bar(r,'Hostelería')
assert len(places)>12000
pack('bares',list(places.values()))
trees=collections.defaultdict(list)
for r in rows('arbol'):
    try:
        h=float(r['ALTURA_TOTAL'].replace(',','.'))
        if not (2<=h<=60):continue
        pos=coords(r['X'],r['Y'])
        if pos:
            a,b=pos
            trees[str(a//6500)+'_'+str(b//7500)].append((a,b,round(h*2)))
    except (ValueError,TypeError):continue
for key,v in trees.items():
    # Una unidad equivale a 0,00001° en planta y a 0,5 m en altura.
    pack('arboles'+key,sorted(v))
info['zonas']=sorted(trees)
info['conteo']={'vias':len(names),'numeros':sum(map(len,portals.values())),'locales':len(places),'terrazas':sum(1 for r in places.values() if r[-1]),'arboles':sum(map(len,trees.values()))}
info['origen']='Ayuntamiento de Madrid. Extractos transformados. https://datos.madrid.es/pages/condiciones-generales-ayuntamiento-de-madrid'
(root/'fuentes.json').write_text(json.dumps(info,indent=2,ensure_ascii=False)+'\n')
print(info['conteo'])

