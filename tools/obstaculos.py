"""Crea modelos de obstáculos para Madrid y Santiago. Ejecutar desde la raíz con un ZIP BU.
Origen de plantas y geometrías: Dirección General del Catastro, Ministerio de Hacienda.
Se disuelven medianeras, se generalizan los perfiles y se estiman prismas de sombra.
Sin IDs, direcciones, usos, propietarios, referencias ni ficheros catastrales originales.
"""
import collections, gzip, json, re, sys, zipfile, pathlib, tempfile
from concurrent.futures import ProcessPoolExecutor
import shapely as shp
from pyproj import Transformer
import numpy as np

santiago=len(sys.argv)>3 and sys.argv[3]=='santiago'
sourcefile='15/15079-SANTIAGO%20DE%20COMPOSTELA/A.ES.SDGC.BU.15079.zip' if santiago else '28/28900-MADRID/A.ES.SDGC.BU.28900.zip'
url='https://www.catastro.hacienda.gob.es/INSPIRE/Buildings/'+sourcefile
folder=pathlib.Path('datos/sol-santiago' if santiago else 'datos/sol')
crs=25829 if santiago else 25830
tr=Transformer.from_crs(crs,4326,always_xy=True).transform
def groups(zipname):
    # Se trocea por bloques en UTM. Se mantiene la topología de los patios.
    patch=re.compile(rb'<gml:PolygonPatch[^>]*>(.*?)</gml:PolygonPatch>',re.S)
    ring=re.compile(rb'<gml:posList[^>]*>(.*?)</gml:posList>',re.S)
    floor=re.compile(rb'<bu-ext2d:numberOfFloorsAboveGround>(\d+)<')
    with zipfile.ZipFile(zipname) as z:
        name=next(n for n in z.namelist() if n.lower().endswith('.buildingpart.gml'))
        assert ('15079' if santiago else '28900') in name
        with z.open(name) as gml:assert ('EPSG::'+str(crs)).encode() in gml.read(10000)
        sep=b'</bu-ext2d:BuildingPart>'
        tail=b''
        with z.open(name) as f:
            while chunk:=f.read(4*1024*1024):
                parts=(tail+chunk).split(sep)
                tail=parts.pop()
                for part in parts:
                    n=floor.search(part)
                    if not n or not (0<int(n[1])<160):continue
                    height=int(n[1])*3
                    for block in patch.findall(part):
                        rings=ring.findall(block)
                        if not rings:continue
                        x,y=map(float,rings[0].split(None,2)[:2])
                        yield (int(x//500),int(y//500)),height,rings
def varint(buf,v):
    while v>=128:
        buf.append((v&127)+128)
        v>>=7
    buf.append(v)
def build(cell):
    by_h=collections.defaultdict(list)
    for h,rings in cell:
        rings=[np.fromstring(line,sep=' ').reshape(-1,2) for line in rings]
        poly=shp.Polygon(rings[0],rings[1:])
        if not poly.is_valid:poly=poly.buffer(0)
        if poly.area>0.6:by_h[h].append(poly)
    out=bytearray()
    count=0
    edge=[180.,90.,-180.,-90.]
    for h,polys in sorted(by_h.items()):
        # Agrupa cuerpos del mismo nivel y elimina irregularidades submétricas.
        mass=shp.union_all(polys,grid_size=.1).simplify(.18,preserve_topology=True)
        for obj in shp.get_parts(mass):
            if obj.geom_type!='Polygon' or obj.area<1.:continue
            rings=[obj.exterior]+[r for r in obj.interiors if shp.Polygon(r).area>1.]
            varint(out,h);varint(out,len(rings))
            for r in rings:
                a,b=tr(*np.array(r.coords[:-1]).T)
                edge=[min(edge[0],min(a)),min(edge[1],min(b)),max(edge[2],max(a)),max(edge[3],max(b))]
                varint(out,len(a))
                x0=y0=0
                for x,y in np.rint(np.stack((a,b),axis=1)*1e6).astype(int).tolist():
                    for d in (x-x0,y-y0):varint(out,2*d if d>=0 else -2*d-1)
                    x0,y0=x,y
            count+=1
    return [round(x,6) for x in edge],count,out
def prepare(tmp):
    # Los grupos contiguos se empaquetan juntos para reducir las peticiones.
    batches=collections.defaultdict(list)
    for i,(cell,h,rings) in enumerate(groups(sys.argv[1])):
        batches[cell].append((h,rings))
        if i%100000==0:print('Leídos',i,flush=True)
    print('Procesando',len(batches),'zonas',flush=True)
    def morton(pair):
        x,y=pair
        return sum(((x>>i&1)*2+(y>>i&1))<<(2*i) for i in range(16))
    items=sorted(batches,key=morton)
    total=0
    idx=[]
    buf=bytearray()
    page=0
    def write():
        (tmp/f'{page}.bin').write_bytes(gzip.compress(buf,compresslevel=7,mtime=0))
        buf.clear()
    with ProcessPoolExecutor(max_workers=5) as pool:
        for i,(box,n,b) in enumerate(pool.map(build,(batches.pop(k) for k in items),chunksize=3)):
            if not n:continue
            if len(buf)+len(b)>550000 and buf:
                write();page+=1
            idx.append([*box,page,len(buf),len(b)])
            buf.extend(b)
            total+=n
            if i%250==0:print('Generadas',i,'zonas y',total,'volúmenes',flush=True)
    if buf:write()
    assert total>(5000 if santiago else 100000) and len(idx)>(20 if santiago else 500)
    source={'fuente':'Dirección General del Catastro. Ministerio de Hacienda. Modelo de obstáculos elaborado para simulación solar, sin validez catastral.',
            'original':url,'fecha':sys.argv[2],'modelo':'Prismas de sombra por niveles. Alturas estimadas a 3 m por planta. Perfiles generalizados.',
            'prismas':total,'celdas':idx}
    (tmp/'indice.json').write_text(json.dumps(source,separators=(',',':'),ensure_ascii=False)+'\n')
    print('Modelo',total,'prismas en',page+1,'paquetes')
if __name__=='__main__':
    if len(sys.argv) not in (3,4):sys.exit('Indica ZIP BU, fecha AAAA-MM-DD y municipio opcional (santiago).')
    with tempfile.TemporaryDirectory(dir='datos') as d:
        tmp=pathlib.Path(d)
        prepare(tmp)
        folder.mkdir(exist_ok=True)
        for file in tmp.iterdir():file.replace(folder/file.name)

