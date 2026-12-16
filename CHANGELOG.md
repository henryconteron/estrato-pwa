# Cambios de Estrato Geología

## 1.13.1 · 15 de diciembre de 2026

- Las descargas CSV y PNG de la red de Schmidt y la rosa de rumbos excluyen por defecto las estaciones reservadas antes de calcular los gráficos y recuentos. La vista local y el respaldo JSON conservan las fichas.
- El formulario y el mapa ignoran respuestas de GPS caducadas o sustituidas. Editar las coordenadas cancela la solicitud del formulario.
- La conversión UTM rechaza latitudes fuera del intervalo de 80° S a 84° N sin modificar la ubicación. Cambiar las coordenadas limpia la altitud del GPS y respeta una altitud escrita manualmente.
- Si los tres autovalores coinciden, el resumen señala que el tensor carece de orientación preferente. Omite la media, el cono y la clasificación de Woodcock para ese conjunto.
- El aviso de disponibilidad sin conexión comprueba los archivos de la aplicación. Con conexión se intenta reparar una caché incompleta de la misma versión sin modificar las campañas.
- Nuevas pruebas de regresión y ejecución de los recorridos de campo con Playwright en Chromium y WebKit.

## 1.13.0 · 13 de diciembre de 2026

### Geología estructural
- Nuevo módulo `estructural.js`, sin dependencias, con fuentes citadas en su cabecera: conversión entre rumbo y dirección de buzamiento (regla de la mano derecha), polos, vectores, proyección de Schmidt (igual área, hemisferio inferior), estadística de Fisher (vector medio, κ, cono α95), tensor de orientación y autovalores de Woodcock (K, C), eje π de pliegue y estadística circular axial con prueba de Rayleigh.
- Control de la regla de la mano derecha en el formulario y en cada medición adicional: indica si la lectura es coherente, si se anotó con la mano izquierda o si la dirección de buzamiento no es perpendicular al rumbo. Ofrece el valor esperado con un botón, nunca corrige ni bloquea el guardado por sí solo. Las lecturas incoherentes aparecen en la revisión de calidad.
- Red de Schmidt en la pestaña Mapa: círculos máximos, polos, lineaciones, polo y plano medios, cono α95, guirnalda y eje π. Resumen con advertencias cuando hay pocas lecturas o tipos de estructura mezclados. Exportación en PNG y CSV, e inclusión en el informe.
- La rosa de rumbos muestra el rumbo medio axial, la longitud resultante media, la desviación circular y la probabilidad de Rayleigh.
- Símbolos opcionales de rumbo y buzamiento (y de lineación) orientados sobre las estaciones del mapa.

### Cartografía
- Conversión WGS84 ↔ UTM (Krüger, 6.º orden, con las excepciones de Noruega y Svalbard), comprobada contra PROJ 9.8.1 con error menor de 1 mm. El formulario muestra la posición UTM y acepta coordenadas UTM.
- CSV, GeoJSON y el paquete QGIS incluyen `utm_zona`, `utm_este`, `utm_norte` y `utm_epsg`. El CSV de mediciones añade la dirección de buzamiento usada en los cálculos, su origen, la tendencia e inmersión del polo y el control de la regla de la mano derecha. Las columnas nuevas van al final y no alteran la lectura de versiones anteriores.

### Fiabilidad de los datos
- Registro del último respaldo JSON descargado y aviso de cambios posteriores en la pestaña de exportación.
- Aviso de almacenamiento bajo (menos de 200 MiB o del 5 % de la cuota).
- El GPS ya no queda en «Buscando…» con el botón desactivado cuando el navegador nunca responde al permiso de ubicación: tras 35 s se informa y se puede volver a intentar o escribir las coordenadas. Una lectura tardía se sigue aceptando.
- Corregido en WebKit (Safari, iPhone): un toque sobre el botón de la sugerencia de orientación justo después de escribir podía perderse porque el texto del botón se reemplazaba entre la pulsación y la liberación. El aviso solo se actualiza cuando cambia.
- El texto de ayuda de importación reconoce los respaldos v1 a v6.
- Se mantiene la compatibilidad de fotos y audios con WebKit cuando IndexedDB rechaza Blob (modo ArrayBuffer), comprobada en WebKitGTK real.

### Rendimiento
- La lista de estaciones muestra 100 fichas y un botón para cargar más. Con 524 estaciones pasa de dibujar todas las fichas a unos 20–40 ms en WebKitGTK.
- Los mapas base no recalculan su SHA-256 en cada actualización de la vista.

### Interfaz
- Avisos de orientación con tonos de la paleta (ocre, musgo, terracota), botones compactos y controles de la red estereográfica adaptados a pantallas de 320 px.
- El estado del borrador reserva su altura en móvil para que el formulario no se desplace mientras se escribe.
- El informe ya no incluye restos de la barra de cuadernos y muestra la versión actual.

### Pruebas
- `tests/estructural.test.cjs`: 9 pruebas unitarias con `node --test` y valores de referencia de NumPy y PROJ.
- `tests/webkit/estrato-webkit.e2e.cjs`: 15 pruebas en WebKit real mediante WebKitWebDriver, con datos sintéticos.

## 1.12.1
- Conservación de fotos y adjuntos cuando WebKit rechaza Blob en IndexedDB.
