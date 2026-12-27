"""Índice independiente de lugares. © colaboradores de OpenStreetMap, ODbL 1.0.
Uso desde la raíz con un extracto Overpass JSON de la siguiente consulta.
[out:json][timeout:20];nwr["amenity"~"^(bar|pub|cafe|restaurant|biergarten)$"]["name"](around:5500,42.8806,-8.5449);out center;
"""
from pathlib import Path
import sys, gzip, json
d=json.loads(Path(sys.argv[1]).read_text())
assert not d.get('remark') and len(d['elements'])>100
places=[]
for e in d['elements']:
    t=e['tags']
    pt=e.get('center',e)
    address=' '.join(filter(None,[t.get('addr:street'),t.get('addr:housenumber')]))
    kind={'bar':'Bar','pub':'Pub','cafe':'Cafetería','restaurant':'Restaurante','biergarten':'Cervecería'}[t['amenity']]
    outdoor=t.get('outdoor_seating','') in ('yes','terrace','patio','balcony','rooftop','sidewalk','garden','street')
    places.append([t['name'],address,round(pt['lat']*1e5),round(pt['lon']*1e5),kind,'Declarada en OSM' if outdoor else ''])
data={'fuente':'© colaboradores de OpenStreetMap. https://www.openstreetmap.org/copyright','licencia':'ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/','fecha':d['osm3s']['timestamp_osm_base'],'lugares':places}
Path('datos/bares-santiago.bin').write_bytes(gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
print(len(places),'lugares,',sum(bool(a[-1]) for a in places),'con terraza indicada')
