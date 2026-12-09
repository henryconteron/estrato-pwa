const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

async function open(context) {
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8767/');
  await page.waitForFunction(() => !document.querySelector('#save').disabled);
  return page;
}

async function run() {
  const browser = await chromium.launch({executablePath: process.env.ESTRATO_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try {
    const source = await browser.newContext({geolocation:{latitude:-1.4, longitude:-78.5, accuracy:7}, permissions:['geolocation']});
    const page = await open(source);
    await page.locator('#gps').click();
    await page.waitForFunction(() => document.querySelector('#precision_m').value === '7');
    await page.locator('#lon').fill('-78.6');
    assert.equal(await page.locator('#precision_m').inputValue(), '');
    page.on('dialog', dialog => dialog.accept());
    await page.locator('#reset').click();
    await page.evaluate(() => loadDemo());
    const layer = {type:'FeatureCollection', features:[{type:'Feature', id:'capa-01',
      properties:{nombre:'Estación', unidad:'Caliza', medidas:[15, 30]},
      geometry:{type:'Point', coordinates:[-78.51, -1.44, 2400]}}]};
    await page.locator('#map-file').setInputFiles({name:'geologia.geojson', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(layer))});
    await page.getByText(/Capa guardada para usar sin conexión/).waitFor();
    await page.locator('details').filter({has:page.locator('#map-layer-count')}).locator('summary').click();
    const layerDownload = page.waitForEvent('download');
    await page.getByRole('button', {name:'Exportar capa'}).click();
    const exportedLayer = JSON.parse(await fs.readFile(await (await layerDownload).path(), 'utf8'));

    await page.evaluate(() => editStation('EST-001'));
    await page.locator('#observaciones').fill('Primera edición guardada');
    await page.locator('#save').click();
    await page.waitForFunction(() => !busy && !editingId);
    await page.evaluate(() => editStation('EST-001'));
    await page.locator('#observaciones').fill('Edición pendiente de campo');
    await page.locator('#tab-export').click();
    const download = page.waitForEvent('download');
    await page.locator('#export-json').click();
    const backupPath = await (await download).path();
    const fresh = await open(await browser.newContext());
    await fresh.locator('#tab-export').click();
    await fresh.locator('#backup-input').setInputFiles(backupPath);
    await fresh.locator('#confirm-import').click();
    await fresh.getByText(/Importación completa/).waitFor();
    await fresh.locator('#tab-new').click();
    await fresh.getByRole('button', {name:'Recuperar borrador'}).click();
    await fresh.waitForFunction(() => !busy && editingId === 'EST-001');
    await fresh.locator('#save').click();
    await fresh.waitForFunction(() => !busy);
    const data = await fresh.evaluate(async () => {
      const snap = await snapshot();
      return {notes:snap.records[0].observaciones, count:snap.records.length, layer:snap.mapLayers[0].data};
    });
    assert.equal(data.notes, 'Edición pendiente de campo');
    assert.equal(data.count, 3);
    assert.deepEqual(exportedLayer, layer);
    assert.deepEqual(data.layer, layer);
    fresh.on('dialog', dialog => dialog.accept());
    await fresh.evaluate(() => deleteStation('EST-001'));
    const deleted = await fresh.evaluate(async () => (await snapshot()).trash[0]);
    await fresh.evaluate(uid => restoreTrash(uid), deleted.uid);
    const recovered = await fresh.evaluate(async () => (await snapshot()).records[0]);
    assert.equal(recovered.observaciones, data.notes);
    assert.equal(recovered.photos.length, 1);
    assert.equal(recovered.samples[0].photos.length, 1);
    await fresh.evaluate(uid => restoreHistory(uid), deleted.uid);
    assert.equal(await fresh.evaluate(async () => (await snapshot()).records[0].observaciones), 'Primera edición guardada');
    const campaignCounts = await fresh.evaluate(async () => {
      const template = (await snapshot()).campaigns[0];
      const many = Array.from({length:1001}, (_, i) => ({...template, uid:newUID(), name:'Campaña ' + i}));
      const parsed = validateCampaigns(many);
      return [parsed.length, mergeCampaigns(parsed,many).merged.length];
    });
    assert.deepEqual(campaignCounts,[1001,1001]);
    const interrupted = await browser.newContext();
    await interrupted.route('**/icon-512.png', route => route.abort());
    const firstInstall = await open(interrupted);
    await firstInstall.getByText('Caché offline no preparada', {exact:true}).waitFor();
    await interrupted.unroute('**/icon-512.png');
    await firstInstall.reload();
    await firstInstall.getByText('Lista para usar offline', {exact:true}).waitFor();
    console.log('PASS GPS simulado, borrador de edición restaurado y capa GeoJSON con atributos y altitud');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
