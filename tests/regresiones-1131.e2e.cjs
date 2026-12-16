// Datos sintéticos en un perfil temporal. Servir el proyecto en 127.0.0.1:8767.
const assert = require('node:assert/strict');
const pw = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const engine = process.env.ESTRATO_ENGINE || 'chromium';

async function main(){
  const browser = await pw[engine].launch(engine==='chromium'?{executablePath:process.env.ESTRATO_BROWSER}:{});
  try {
    const ctx=await browser.newContext({viewport:{width:360,height:760}});
    const page=await ctx.newPage(), errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const ready=()=>page.waitForFunction(()=>document.getElementById('offline-ready').textContent==='Lista para usar offline');
    await page.goto('http://127.0.0.1:8767/');
    await ready();
    const privacy=await page.evaluate(async()=>{
      await loadDemo();
      await editStation('EST-001');
      $('field-private').checked=true;
      markDirty();
      await submitStation();
      const rec=stations.find(r=>r.id==='EST-001');
      const originalDownload=download, originalNet=drawStereonet, originalRose=drawRose;
      let blob,netCount,roseCount;
      download=b=>{blob=b;};
      drawStereonet=(c,d,...rest)=>{if(c.width===1200)netCount=d.planes.length;return originalNet(c,d,...rest);};
      drawRose=(c,d,...rest)=>{if(c.width===1200)roseCount=d.n;return originalRose(c,d,...rest);};
      try{
        const exports=[];
        for(const include of [false,true]){
          $('include-private').checked=include;
          await exportStereonet('csv');const csv=await blob.text();
          await exportRose('csv');const rose=await blob.text();
          await exportStereonet('png');await exportRose('png');
          exports.push([csv.includes(rec.uid),csv.includes(rec.id),rose.includes(rec.id),netCount,roseCount]);
        }
        $('include-private').checked=false;
        const backup=JSON.parse(await (await makeBackupBlob(await snapshot())).text());
        return {exports,backedUp:backup.stations.some(r=>r.uid===rec.uid&&r.field.reserved)};
      }finally{download=originalDownload;drawStereonet=originalNet;drawRose=originalRose;}
    });
    assert.deepEqual(privacy,{exports:[[false,false,false,1,2],[true,true,true,2,3]],backedUp:true});
    console.log('PASS privacidad de Schmidt y rosa, PNG y CSV, respaldo completo');

    const gps=await page.evaluate(async()=>{
      const pending=[],real=navigator.geolocation.getCurrentPosition,delay=window.setTimeout;
      navigator.geolocation.getCurrentPosition=(ok,fail)=>pending.push({ok,fail});
      const fix=lat=>({coords:{latitude:lat,longitude:-78,accuracy:7,altitude:1400},timestamp:Date.now()});
      const input=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new Event('input',{bubbles:true}));};
      const read=()=>['lat','lon','alt','precision_m'].map(id=>$(id).value);
      try{
        // Disparar ambos temporizadores sin esperar 35 segundos.
        const timers=[];
        window.setTimeout=(fn,ms,...args)=>ms===GPS_WATCHDOG_MS?timers.push(fn):delay(fn,ms,...args);
        takeGPS();locateOnMap();timers.forEach(fn=>fn());
        const expired=!$('gps').disabled&&!$('map-gps').disabled;
        window.setTimeout=delay;
        takeGPS();locateOnMap();
        pending[0].fail({code:1});pending[1].fail({code:1});
        const protectedButtons=$('gps').disabled&&$('map-gps').disabled;
        pending[2].ok(fix(-1));pending[3].ok(fix(-3));
        pending[0].ok(fix(-2));pending[1].ok(fix(-4));
        const latest=[read(),mapLocation.lat];
        $('utm-zone').value='17';$('utm-hemisphere').value='N';$('utm-easting').value='500000';
        $('utm-northing').value='9900000';convertUTMEntry();
        const bad=[read(),$('utm-entry-status').dataset.tone];
        $('utm-northing').value='60000';convertUTMEntry();
        const clean=read().slice(2);
        takeGPS();pending[4].ok(fix(-5));input('alt','1789');convertUTMEntry();
        const manual=$('alt').value;
        takeGPS();input('lat','-6');pending[5].ok(fix(-7));
        const edited=$('lat').value;
        takeGPS();await clearForm();pending[6].ok(fix(-8));
        return {expired,protectedButtons,latest,bad,clean,manual,edited,reset:read()};
      }finally{navigator.geolocation.getCurrentPosition=real;window.setTimeout=delay;}
    });
    const latest=['-1','-78','1400','7'];
    assert.deepEqual(gps,{expired:true,protectedButtons:true,latest:[latest,-3],bad:[latest,'error'],
      clean:['',''],manual:'1789',edited:'-6',reset:['','','','']});
    console.log('PASS GPS del mapa y formulario, coordenadas manuales, UTM y altitud');

    const analysis=await page.evaluate(()=>{
      const data=GEO.stereonetData(Array.from({length:12},(_,i)=>({measurement:{
        feature:'falla',kind:'planar',dipDirection:[0,90,180][i%3],dip:[90,90,0][i%3]
      }})));
      return JSON.stringify(stereonetSummary(data))+stereonetConclusion(data);
    });
    assert.match(analysis,/Sin orientación preferente/);
    assert.doesNotMatch(analysis,/agrupamiento|guirnalda|Polo medio|α95|Eje π/);
    console.log('PASS resumen sin orientación dominante');

    const removeShell=()=>page.evaluate(async()=>{
      const key=(await caches.keys()).find(name=>name.endsWith('-v'+APP_VERSION));
      const cache=await caches.open(key);
      return Promise.all(['./','./index.html','./estructural.js'].map(path=>cache.delete(path)));
    });
    await page.evaluate(async()=>{
      const name=(await caches.keys()).find(key=>key.endsWith('-v'+APP_VERSION));
      const cache=await caches.open(name);
      for(const request of await cache.keys())await cache.delete(request);
      checkOffline();
    });
    await ready();
    assert.equal(await page.evaluate(async()=>!!await caches.match('./index.html')),true);
    await ctx.setOffline(true);
    await page.reload();
    await ready();
    assert.equal(await page.evaluate(()=>stations.length),3);
    assert.deepEqual(await removeShell(),[true,true,true]);
    await page.evaluate(()=>checkOffline());
    await page.waitForFunction(()=>document.getElementById('offline-ready').textContent.includes('incompleta'));
    await ctx.setOffline(false);
    await ready();
    await ctx.setOffline(true);
    await page.reload();
    await ready();
    assert.deepEqual(await page.evaluate(async()=>[stations.length,(await readPhotos('EST-001')).length,typeof EstratoEstructural]),[3,1,'object']);
    assert.deepEqual(errors,[]);
    console.log('PASS reparación, aviso sin red, reconexión y recarga con fotos');
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
