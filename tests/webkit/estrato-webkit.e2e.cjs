// Pruebas de extremo a extremo en WebKit real (WebKitGTK + WebKitWebDriver).
// Uso (Linux):
//   xvfb-run -a WebKitWebDriver --port=4444 --host=127.0.0.1 &
//   node tests/webkit/estrato-webkit.e2e.cjs
// Solo usa datos sintéticos generados en la prueba. Drive se emula con un fetch simulado.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const engine = process.env.ESTRATO_ENGINE;
const {Session} = engine ? require('./playwright-session.cjs') : require('./webdriver-lite.cjs');
const platform = engine || 'WebKitGTK';

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'test-results', engine || 'webkitgtk');
fs.mkdirSync(OUT, {recursive: true});
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.zip': 'application/zip'};

function serve(port) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x'); let file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache'});
    fs.createReadStream(file).pipe(res);
  });
  const sockets = new Set(); server.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({server, stop: () => new Promise(r => { for (const s of sockets) s.destroy(); server.close(r); })})));
}

const results = [];
const ONLY = process.env.ESTRATO_ONLY ? new RegExp(process.env.ESTRATO_ONLY, 'i') : null;
async function step(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  const start = Date.now();
  try { const detail = await fn(); results.push({name, ok: true, ms: Date.now() - start, detail}); console.log('PASS', name, detail ? '· ' + detail : '', '(' + (Date.now() - start) + ' ms)'); }
  catch (e) { results.push({name, ok: false, ms: Date.now() - start, detail: String(e.message || e)}); console.log('FAIL', name, '·', e.message || e); }
}
async function boot(s, url) {
  await s.go(url);
  await s.waitFor(() => typeof db !== 'undefined' && db && !document.querySelector('#save').disabled, 60000);
  await s.run(() => { window.__downloads = []; download = (blob, name) => window.__downloads.push({blob, name}); window.confirm = () => true; });
}
async function shot(s, name) { fs.writeFileSync(path.join(OUT, name + '.png'), await s.screenshot()); }

