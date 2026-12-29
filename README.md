# Sol y Sombra · Vivienda y Bares

[Abre la aplicación](https://uishhhhh.github.io/SOL-SOMBRA/terraza-sol-sombra.html) en un navegador moderno o con la APK existente. La TWA carga esa misma URL. El mapa se inicia en Madrid y el selector recuerda la última modalidad. El botón del municipio permite pasar a Santiago de Compostela u otra localidad.

## Cómo usarla

- **Vivienda.** Busca un portal y toca el borde de la fachada. Comprueba en el mapa el tramo naranja. Pulsa en la planta para ajustar altura y orientación, ver las franjas de sol exterior de la ventana y compararlas con las de la acera. Guarda distintas ventanas con el nombre del piso y de cada habitación. La estrella permite comparar hasta cuatro favoritos.
- **Bares.** Busca por nombre en toda España o elige un municipio. El texto y el municipio se consultan en [Photon](https://photon.komoot.io/) con datos de OpenStreetMap y se combinan con los índices de Madrid y Santiago. La cobertura depende de los locales registrados. Cerca busca alrededor del mapa. El censo puede situar la entrada a varios metros de las mesas. Arrastra el marcador hasta la mesa, comprueba los tramos, la siguiente transición y, con el panel ampliado, la previsión. Compartir crea un enlace a la posición, fecha y hora. Quien reciba ese enlace conocerá las coordenadas.
- **Tiempo.** Arrastra la barra o toca la hora o la fecha. Fechas clave ofrece los dos equinoccios y los dos solsticios del año elegido. Comparar muestra las cuatro estaciones, dos fechas libres o los doce meses. La animación avanza en saltos de diez minutos. Ahora recupera la hora real.
- **Buscar en zona.** Elige como centro el marcador o el centro del mapa. Indica radio, fecha, franja y sol o sombra. En Vivienda puedes exigir un mínimo acumulado o una franja continua, filtrar orientación y ordenar por sol anual. En Bares puedes fijar llegada, duración y terraza documentada. Abre una fila o un tramo del mapa para estudiar el punto. La lista informa de cuántos candidatos se han examinado.

## Qué mide

La hora es la de España peninsular o Canarias. Fuera de España la cobertura es experimental y se usa el huso del teléfono. Se trabaja con días civiles de 23, 24 o 25 horas. El cálculo solar sigue a Meeus. El azimut se mide desde el norte en sentido horario. La brújula representa la dirección solar sobre el mapa con norte arriba.

La altura inicial corresponde a 3 m por planta más 1,5 m para el centro de la ventana. Es editable. Se elige una pared exterior cercana y un punto ligeramente adelantado. Si la altura supera la del bloque se pide revisar la ubicación o la planta. Las orientaciones manuales sirven para ensayar hipótesis. Una pared existente puede seguir tapando el sol al girar la orientación.

El perfil angular incluye alturas de obstáculos, huecos, partes elevadas y, cuando se dispone de ellos, desniveles. La luz debe llegar por delante de la ventana. El mapa colorea una proyección simplificada en planta de las sombras de edificios. La evaluación numérica de la ventana y la acera se hace por separado. Toca la fiabilidad para ver procedencia, cobertura y causas de incertidumbre.

| Cálculo | Resolución y alcance |
|---|---|
| Punto | Horizonte de 0,25° y tramos diarios de 5 minutos. |
| Año | Todos los días, muestras cada 10 minutos y media diaria mensual. |
| Zona | Radio de 75 a 500 m. Hasta 140 tramos de fachada distribuidos por la zona o 75 locales. Horizonte de 0,5° con comprobación cada minuto. |
| Sombra | La noche y los huecos sin información se excluyen. La opción continua exige que se cumpla la condición en todas las muestras. |
| Vegetación | Escenario opcional en Madrid. Altura de inventario y copa aproximada. No conoce la poda ni la densidad de hojas del día. |

Un solsticio es una fecha representativa. Un resultado favorable ese día no implica que se cumpla todo el invierno. Las fachadas resaltadas no constituyen una oferta inmobiliaria. Una terraza documentada puede estar cerrada o tener toldos. La nubosidad se muestra por separado y el cálculo exterior no predice la luz dentro de la vivienda. El bajo sol, las cubiertas, los balcones, la orientación equivocada y los obstáculos lejanos o ausentes son fuentes de error. Las categorías de confianza son cualitativas.

## Arquitectura y datos

La versión anterior concentraba las búsquedas, el reloj, las sombras y la interfaz en una página, con otra copia antigua en la raíz. Ahora `index.html` redirige al punto de entrada de la TWA. Se mantienen los identificadores de tema y consentimiento de la instalación previa.

| Archivo | Responsabilidad |
|---|---|
| `terraza-sol-sombra.html`, `src/style.css`, `src/app.js` | Pantalla adaptable, Eclipse y Solar, reloj compartido, preferencias y acciones. |
| `src/solar.js`, `src/geometry.js`, `src/engine.js` | Tiempo, posición del sol, paredes, obstáculos, horizonte, intervalos y confianza. |
| `src/compute.js`, `src/worker.js` | Cálculos de punto, año y zona cancelables en segundo plano. |
| `src/map.js`, `vendor/` | Leaflet local, teselas, ortofoto, marcador y lienzo de sombras. |
| `src/providers.js`, `src/search.js` | Fuentes alternativas, consultas con caducidad, datos comprimidos bajo demanda y búsqueda por modalidad. |
| `src/storage.js`, `sw.js` | Favoritos en IndexedDB, preferencias locales, medición opcional y caché de aplicación versionada. |

Se eligió un índice municipal para Madrid para evitar enviar cada pulsación a un geocodificador. Los [datos abiertos municipales](datos/fuentes.json) contienen 8.565 vías, 198.772 registros de numeración, 15.475 establecimientos, 6.144 de ellos con terraza identificada, y 784.790 árboles con altura utilizable. Son registros filtrados y transformados de las ediciones indicadas en el índice. La aplicación no garantiza que sigan vigentes.

Los modelos de [Madrid](datos/sol/indice.json) y [Santiago](datos/sol-santiago/indice.json) contienen 484.888 y 49.633 prismas de sombra derivados de plantas sobre rasante de la Dirección General del Catastro del Ministerio de Hacienda, titular de los datos originales de 21/08/2026. Se fusionan medianeras de nivel común, se simplifican contornos y se estiman alturas a 3 m por planta. No tienen validez catastral. En Santiago se ofrece además un [extracto de lugares](datos/bares-santiago.bin) de 27/12/2026, © colaboradores de OpenStreetMap, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Son 736 lugares, 77 con terraza indicada, dentro de 5,5 km del centro de referencia.

La aplicación descarga paquetes por zona según son necesarios. Los modelos no se incluyen en la instalación inicial. Durante la sesión se reutilizan hasta cinco zonas durante quince minutos. Cambiar solo la hora aprovecha el perfil calculado. El cálculo por punto puede mostrar una estimación inicial mientras se espera al relieve. Una consulta sin cobertura muestra la limitación o el radio efectivo analizado.

## Servicios y coste

No hay servidor de aplicación, dependencia de un asistente, clave compartida, suscripción contratada ni modificaciones en la firma de Android. Las condiciones y cuotas pueden cambiar.

| Servicio | Uso y límites |
|---|---|
| [GitHub Pages](https://docs.github.com/pages/getting-started-with-github-pages/github-pages-limits) | Alojamiento estático del repositorio. Revisa tráfico y tamaño si crece el uso. |
| [Geoportal de Madrid](https://geoportal.madrid.es/IDEAM_WBGEOPORTAL/dataset.iam?id=ALTURAS_EDIFICIOS) | Se priorizan las alturas municipales si el servicio responde a tiempo. El navegador puede encontrar bloqueos de acceso o CORS. |
| [Catastro INSPIRE](https://www.catastro.hacienda.gob.es/webinspire/index.html) y [OpenStreetMap](https://www.openstreetmap.org/copyright) | Consulta de partes de edificios por WFS y geometría OSM vía Overpass si falta el modelo local. Se selecciona un conjunto para evitar sumar edificios duplicados. Se estiman 9 m si OSM omite altura y plantas. El servicio público puede saturarse. |
| [IGN y CNIG](https://www.ign.es/) | Relieve MDT05 derivado del PNOA-LiDAR por WCS. Ortofoto PNOA opcional por WMTS. No se descargan ni procesan nubes LiDAR crudas en el teléfono. |
| [CartoCiudad](https://www.cartociudad.es/) y [Geoapify](https://www.geoapify.com/pricing/) | Direcciones españolas mediante CartoCiudad. Geoapify es opcional, con clave pública restringida al origen en Ajustes. Su nivel gratuito anuncia 3.000 créditos al día y hasta 5 solicitudes por segundo. Nunca introduzcas una credencial privada. No hay autocompletado con Nominatim público. |
| [Teselas de OSM](https://operations.osmfoundation.org/policies/tiles/) | Mapa interactivo con atribución. No se precargan zonas ni se copian teselas masivamente. |
| [Open-Meteo](https://open-meteo.com/en/terms) | Previsión por horas independiente. Uso gratuito no comercial por debajo de 10.000 llamadas diarias, 5.000 por hora y 600 por minuto. Revisar la licencia antes de monetizar. |
| Google Analytics 4 | Mismo ID de medición que en la versión anterior. Solo se solicita la etiqueta tras aceptar. Se puede revocar en Ajustes. |

La aplicación conserva historial, favoritos y preferencias en el dispositivo. Exporta una copia desde Ajustes antes de borrar los datos del navegador. La importación añade favoritos a los existentes. No hay sincronización entre móviles. Cada servicio en línea puede recibir la zona de consulta o el texto necesario. Los enlaces compartidos usan un fragmento que se elimina antes de inicializar Analytics. La aplicación no añade direcciones, nombres ni coordenadas a los eventos de medición.

## Pruebas y actualización

Ejecuta desde la raíz con Node 22.7 o posterior y Python 3. La aplicación sirve módulos ES. Usa un servidor HTTP local para probarla.

```sh
node --test tests/*.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

En otra terminal, para probar la interfaz con Chromium y Playwright en un entorno de desarrollo, ejecuta estos comandos.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/navegador.py
```

La prueba de navegador intercepta Analytics y bloquea los servicios ajenos al sitio. Comprueba el funcionamiento con los datos propios incluso cuando no hay proveedor remoto. También admite la URL de la web como argumento. Para validar la precisión física conviene contrastar la hora de entrada y salida con observaciones reales de ventanas orientadas a distintos rumbos en Madrid, anotando altura, fecha, obstáculos y nubosidad. Los ensayos automáticos no certifican la precisión sobre el terreno.

Para regenerar los datos se necesitan Python, NumPy, Shapely 2 y pyproj. El script municipal indica la procedencia de los CSV. Para cada modelo descarga el ZIP BU correspondiente al enlace original de su índice y usa la fecha de edición real. La consulta de lugares de Santiago figura al principio de su script.

```sh
python3 tools/madrid.py
python3 tools/obstaculos.py /ruta/madrid.zip 2026-08-21
python3 tools/obstaculos.py /ruta/santiago.zip 2026-08-21 santiago
python3 tools/bares_santiago.py /ruta/lugares.json
```

Revisa los conteos, la fecha y las licencias. Publica únicamente los datos derivados de esta aplicación. Cambia la versión de `sw.js` en cada despliegue y el identificador de los paquetes en `src/providers.js` cuando actualices los datos. Mantén juntos los módulos y el índice correspondiente a cada edición.

La publicación web se realiza desde `main` en GitHub Pages. Se puede regresar a la versión anterior mediante un commit de reversión. La rama `respaldo/eclipse-fe56fc9` conserva la referencia previa. En Android se mantiene la URL de inicio, el paquete, la firma y la relación de confianza con el dominio. No se necesita un nuevo APK para esta actualización web. Comprueba en un dispositivo real la orientación, el GPS, el diálogo de compartir y la apertura desde la TWA antes de una distribución en Play.

