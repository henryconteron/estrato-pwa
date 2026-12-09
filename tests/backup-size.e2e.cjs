const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const url = 'http://127.0.0.1:8767/';
const mib = 1024 ** 2;
const timeout = 120_000;

async function openApp(context) {
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => !document.querySelector('#save').disabled);
  await page.waitForFunction(() => document.querySelector('#offline-ready').textContent === 'Lista para usar offline');
  return page;
}

async function addTestStations(page, {count, targetBytes}) {
  return page.evaluate(async ({count, targetBytes}) => {
    // Create real JPEGs with enough detail to exercise the backup size limit.
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(canvas.width, canvas.height);
    const images = [];
    let seed = 1831;
    for (let i = 0; i < 3; i++) {
      for (let p = 0; p < image.data.length; p += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        image.data[p] = seed >>> 24;
        image.data[p + 1] = (seed >>> 16) & 255;
        image.data[p + 2] = (seed >>> 8) & 255;
        image.data[p + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
      images.push(await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82)));
    }

    const data = await snapshot();
    const campaignUid = data.campaigns[0].uid;
    const photoBytesPerStation = images.reduce((total, blob) => total + 4 * Math.ceil(blob.size / 3), 0);
    const extra = count ?? Math.ceil(targetBytes / photoBytesPerStation) - data.records.length + 3;
    const date = '2026-10-24T12:00:00.000Z';
    await writeTransaction(['stations', 'photos', 'meta'], async tx => {
      for (let n = 1; n <= extra; n++) {
        const id = formatId(data.sequence + n);
        const photos = images.map(blob => ({id:newUID(), blob, width:canvas.width, height:canvas.height}));
        tx.objectStore('stations').add({
          id, uid:newUID(), revision:1, updatedAt:date, fecha:date, campaignUid,
          lat:-1.5 + n / 10000, lon:-78.5, alt:2100, precision_m:8, litologia:'Arenisca sintética ñ',
          rumbo:70, buzamiento:30, dir_buzamiento:160, tipo:'estratificación',
          observaciones:'Prueba de recuperación · capa número ' + n, samples:[], photoCount:photos.length
        });
        tx.objectStore('photos').add({stationId:id, items:photos});
      }
      const meta = tx.objectStore('meta');
      meta.put({key:'sequence', value:data.sequence + extra});
      await bumpGeneration(meta);
    });
    return {added:extra, photoBytesPerStation};
  }, {count, targetBytes});
}

async function summarize(page) {
  return page.evaluate(async () => {
    const data = await snapshot();
    const records = data.records.map(record => [
      record.id, record.uid, record.campaignUid, record.lat, record.lon,
      record.litologia, record.observaciones, record.rumbo, record.buzamiento,
      record.photos.map(p => [p.id, p.width, p.height, p.blob.size]),
      record.samples.map(sample => [sample.uid, sample.code, sample.photos.map(p => p.blob.size)])
    ]);
    const firstBulkRecord = data.records[3];
    const digests = [];
    for (const photo of firstBulkRecord.photos) {
      const hash = await crypto.subtle.digest('SHA-256', await photo.blob.arrayBuffer());
      digests.push(Array.from(new Uint8Array(hash)));
    }
    return {
      records, digests, sequence:data.sequence,
      campaigns:data.campaigns.map(c => [c.uid, c.name]),
      baseMaps:data.baseMaps.map(m => [m.id, m.campaignUid, m.blob.size])
    };
  });
}

async function main() {
  const browser = await chromium.launch({
    headless:true,
    executablePath:process.env.ESTRATO_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  });
  try {
    const source = await browser.newContext({acceptDownloads:true});
    const page = await openApp(source);
    await page.evaluate(() => loadDemo());
    const {added} = await addTestStations(page, {count:120});
    const original = await summarize(page);
    assert.equal(original.records.length, 123);
    assert.equal(original.records.flatMap(record => record[9]).length, 363);
    await page.locator('#tab-export').click();
    await source.setOffline(true);
    const downloadEvent = page.waitForEvent('download', {timeout});
    await page.locator('#export-json').click();
    const file = await (await downloadEvent).path();
    const {size} = await fs.stat(file);
    assert.ok(size > 75 * mib && size < 250 * mib, 'Expected a large, restorable backup');

    const destination = await browser.newContext();
    const restorePage = await openApp(destination);
    await restorePage.locator('#tab-export').click();
    await destination.setOffline(true);
    await restorePage.locator('#backup-input').setInputFiles(file);
    await restorePage.locator('#import-dialog').waitFor({state:'visible', timeout});
    await restorePage.locator('#confirm-import').click();
    await restorePage.getByText(/Importación completa/).waitFor({timeout});
    assert.deepEqual(await summarize(restorePage), original);
    console.log('PASS', added + 3, 'stations, 363 station photos, sample photos and base map;',
      (size / mib).toFixed(2), 'MiB exported and restored offline');
    await destination.close();

    assert.deepEqual(await page.evaluate(() => {
      checkBackupSize(MAX_BACKUP_BYTES);
      try { checkBackupSize(MAX_BACKUP_BYTES + 1); }
      catch (error) { return [MAX_BACKUP_BYTES, error.message]; }
      return [];
    }), [250 * mib, 'El respaldo supera el límite de restauración de 250 MB.']);

    const excess = await addTestStations(page, {targetBytes:265 * mib});
    let rejectedDownloads = 0;
    page.on('download', () => rejectedDownloads++);
    await page.locator('#export-json').click();
    await page.waitForFunction(() => document.querySelector('#message.error')?.textContent
      .includes('límite de restauración de 250 MB'), null, {timeout});
    assert.equal(rejectedDownloads, 0);
    assert.equal(await page.evaluate(async () => (await snapshot()).records.length), 123 + excess.added);
    assert.equal(await page.locator('#export-json').isEnabled(), true);
    console.log('PASS oversized campaign rejected without a download or changes to the collection');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error('FAIL', error);
  process.exitCode = 1;
});