async function main() {
  const A = await serve(8767);
  const s = await Session.create();
  const version = s.capabilities.browserVersion;
  console.log(platform, version);
  try {
    await step('Arranque, versión y caché offline', async () => {
      await boot(s, 'http://127.0.0.1:8767/');
      await s.waitFor(() => document.getElementById('offline-ready').textContent === 'Lista para usar offline', 60000);
      const info = await s.run(() => ({footer: document.querySelector('footer').textContent, binary: useBinaryBuffers, records: stations.length, ua: navigator.userAgent}));
      assert.match(info.footer, /v1\.13\.1 · Creado por Henry Conteron/);
      assert.equal(info.records, 0);
      return 'Blob en IndexedDB ' + (info.binary ? 'rechazado: modo ArrayBuffer' : 'aceptado') + ' · ' + info.ua.replace(/.*(AppleWebKit\/[\d.]+).*/, '$1');
    });

    await step('Formulario: regla de la mano derecha, UTM y guardado', async () => {
      await s.click('#tab-new');
      await s.type('#litologia', 'Arenisca sintética');
      await s.type('#lat', '-1.4'); await s.type('#lon', '-78.5');
      await s.type('#rumbo', '30'); await s.type('#buzamiento', '40');
      const hint = await s.waitFor(() => !document.getElementById('plane-check').hidden && /120°/.test(document.getElementById('plane-check-text').textContent) && document.getElementById('plane-check-text').textContent, 10000);
      await s.waitFor(() => !busy && !document.getElementById('plane-check-apply').hidden);
      await s.run(() => document.getElementById('plane-check-apply').scrollIntoView({block: 'center'}));
      await s.click('#plane-check-apply');
      const after = await s.run(() => ({value: document.getElementById('dir_buzamiento').value, active: document.activeElement?.id, tab: document.querySelector('[aria-selected="true"]')?.id}));
      if (after.value !== '120') console.log('  diagnóstico clic:', JSON.stringify(after));
      await s.waitFor(() => document.getElementById('dir_buzamiento').value === '120', 5000);
      await s.waitFor(() => document.getElementById('plane-check').dataset.tone === 'ok');
      await s.type('#dir_buzamiento', '75');
      await s.waitFor(() => document.getElementById('plane-check').dataset.tone === 'error');
      await s.type('#dir_buzamiento', '120');
      const utm = await s.waitFor(() => document.getElementById('utm-display').textContent);
      assert.match(utm, /17S 778[.\s ]?194 E · 9[.\s ]?845[.\s ]?109 N · EPSG:32717/);
      await s.type('#observaciones', 'Estratificación cruzada; sintético para prueba.');
      await s.click('#save');
      await s.waitFor(() => !busy && stations.length === 1);
      const saved = await s.run(() => stations[0].measurements[0]);
      assert.deepEqual([saved.strike, saved.dip, saved.dipDirection], [30, 40, 120]);
      return utm;
    });

    await step('Entrada UTM convierte a latitud y longitud', async () => {
      await s.click('#tab-new');
      await s.run(() => { document.querySelector('.utm-entry').open = true; document.getElementById('utm-zone').scrollIntoView(); });
      await s.type('#utm-zone', '17'); await s.run(() => { document.getElementById('utm-hemisphere').value = 'S'; });
      await s.type('#utm-easting', '778193.6981'); await s.type('#utm-northing', '9845109.2697');
      await s.click('#utm-convert');
      const c = await s.run(() => [Number(document.getElementById('lat').value), Number(document.getElementById('lon').value), document.getElementById('precision_m').value]);
      assert.ok(Math.abs(c[0] + 1.4) < 1e-7 && Math.abs(c[1] + 78.5) < 1e-7, c.join(','));
      assert.equal(c[2], '');
      await s.run(() => clearForm());
      return c.slice(0, 2).join(', ');
    });

    await step('Demostración con fotos, muestras y red de Schmidt', async () => {
      await s.run(() => loadDemo());
      await s.waitFor(() => !busy && stations.length >= 3);
      await s.click('#tab-map');
      const summary = await s.run(() => { document.getElementById('stereonet-tools').open = true; renderStereonet(); return [...document.querySelectorAll('#stereo-summary dt')].map(dt => dt.textContent + ': ' + dt.nextSibling.textContent); });
      assert.ok(summary.length >= 1, 'sin resumen');
      const pixels = await s.run(() => { const c = document.getElementById('stereo-canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 120) ink++; return ink; });
      assert.ok(pixels > 1000, 'estereograma vacío');
      await s.run(() => { document.getElementById('map-symbols').checked = true; document.getElementById('map-symbols').dispatchEvent(new Event('change')); });
      await shot(s, 'mapa-simbolos');
      await s.run(() => document.getElementById('stereo-canvas').scrollIntoView());
      await shot(s, 'red-schmidt');
      return summary.slice(0, 3).join(' | ');
    });

    await step('Informe de campaña con red de Schmidt y versión', async () => {
      const html = await s.run(async () => buildReport(await snapshot(), ''));
      assert.match(html, /Red de Schmidt/); assert.match(html, /v1\.13\.1/); assert.doesNotMatch(html, /campaigns-jump/);
      fs.writeFileSync(path.join(OUT, 'informe-demo.html'), html);
      return Math.round(html.length / 1024) + ' KiB';
    });

    await step('Paquete QGIS (ZIP) con UTM y polos; conversión a GeoPackage con GDAL si está instalado', async () => {
      const out = await s.run(async () => {
        window.__downloads = []; await exportData('zip'); await exportData('measurements');
        const zip = window.__downloads.find(d => d.name.endsWith('.zip')), csv = window.__downloads.find(d => d.name.startsWith('mediciones'));
        const files = await packageFiles(zip.blob), fc = JSON.parse(await files.get('estaciones.geojson').text());
        const toB64 = async b => { const u = new Uint8Array(await b.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); };
        return {zip: await toB64(zip.blob), names: [...files.keys()], props: Object.keys(fc.features[0].properties), first: fc.features[0].properties, header: (await csv.blob.text()).split('\r\n')[0]};
      });
      for (const key of ['utm_zona', 'utm_este', 'utm_norte', 'utm_epsg']) assert.ok(out.props.includes(key), 'falta ' + key);
      for (const key of ['polo_tendencia', 'polo_inmersion', 'control_regla_mano_derecha']) assert.ok(out.header.includes(key), 'falta ' + key);
      const zipPath = path.join(OUT, 'paquete-qgis.zip'); fs.writeFileSync(zipPath, Buffer.from(out.zip, 'base64'));
      const {execFileSync} = require('node:child_process');
      let gdal = 'GDAL no instalado: conversión pendiente';
      try {
        const gpkg = path.join(OUT, 'estaciones.gpkg'); fs.rmSync(gpkg, {force: true});
        execFileSync('ogr2ogr', ['-f', 'GPKG', gpkg, '/vsizip/' + zipPath + '/estaciones.geojson', '-nln', 'estaciones']);
        const info = execFileSync('ogrinfo', ['-so', '-al', gpkg]).toString();
        assert.match(info, /Feature Count: \d+/); assert.match(info, /utm_epsg/);
        gdal = execFileSync('ogr2ogr', ['--version']).toString().trim().split(',')[0] + ': GeoPackage con ' + info.match(/Feature Count: (\d+)/)[1] + ' estaciones';
      } catch (e) { if (e.code !== 'ENOENT') throw e; }
      return out.names.length + ' archivos en el ZIP · ' + gdal;
    });

    let backupBytes = 0, signature = null;
    await step('Campaña grande: 520 estaciones con fotos y mediciones (importación)', async () => {
      const t = await s.run(async () => {
        const snap = await snapshot(), before = snap.records.length, base = snap.records, many = [], rnd = (() => { let x = 42; return () => (x = (x * 16807) % 2147483647) / 2147483647; })();
        const photoSource = base.find(r => r.photos.length);
        for (let i = 0; i < 520; i++) {
          const src = base[i % base.length], uid = newUID(), id = formatId(100 + i), strike = Math.round(rnd() * 3599) / 10, dip = Math.round(rnd() * 900) / 10;
          const photos = i % 10 === 0 ? photoSource.photos.map(p => ({...p, id: newUID()})) : [];
          many.push({...structuredClone({...src, photos: []}), id, uid, revision: 1, updatedAt: new Date().toISOString(), lat: -1 - rnd(), lon: -78 - rnd(), litologia: ['Arenisca', 'Lutita', 'Caliza', 'Andesita'][i % 4],
            rumbo: strike, buzamiento: dip, dir_buzamiento: (strike + 90) % 360, tipo: 'estratificación', photos, photoCount: photos.length, samples: [], observaciones: 'Estación sintética ' + i,
            measurements: [{id: newUID(), kind: 'planar', feature: 'estratificación', strike, dip, dipDirection: (strike + 90) % 360, trend: null, plunge: null, method: 'compass', quality: 'good', notes: '', photoIds: []},
              {id: newUID(), kind: 'linear', feature: 'lineación', strike: null, dip: null, dipDirection: null, trend: Math.round(rnd() * 360) % 360, plunge: Math.round(rnd() * 60), method: 'compass', quality: 'fair', notes: '', photoIds: []}]});
        }
        const blob = await makeBackupBlob({...snap, records: many, sequence: 1000, trash: [], history: [], drafts: []});
        const file = new File([blob], 'sintetico.json', {type: 'application/json'});
        const t0 = performance.now(); window.__imp = importBackup(file);
        await new Promise(r => { const wait = () => document.getElementById('import-dialog').open ? r() : setTimeout(wait, 50); wait(); });
        const tPreview = performance.now() - t0; document.getElementById('confirm-import').click(); await window.__imp;
        const tImport = performance.now() - t0, t1 = performance.now(); await refresh(); const tRefresh = performance.now() - t1;
        switchTab('list'); const t2 = performance.now(); renderList(); const tList = performance.now() - t2;
        const cards = document.querySelectorAll('#stations article').length, more = !!document.querySelector('.list-more');
        switchTab('map'); document.getElementById('stereonet-tools').open = true; const t3 = performance.now(); renderStereonet(); const tStereo = performance.now() - t3;
        const t4 = performance.now(); const report = await buildReport(await snapshot(), ''); const tReport = performance.now() - t4;
        return {n: stations.length, before, size: blob.size, tPreview, tImport, tRefresh, tList, cards, more, tStereo, tReport: tReport, reportKiB: report.length / 1024, msg: document.getElementById('message').textContent};
      });
      assert.equal(t.n, t.before + 520, t.msg); assert.equal(t.cards, 100); assert.ok(t.more);
      const f = n => Math.round(n) + ' ms';
      return `${t.n} estaciones · respaldo ${Math.round(t.size / 1048576)} MiB · vista previa ${f(t.tPreview)} · importación total ${f(t.tImport)} · refresh ${f(t.tRefresh)} · lista ${f(t.tList)} (${t.cards} fichas) · red ${f(t.tStereo)} · informe ${f(t.tReport)} (${Math.round(t.reportKiB)} KiB)`;
    });

    await step('Respaldo completo y restauración íntegra en un dispositivo limpio', async () => {
      const exported = await s.run(async () => {
        window.__downloads = []; await exportData('json');
        const d = window.__downloads.find(x => x.name.endsWith('.json')), snap = await snapshot();
        const hash = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(n => n.toString(16).padStart(2, '0')).join('');
        const photoHashes = []; for (const r of snap.records) for (const p of r.photos) photoHashes.push(r.id + ':' + await hash(p.blob));
        window.__backupText = await d.blob.text();
        return {size: d.blob.size, records: snap.records.length, measurements: snap.records.reduce((n, r) => n + measurementsForRecord(r).length, 0), photos: photoHashes.sort(), status: document.getElementById('backup-status').textContent};
      });
      assert.match(exported.status, /Último respaldo generado/);
      backupBytes = exported.size; signature = exported;
      const text = await s.run(() => window.__backupText);
      fs.writeFileSync(path.join(OUT, 'respaldo-sintetico.json'), text);
      // Dispositivo limpio: otro origen (puerto) = almacenamiento vacío e independiente.
      const B = await serve(8768);
      try {
        await boot(s, 'http://127.0.0.1:8768/');
        assert.equal(await s.run(() => stations.length), 0);
        await s.upload('#backup-input', path.join(OUT, 'respaldo-sintetico.json'));
        await s.waitFor(() => document.getElementById('import-dialog').open, 120000);
        await s.click('#confirm-import');
        await s.waitFor(() => !busy && /Importación completa/.test(document.getElementById('message').textContent), 180000);
        const restored = await s.run(async () => {
          const snap = await snapshot(), hash = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(n => n.toString(16).padStart(2, '0')).join('');
          const photoHashes = []; for (const r of snap.records) for (const p of r.photos) photoHashes.push(r.id + ':' + await hash(p.blob));
          return {records: snap.records.length, measurements: snap.records.reduce((n, r) => n + measurementsForRecord(r).length, 0), photos: photoHashes.sort()};
        });
        assert.equal(restored.records, signature.records); assert.equal(restored.measurements, signature.measurements);
        assert.deepEqual(restored.photos, signature.photos);
        return `${restored.records} estaciones · ${restored.measurements} mediciones · ${restored.photos.length} fotos con SHA-256 idéntico · ${Math.round(backupBytes / 1048576)} MiB`;
      } finally { await B.stop(); }
    });

    await step('Archivos corruptos o incompatibles no modifican los datos', async () => {
      const out = await s.run(async () => {
        const before = (await snapshot()).records.length, messages = [];
        const tryFile = async (name, text) => { await importBackup(new File([text], name, {type: 'application/json'})); messages.push(name + ' → ' + document.getElementById('message').textContent); };
        await tryFile('truncado.json', '{"app":"estrato","version":6,"stations":[{"id":"EST-');
        await tryFile('version.json', JSON.stringify({app: 'estrato', version: 99, stations: [], sequence: 0}));
        await tryFile('otra-app.json', JSON.stringify({app: 'otra', version: 6, stations: []}));
        const bad = {app: 'estrato', version: 6, sequence: 1, campaigns: [], trash: [], history: [], drafts: [], mapLayers: [], baseMaps: [], stations: [{id: 'EST-001', fecha: new Date().toISOString(), uid: newUID(), revision: 1, updatedAt: new Date().toISOString(), lat: 0, lon: 0, alt: null, precision_m: null, litologia: 'X', rumbo: null, buzamiento: null, dir_buzamiento: null, tipo: 'otra', observaciones: '', photos: [{id: newUID(), data: 'data:image/jpeg;base64,AAAA'}], samples: []}]};
        await tryFile('foto-rota.json', JSON.stringify(bad));
        return {before, after: (await snapshot()).records.length, messages, errorShown: document.getElementById('message').classList.contains('error')};
      });
      assert.equal(out.after, out.before); assert.ok(out.errorShown);
      return out.messages.map(m => m.slice(0, 90)).join(' | ');
    });

    await step('Migración: respaldo v1 heredado (sin uid ni mediciones)', async () => {
      const out = await s.run(async () => {
        const legacy = {app: 'estrato', version: 1, sequence: 2, stations: [
          {id: 'EST-001', fecha: '2024-05-10T15:00:00.000Z', lat: -0.95, lon: -77.81, alt: 600, precision_m: 8, litologia: 'Caliza heredada', rumbo: 210, buzamiento: 15, dir_buzamiento: 300, tipo: 'estratificación', observaciones: 'Registro v1', photos: []},
          {id: 'EST-002', fecha: '2024-05-10T16:00:00.000Z', lat: -0.96, lon: -77.82, alt: null, precision_m: null, litologia: 'Lutita heredada', rumbo: null, buzamiento: null, dir_buzamiento: null, tipo: 'otra', observaciones: '', photos: []}]};
        window.__imp = importBackup(new File([JSON.stringify(legacy)], 'v1.json'));
        await new Promise(r => { const wait = () => document.getElementById('import-dialog').open ? r() : setTimeout(wait, 50); wait(); });
        document.getElementById('confirm-import').click(); await window.__imp;
        const rec = stations.find(r => r.litologia === 'Caliza heredada');
        const m = measurementsForRecord(rec)[0]; return {msg: document.getElementById('message').textContent, measurement: m, check: EstratoEstructural.planeConsistency(m.strike, m.dipDirection, m.dip).status, issues: qualityIssues(rec).map(i => i.key), uid: !!rec.uid};
      });
      assert.match(out.msg, /Importación completa/);
      assert.deepEqual([out.measurement.strike, out.measurement.dip, out.measurement.dipDirection], [210, 15, 300]);
      assert.equal(out.check, 'rhr'); assert.ok(!out.issues.includes('orientation-check')); assert.ok(out.uid);
      return 'rumbo 210 / buz 15 / dir 300 conservados como medición planar, uid asignado, coherente con la regla de la mano derecha';
    });

    await step('Modo de compatibilidad WebKit (Blob → ArrayBuffer) forzado', async () => {
      const out = await s.run(async () => {
        const previous = useBinaryBuffers; useBinaryBuffers = true;
        try {
          const before = stations.length; await clearForm();
          const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480; const ctx = canvas.getContext('2d'); ctx.fillStyle = '#9d482c'; ctx.fillRect(0, 0, 640, 480); ctx.fillStyle = '#fff'; ctx.fillText('prueba', 30, 30);
          const blob = await prepareStoredMedia(await new Promise(r => canvas.toBlob(r, 'image/jpeg', .8)));
          draftPhotos = [{id: newUID(), blob, width: 640, height: 480}]; renderPhotos();
          document.getElementById('litologia').value = 'Toba binaria'; document.getElementById('lat').value = '-0.5'; document.getElementById('lon').value = '-78.2'; markDirty();
          document.getElementById('save').click();
          await new Promise(r => { const wait = () => (!busy && stations.length === before + 1) ? r() : setTimeout(wait, 50); wait(); });
          const rec = stations.find(r => r.litologia === 'Toba binaria'), photos = await readPhotos(rec.id);
          const raw = await new Promise((res, rej) => { const q = db.transaction('photos').objectStore('photos').get(rec.id); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
          const same = (await photos[0].blob.arrayBuffer()).byteLength === blob.size;
          return {stored: raw.items[0].blob instanceof Blob ? 'Blob' : (raw.items[0].blob.estratoMediaBytes instanceof ArrayBuffer ? 'ArrayBuffer' : typeof raw.items[0].blob), readBack: photos[0].blob instanceof Blob, same};
        } finally { useBinaryBuffers = previous; }
      });
      assert.equal(out.stored, 'ArrayBuffer'); assert.ok(out.readBack); assert.ok(out.same);
      return 'foto guardada como ArrayBuffer y leída como Blob con el mismo tamaño';
    });

    await step('Drive emulado: campaña compartida, envío verificado y mapa de equipo en WebKit', async () => {
      // Origen nuevo: el cuaderno de equipo no se mezcla con el cuaderno local de las pruebas anteriores.
      const C = await serve(8769);
      try {
        await s.go('http://127.0.0.1:8769/');
        await s.waitFor(() => typeof db !== 'undefined' && db && !document.querySelector('#save').disabled, 60000);
        await s.run(() => { localStorage.setItem('estrato-geologia:campanas:/', JSON.stringify([{id: 'carpeta_prueba', account: 'cuenta_prueba', name: 'Campaña de prueba', owner: true}])); localStorage.setItem('estrato-geologia:campanas:/:activa', 'carpeta_prueba:cuenta_prueba'); });
        await s.go('http://127.0.0.1:8769/');
        await s.waitFor(() => typeof db !== 'undefined' && db && !document.querySelector('#save').disabled && db.name.includes('carpeta_prueba'), 60000);
        const result = await s.run(async () => {
          window.confirm = () => true;
          await loadDemo();
          const files = new Map(), calls = []; let seq = 0;
          const folder = {id: 'carpeta_prueba', name: 'Campaña de prueba', mimeType: 'application/vnd.google-apps.folder', appProperties: {estratoGeologia: 'campana-v1'}, capabilities: {canAddChildren: true}, ownedByMe: true};
          const realFetch = window.fetch, hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(n => n.toString(16).padStart(2, '0')).join('');
          const googleStub = {accounts: {oauth2: {hasGrantedAllScopes: () => true, initTokenClient: o => ({requestAccessToken: () => o.callback({access_token: 'simulado', expires_in: 3600})})}}};
          const gapiStub = {load: (_, h) => h.callback()};
          await new Promise(r => setTimeout(r, 2000));
          window.google = googleStub; window.gapi = gapiStub;
          const json = (d, status = 200) => new Response(JSON.stringify(d), {status, headers: {'content-type': 'application/json'}});
          window.fetch = async (input, init = {}) => {
            const url = new URL(typeof input === 'string' ? input : input.url, location.href);
            if (!url.hostname.endsWith('googleapis.com')) return realFetch(input, init);
            const id = url.pathname.split('/').pop(), method = (init.method || 'GET').toUpperCase(); calls.push(method + ' ' + url.pathname);
            if (id === 'about') return json({user: {permissionId: 'cuenta_prueba', emailAddress: 'prueba@example.invalid'}});
            if (id === 'generateIds') return json({ids: ['id_prueba_' + (++seq)]});
            if (id === folder.id) return json(folder);
            if (url.pathname.includes('/upload/')) {
              const bytes = new Uint8Array(await new Blob([init.body]).arrayBuffer()), text = new TextDecoder('latin1').decode(bytes);
              const boundary = (new Headers(init.headers).get('content-type') || '').split('boundary=')[1];
              const metaStart = text.indexOf('\r\n\r\n') + 4, meta = JSON.parse(text.slice(metaStart, text.indexOf('\r\n--' + boundary, metaStart)));
              const zipStart = text.indexOf('Content-Type: application/zip\r\n\r\n') + 33, zip = bytes.slice(zipStart, text.lastIndexOf('\r\n--' + boundary));
              const info = {...meta, size: zip.length, sha256Checksum: await hex(zip), createdTime: new Date().toISOString()};
              files.set(meta.id, {info, zip}); return json(info);
            }
            if (id === 'files' && method === 'GET') return json({files: [...files.values()].map(f => f.info)});
            if (url.searchParams.get('alt') === 'media') return new Response(files.get(id).zip, {headers: {'content-type': 'application/zip'}});
            return files.has(id) ? json(files.get(id).info) : json({}, 404);
          };
          const status = () => document.getElementById('drive-status').textContent;
          const until = async (fn, ms = 30000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('Tiempo agotado · ' + status() + ' · cuenta: ' + document.getElementById('campaign-account').textContent + ' · conectar ' + (document.getElementById('campaign-connect').disabled ? 'desactivado' : 'activo') + ' · llamadas: ' + calls.join(', ')); await new Promise(r => setTimeout(r, 100)); } };
          switchTab('export'); document.getElementById('drive-campaigns').open = true; teamPanel.campaignPanelOpened();
          document.getElementById('drive-send').click();
          await until(() => /Conecta en Campañas/.test(status()));
          const queuedBeforeConnect = status();
          await until(() => !document.getElementById('campaign-connect').disabled);
          // Al arrancar, la app ya intentó cargar los scripts reales de Google (sin red de Google en la prueba).
          // Se vuelve a fijar el simulador justo antes de conectar para que ningún script real lo reemplace.
          window.google = googleStub; window.gapi = gapiStub;
          document.getElementById('campaign-connect').click();
          await until(() => /Drive confirmó el paquete/.test(status()));
          const binaryQueue = useBinaryBuffers;
          await syncTeamMap();
          return {uploads: files.size, shared: sharedPoints.length, status: status(), calls: calls.length, binaryQueue};
        });
        assert.ok(result.uploads >= 1, 'sin subida'); assert.equal(result.shared, 3, 'mapa de equipo: ' + result.status);
        return `${result.uploads} paquete(s) con SHA-256 verificado · ${result.shared} puntos en el mapa de equipo · ${result.calls} llamadas emuladas · cola ${result.binaryQueue ? 'ArrayBuffer' : 'Blob'}`;
      } finally { await C.stop(); }
    });

    await step('Reinicio y funcionamiento sin servidor (offline real)', async () => {
      await boot(s, 'http://127.0.0.1:8767/');
      await s.waitFor(() => document.getElementById('offline-ready').textContent === 'Lista para usar offline', 60000);
      const before = await s.run(() => stations.length);
      const controlled = await s.run(() => !!navigator.serviceWorker.controller);
      const cached = await s.run(async () => !!await caches.match('./index.html'));
      assert.ok(cached, 'Falta index.html aunque se anunció disponibilidad offline');
      await A.stop();
      await s.go('http://127.0.0.1:8767/?sin-red');
      await new Promise(r => setTimeout(r, 1500));
      await shot(s, 'offline-recarga');
      if (!controlled) console.log('  aviso: la página no estaba controlada por el service worker antes de cortar el servidor');
      await s.waitFor(() => typeof db !== 'undefined' && db && !document.querySelector('#save').disabled, 60000);
      const after = await s.run(() => ({n: stations.length, est: typeof EstratoEstructural === 'object', css: getComputedStyle(document.body).backgroundColor}));
      assert.equal(after.n, before); assert.ok(after.est);
      return `servidor detenido · app servida por el service worker · ${after.n} estaciones disponibles`;
    });

    await step('Tamaños de pantalla móviles sin desbordamiento horizontal', async () => {
      const report = [];
      for (const [w, h] of [[320, 640], [360, 740], [390, 844], [768, 1024], [1280, 900]]) {
        await s.setSize(w, h);
        for (const tab of ['new', 'list', 'map', 'export']) {
          await s.click('#tab-' + tab);
          const ok = await s.run(() => { if (document.getElementById('stereonet-tools')) document.getElementById('stereonet-tools').open = true; return document.documentElement.scrollWidth <= innerWidth + 1 ? true : document.documentElement.scrollWidth + '>' + innerWidth; });
          if (ok !== true) report.push(w + 'px ' + tab + ': ' + ok);
          if (w === 360) await shot(s, 'movil-360-' + tab);
        }
      }
      assert.equal(report.length, 0, report.join('; '));
      return '320, 360, 390, 768 y 1280 px · 4 pestañas cada uno';
    });

    await step('GPS sin permiso o no disponible: la app informa y sigue usable', async () => {
      await s.click('#tab-new');
      await s.click('#gps');
      const text = await s.waitFor(() => { const t = document.getElementById('gps-status').textContent; return !/Buscando/.test(t) && t; }, 45000);
      assert.match(text, /GPS|ubicación|posición/);
      const usable = await s.run(() => !document.getElementById('save').disabled && !document.getElementById('gps').disabled);
      assert.ok(usable);
      // Permiso denegado emulado: el navegador responde con el código 1 de la API de geolocalización.
      const denied = await s.run(async () => {
        const real = navigator.geolocation.getCurrentPosition;
        navigator.geolocation.getCurrentPosition = (ok, fail) => setTimeout(() => fail({code: 1, message: 'denied'}), 10);
        try { document.getElementById('gps').click(); await new Promise(r => setTimeout(r, 200)); return document.getElementById('gps-status').textContent; }
        finally { navigator.geolocation.getCurrentPosition = real; }
      });
      assert.match(denied, /Permiso de ubicación denegado/);
      return 'real (sin respuesta del navegador): «' + text + '» · emulado (denegado): «' + denied + '»';
    });
  } finally {
    await s.close().catch(() => {});
    await A.stop().catch(() => {});
  }
  const failed = results.filter(r => !r.ok);
  fs.writeFileSync(path.join(OUT, 'resultados.json'), JSON.stringify({browser: platform + ' ' + version, date: new Date().toISOString(), results}, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} pruebas ${platform} superadas`);
  if (failed.length) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; });
