<p align="center">
  <img src="./estrato-banner-v2.png" alt="Estrato · Cuaderno geológico de campo" width="820">
</p>

# Estrato Geología

**Cuaderno geológico de campo, instalable y disponible sin conexión.** Registra estaciones, mediciones estructurales, fotografías y muestras desde el teléfono. Organiza campañas, revisa tus puntos en un mapa y exporta los datos para seguir trabajando en Excel o QGIS.

**[Abrir Estrato Geología](https://henryconteron.github.io/estrato-pwa/)** · **[Ver código](https://github.com/henryconteron/estrato-pwa)**

Creado por **[Henry Conteron](https://github.com/henryconteron)**, geólogo y autor del proyecto.

## Qué ofrece

- **Registro de campo:** ubicación WGS84, litología, notas, fecha, precisión del GPS y hasta cinco fotografías por estación.
- **Estructuras:** una orientación principal y mediciones adicionales planares o lineales, con método, calidad, notas y fotos vinculadas a cada lectura.
- **Muestras y campañas:** códigos de bolsa, estados, fotografías, filtros y búsqueda.
- **Mapa offline:** puntos guardados, capas GeoJSON y una imagen georreferenciada como fondo local. No descarga mapas remotos.
- **Revisión:** avisos para datos que conviene comprobar, control de la regla de la mano derecha (rumbo y dirección de buzamiento) y rosa de rumbos con recuento, rumbo medio axial y prueba de Rayleigh.
- **Red estereográfica:** red de Schmidt (igual área, hemisferio inferior) con círculos máximos, polos, lineaciones, polo medio de Fisher con cono α95, autovalores de Woodcock y eje π de pliegue cuando los polos forman una guirnalda. Se exporta en PNG y CSV y aparece en el informe.
- **Coordenadas UTM:** conversión WGS84 ↔ UTM (zona, hemisferio, EPSG 326xx/327xx) en el formulario, en la ficha y en CSV, GeoJSON y el paquete QGIS.
- **Mapa:** símbolos opcionales de rumbo y buzamiento orientados sobre cada estación.
- **Salidas de trabajo:** CSV, GeoJSON, ZIP con fotografías, informe HTML imprimible y respaldo JSON completo.
- **Uso sin conexión:** la interfaz se guarda en el dispositivo; los registros y fotografías permanecen en IndexedDB del navegador.

## Instalar y comenzar

1. Abre **[Estrato](https://henryconteron.github.io/estrato-pwa/)** desde Chrome en Android o Safari en iPhone y espera el mensaje **«Lista para usar offline»**.
2. Usa **Instalar app** en el menú de Chrome, o **Compartir → Añadir a pantalla de inicio** en Safari.
3. Crea una estación en **Nueva**. Si prefieres explorar primero, carga la demostración con datos ficticios desde la app.
4. Al terminar la jornada, descarga un **respaldo JSON** y consérvalo fuera del teléfono.

El GPS y la brújula dependen de los permisos y sensores del dispositivo. Revisa las lecturas con instrumentos de campo. Cada navegador conserva su colección. El respaldo JSON permite trasladarla y la campaña privada de Drive permite consultar salidas compartidas.

## Archivos y privacidad

El cuaderno local funciona sin cuenta. Al conectar Google Drive, el envío explícito de una selección guarda su paquete en la carpeta de campaña autorizada. Los enlaces de invitación requieren permiso para esa carpeta. Borrar los datos del sitio o cambiar de navegador puede eliminar la colección local si no tienes un respaldo.

| Formato | Uso |
| --- | --- |
| CSV | Tabla por estación y tabla por medición para Excel o QGIS. El ZIP incluye ambas tablas y las fotos asociadas. |
| GeoJSON | Puntos WGS84 y atributos para SIG. |
| ZIP | CSV y fotografías con nombres vinculados a cada estación o muestra. |
| HTML | Informe de campaña imprimible y utilizable sin conexión. |
| JSON | Respaldo completo para restaurar estaciones, fotos, borradores y papelera. La descarga solo se genera si el JSON cabe en el límite de restauración de 250 MB. |

## Cuadernos de equipo

En **Cuadernos de equipo**, conecta Google Drive, crea una campaña o abre una invitación. La cuenta propietaria puede conceder acceso a un correo y generar su QR. Cada combinación de cuenta y carpeta tiene su propio cuaderno local. **Mi cuaderno geológico** conserva la colección anterior en el mismo navegador y dirección.

En la ficha puedes registrar equipo, observaciones, hipótesis alternativas, revisión posterior y una nota de voz de hasta 15 MiB. La comparación de rasgos sugiere observaciones complementarias para rocas sedimentarias, metamórficas e ígneas. La referencia cartográfica de Napo procede de [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) y está disponible sin señal.

En **Exportar**, selecciona la salida y pulsa **Poner selección en cola para Drive**. El cuaderno conserva el paquete sin conexión. Con la app abierta y la cuenta autorizada, verifica la recepción por tamaño y SHA-256. **Actualizar mapa de equipo** guarda las estaciones compartidas y sus adjuntos para consultarlos después. Al reservar o retirar una estación previamente enviada, su retiro queda en cola para el mapa. El retiro se refleja en otros equipos al actualizar. Los ZIP ya entregados se conservan en la carpeta privada y en las copias de sus destinatarios.

El respaldo JSON v6 incluye la colección local del cuaderno abierto, también las fichas reservadas y los audios. La restauración admite las versiones anteriores 1–5. Los paquetes para Drive excluyen estaciones reservadas. Puedes incluirlas expresamente en una exportación local. El respaldo de las fichas y la cola de envíos son independientes.

## Recepción en QGIS

Descarga [el complemento Estrato Geología](qgis/Estrato_Geologia_QGIS.zip) e instálalo desde ZIP en el administrador de complementos. **Importar paquete** convierte las estaciones en un GeoPackage y conserva los CSV de mediciones y muestras, las fotografías y los audios en una carpeta junto al proyecto. Guarda el proyecto para conservar los formularios. **Recibir de carpeta sincronizada** permite elegir la carpeta de la campaña en Drive para escritorio. Una copia idéntica reutiliza el GeoPackage.

## Estado del proyecto

**Versión 1.13.1.** La app funciona como PWA y aún está en desarrollo. Las pruebas automatizadas con datos sintéticos cubren el registro, varias mediciones, fotos vinculadas, edición, exportaciones, respaldo, restauración, uso sin conexión y ancho móvil. GPS, cámara y brújula requieren comprobación en teléfonos reales antes de una publicación en tiendas.

La [investigación comparativa y ruta de producto](./INVESTIGACION_COMPETITIVA_Y_RUTA.md) recoge oportunidades para convertir Estrato en una herramienta de campo más completa.

## Desarrollo local

No hay proceso de compilación. Desde la raíz del repositorio:

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8000/`. El modo offline y los sensores requieren HTTPS o localhost; abrir `index.html` como archivo no activa el service worker.

El recorrido automatizado está en [`tests/field-workflow.e2e.cjs`](./tests/field-workflow.e2e.cjs). [`tests/backup-size.e2e.cjs`](./tests/backup-size.e2e.cjs) restaura una campaña grande con fotos y comprueba el rechazo de una exportación por encima del límite. [`tests/campaign-recovery.e2e.cjs`](./tests/campaign-recovery.e2e.cjs) comprueba la edición de borradores restaurados, la papelera, las capas GeoJSON y la recuperación de una instalación offline interrumpida. Las pruebas requieren un servidor local en el puerto 8767, `playwright-core` y Chrome o un navegador Chromium indicado con `ESTRATO_BROWSER`. La app en sí no depende de Playwright.

Los cálculos estructurales y de coordenadas de [`estructural.js`](./estructural.js) tienen pruebas unitarias sin dependencias, contrastadas con valores de referencia de NumPy y PROJ:

```sh
node --test tests/estructural.test.cjs
```

[`tests/webkit/estrato-webkit.e2e.cjs`](./tests/webkit/estrato-webkit.e2e.cjs) ejecuta el recorrido en WebKit real (el motor de Safari) mediante WebKitWebDriver, sin Playwright: formulario, regla de la mano derecha, UTM, red de Schmidt, informe, paquete QGIS (convertido a GeoPackage con GDAL si `ogr2ogr` está instalado), 520 estaciones con fotos, respaldo y restauración en un origen limpio con comparación SHA-256 de fotos, archivos corruptos, migración v1, modo ArrayBuffer de WebKit, campaña compartida con Drive simulado, recarga sin servidor, pantallas de 320 a 1280 px y GPS sin respuesta o denegado. En Linux:

```sh
sudo apt install webkit2gtk-driver xvfb
xvfb-run -a WebKitWebDriver --port=4444 --host=127.0.0.1 &
node tests/webkit/estrato-webkit.e2e.cjs
```

También puedes ejecutar los mismos 15 escenarios con Playwright. Define `ESTRATO_ENGINE` como `webkit` o `chromium` y ejecuta `node tests/webkit/estrato-webkit.e2e.cjs`. El recorrido inicia sus propios servidores en los puertos 8767 a 8769. Mantén esos puertos libres. Las capturas y resultados quedan en `test-results/`, separados por motor.

Para repetir los casos de privacidad, GPS, UTM, orientación y recuperación de caché, sirve la app en el puerto 8767 y ejecuta `node tests/regresiones-1131.e2e.cjs` con el mismo motor. Todas las pruebas usan datos sintéticos en perfiles aislados.

## Actualizar la app

Con conexión, abre **Exportar → Buscar actualización → Aplicar actualización**. Guarda primero los cambios del formulario y espera **«Lista para usar offline»** antes de desconectarte. La versión de la caché es **v1.13.1**. Si aparece «Caché incompleta», vuelve a conectar el teléfono y abre de nuevo la app para que intente recuperar los archivos. La reparación conserva los registros de IndexedDB. Mantén un respaldo JSON externo.

## Publicación y archivos vigentes

GitHub Pages publica la rama `main` desde la raíz del repositorio, con HTTPS. Entre los archivos de la app están `index.html`, `interface.css`, `manifest.webmanifest`, `sw.js`, los iconos de 192/512 px, `estrato-banner-v2.png` y `estrato-logo-v2.png`. El sufijo `v2` de las imágenes identifica los recursos vigentes y sigue referenciado por la app.

Se conservan las pruebas y la documentación actuales; las copias de versiones anteriores, perfiles de navegador, capturas y resultados temporales quedan fuera de la entrega. El historial de Git permite consultar cambios anteriores sin duplicar archivos en la versión publicada.

El 15 de diciembre de 2026, la versión 1.13.1 superó 11 pruebas unitarias y 15 escenarios en cada motor de Playwright (Chromium y WebKit). Se restauraron 524 estaciones con 1044 mediciones y 55 fotos, y en otra prueba se restauró un respaldo de 147,19 MiB. El paquete de prueba se abrió en QGIS 3.44.16 y 4.4.0. Drive se simuló. La prueba con sensores en teléfonos físicos sigue pendiente. Consulta [CHANGELOG.md](./CHANGELOG.md).

Verificación del 23 de octubre de 2026: el recorrido automatizado pasó carga, validación, varias mediciones con evidencia fotográfica, edición, CSV, GeoJSON, ZIP, informe, respaldo/restauración, persistencia, recarga offline y ancho móvil. Estas pruebas usan datos sintéticos en perfiles aislados.

## Autor y créditos

La interfaz comparte con Estrato Aves las fuentes Gloock y DM Sans y su tipografía de símbolos, con las licencias en [recursos/tipografia](recursos/tipografia/). La lámina de arenisca es una ilustración generada para el cuaderno.

**Henry Conteron** — idea, dirección del producto y desarrollo de Estrato. [Perfil de GitHub](https://github.com/henryconteron).

Las imágenes de marca y el código de esta aplicación forman parte de este repositorio. Las capas, mapas e imágenes que importe cada usuario conservan la atribución de sus fuentes originales.
