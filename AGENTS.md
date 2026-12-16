# Guía para agentes de código

Proyecto de Henry Conteron: **Estrato Geología**, PWA offline para levantamiento geológico de campo. Publicada en GitHub Pages desde `main` (https://henryconteron.github.io/estrato-pwa/). Sin compilación: HTML, CSS y JavaScript servidos tal cual.

## Reglas del autor (obligatorias)

- No publicar en producción, no hacer push a `main` ni reescribir el historial sin autorización de Henry. Trabajar en ramas y dejar los cambios para revisión.
- No agregar firmas, créditos, marcas ni líneas de coautoría de asistentes de IA en código, commits o documentos. Conservar la autoría y los créditos de Henry Conteron.
- No usar datos personales, campañas reales ni cuentas privadas en pruebas: solo datos sintéticos. No afirmar que una prueba pasó si no se ejecutó; distinguir pruebas reales, emuladas y pendientes.
- No eliminar ni reiniciar las bases de datos IndexedDB existentes; mantener la compatibilidad con respaldos v1 a v6.
- Mantener la app gratuita, offline, compatible con GitHub Pages, sin servidores obligatorios ni servicios de pago, sin cambiar la URL y con el español como idioma principal.
- No exponer credenciales ni tokens. `campanas-config.json` solo contiene identificadores públicos de OAuth de Google.

## Arquitectura en breve

- `index.html`: interfaz y la mayor parte de la lógica (script en línea, funciones globales).
- `geologia.js`: cuadernos de equipo, cola de envíos a Drive y **compatibilidad de WebKit**: cuando IndexedDB rechaza Blob (Safari/iPhone), fotos y audios se guardan como ArrayBuffer (`checkBinaryStorage`, `useBinaryBuffers`, `prepareStoredMedia`, `writeStoredMedia`, `readStoredMedia`). No romper esta ruta.
- `estructural.js`: cálculos estructurales y UTM sin dependencias (regla de la mano derecha, Schmidt, Fisher, Woodcock, Rayleigh, WGS84↔UTM), con fuentes en la cabecera.
- `campanas-drive.mjs` y `campanas-ui.mjs`: campañas privadas en Google Drive.
- `sw.js`: caché del shell. Subir `VERSION` y añadir cada archivo nuevo de la app a `SHELL` en cada versión.
- `qgis/`: complemento de QGIS que lee el paquete ZIP de la app.

## Pruebas

- Unitarias: `node --test tests/estructural.test.cjs`.
- WebKit real (Linux): `xvfb-run -a WebKitWebDriver --port=4444 --host=127.0.0.1 &` y luego `node tests/webkit/estrato-webkit.e2e.cjs`.
- Chromium (Playwright): `tests/*.e2e.cjs`, con servidor local en el puerto 8767 y `ESTRATO_BROWSER` apuntando a Chrome.

## Nota de traspaso (15 de diciembre de 2026)

La versión **1.13.1** está en la rama `desarrollo/estrato-geologia-1.13`, sin fusionar con `main`. El detalle está en `CHANGELOG.md`.

- Hecho: red de Schmidt (PNG, CSV e informe), control de la regla de la mano derecha (avisa, no bloquea), UTM en formulario y exportaciones, símbolos de rumbo y buzamiento en el mapa, estadística de la rosa, lista paginada, caché de mapas base, registro del último respaldo, aviso de almacenamiento bajo, límite de espera de 35 s del GPS y corrección de un toque perdido en WebKit.
- Se añadieron pruebas de regresión para privacidad, GPS, UTM, estadística y reparación de la caché. Ver los comandos en README.md.
- Se comprobó la importación del ZIP en QGIS 3.44.16 y 4.4.0. Quedan por probar los sensores de teléfonos físicos y la sesión real de Drive.
- Ideas para la próxima versión: respaldo binario v7 en ZIP leído por partes, declinación magnética offline, contornos de Kamb, columna estratigráfica y diagrama QAPF.
- Antes de fusionar o publicar, pedir la aprobación de Henry.
