const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const pilot='http://127.0.0.1:8767/';
const campaign={id:'carpeta_geologia_demo',account:'cuenta_geologia_demo',name:'Geología de prueba',owner:true};
async function ready(page){
  await page.goto(pilot);
  await page.waitForFunction(()=>document.getElementById('offline-ready').textContent==='Lista para usar offline');
}
async function main(){
  const browser=await chromium.launch({executablePath:process.env.ESTRATO_BROWSER});
  try{
    const context=await browser.newContext({viewport:{width:375,height:780}});
    const page=await context.newPage();
    await ready(page);
    await page.evaluate(()=>loadDemo());
    await page.evaluate(c=>{
      const key='estrato-geologia:campanas:/';
      localStorage.setItem(key,JSON.stringify([c]));
      localStorage.setItem(key+':activa',c.id+':'+c.account);
    },campaign);
    await ready(page);
    assert.equal(await page.evaluate(async()=>(await snapshot()).records.length),0);
    await page.evaluate(()=>loadDemo());
    await page.evaluate(()=>editStation('EST-001'));
    await page.locator('#field-team').fill('Equipo de campo');
    await page.getByText('Interpretación, revisión y nota de voz',{exact:true}).click();
    await page.locator('#field-evidence').fill('Clastos redondeados con cemento silíceo');
    await page.locator('#compare-rocks').click();
    assert.match(await page.locator('#rock-comparison').textContent(),/Sedimentaria/);
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:'Usar Conglomerado como propuesta'}).click();
    assert.equal(await page.locator('#litologia').inputValue(),'Conglomerado');
    await page.locator('#field-review').fill('Conglomerado');
    await page.locator('#field-reviewer').fill('Revisora de prueba');
    const wav=Buffer.alloc(204);wav.write('RIFF');wav.writeUInt32LE(196,4);wav.write('WAVEfmt ',8);
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);
    wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(160,40);
    await page.locator('#field-audio').setInputFiles({name:'prueba.wav',mimeType:'audio/wav',buffer:wav});
    await page.waitForFunction(()=>!photoBusy && fieldAudio.startsWith('data:audio/wav'));
    await page.locator('#save').click();await page.waitForFunction(()=>!busy&&!editingId);
    await page.evaluate(()=>editStation('EST-002'));
    await page.locator('#field-private').check();await page.locator('#save').click();
    await page.waitForFunction(()=>!busy&&!editingId);
    await page.locator('#tab-export').click();
    await context.setOffline(true);
    const dl=page.waitForEvent('download');await page.locator('#export-zip').click();
    const zip=await dl;if(process.env.ESTRATO_QGIS_FIXTURE)await zip.saveAs(process.env.ESTRATO_QGIS_FIXTURE);
    await page.locator('#drive-send').click();
    await page.waitForFunction(()=>document.getElementById('drive-status').textContent.includes('en espera'));
    await page.reload();await page.waitForFunction(()=>!!db&&!document.getElementById('save').disabled);
    const checked=await page.evaluate(async()=>{
      const rows=await readStore('meta'),message=rows.find(r=>r.key.startsWith('delivery:'));
      const files=await packageFiles(message.value.blob);
      const fc=JSON.parse(await files.get('estaciones.geojson').text());
      const restored=await validateBackup(JSON.parse(await (await makeBackupBlob(await snapshot())).text()));
      const field=restored.records.find(r=>r.id==='EST-001').field;
      return {ids:fc.features.map(f=>f.properties.id),note:field.review,audio:field.audio,
        audioBytes:files.get('EST-001-audio.wav').size,reviewer:fc.features[0].properties.revisor};
    });
    assert.deepEqual(checked.ids,['EST-001','EST-003']);
    assert.equal(checked.note,'Conglomerado');assert.equal(checked.reviewer,'Revisora de prueba');
    assert.equal(checked.audioBytes,wav.length);assert.equal(checked.audio.split(',')[1],wav.toString('base64'));
    // Simulate Google authorization and Drive receipts. All API responses stay in the test context.
    await context.setOffline(false);
    await page.evaluate(account=>{
      window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:options=>({requestAccessToken:()=>options.callback({access_token:'simulado',expires_in:3600})})}}};
      window.gapi={load:(_,hooks)=>hooks.callback()};
    },campaign.account);
    const packages=new Map();let seq=0;
    const newFolder={id:'campana_geologia_creada',name:'Estrato Geología - Salida',mimeType:'application/vnd.google-apps.folder',appProperties:{estratoGeologia:'campana-v1'},capabilities:{canAddChildren:true},ownedByMe:true};
    await page.route('https://www.googleapis.com/**',async route=>{
      const req=route.request(),u=new URL(req.url()),id=u.pathname.split('/').pop();
      const reply=(data,status=200)=>route.fulfill({status,json:data});
      if(id==='about')return reply({user:{permissionId:campaign.account,emailAddress:'prueba@example.invalid'}});
      if(id==='generateIds')return reply({ids:['id_prueba_'+(++seq)]});
      if(id===campaign.id)return reply({id,name:campaign.name,mimeType:'application/vnd.google-apps.folder',appProperties:{estratoGeologia:'campana-v1'},capabilities:{canAddChildren:true},ownedByMe:true});
      if(id==='permissions')return reply({id:'invitacion_simulada'});
      if(u.pathname.includes('/upload/')){
        const buf=req.postDataBuffer(),boundary=req.headers()['content-type'].split('boundary=')[1];
        const m=JSON.parse(buf.subarray(buf.indexOf('\r\n\r\n')+4,buf.indexOf('\r\n--'+boundary,4)).toString());
        const pos=buf.indexOf('Content-Type: application/zip\r\n\r\n')+33;
        const bytes=buf.subarray(pos,buf.lastIndexOf('\r\n--'+boundary));
        const info={...m,size:bytes.length,sha256Checksum:require('node:crypto').createHash('sha256').update(bytes).digest('hex'),createdTime:new Date().toISOString()};
        packages.set(m.id,{info,bytes});return reply(info);
      }
      if(id==='files'&&req.method()==='POST')return reply(newFolder);
      if(id===newFolder.id)return reply(newFolder);
      if(id==='files')return reply({files:[...packages.values()].map(p=>p.info)});
      if(u.searchParams.get('alt')==='media')return route.fulfill({body:packages.get(id).bytes,contentType:'application/zip'});
      return packages.has(id)?reply(packages.get(id).info):reply({},404);
    });
    await page.locator('#tab-export').click();
    if(!await page.locator('#drive-campaigns').evaluate(el=>el.open))await page.locator('#drive-campaigns summary').click();
    await page.evaluate(()=>teamPanel.campaignPanelOpened());
    await page.locator('#campaign-connect').click();
    await page.waitForFunction(()=>document.getElementById('drive-status').textContent.includes('Drive confirmó'),null,{timeout:20000});
    await page.locator('#drive-campaign-name').fill('Salida');
    await page.locator('#campaign-create').click();
    await page.getByText(/Campaña creada en tu Drive/).waitFor();
    await page.locator('#campaign-link').fill(pilot+'#campana='+newFolder.id);
    await page.locator('#campaign-join').click();
    await page.getByText(/Cuenta invitada confirmada por Drive/).waitFor();
    assert.equal(await page.locator('#campaign-select').locator('option').count(),3);
    await page.locator('#campaign-email').fill('invitada@example.invalid');
    await page.locator('#campaign-invite button').click();
    await page.waitForFunction(()=>!document.getElementById('campaign-invitation').hidden);
    assert.ok((await page.locator('#campaign-qr-link').inputValue()).endsWith('#campana='+campaign.id));
    await page.locator('#drive-map').click();
    await page.waitForFunction(()=>sharedPoints.length===2);
    await page.evaluate(()=>editStation('EST-001'));await page.locator('#field-private').check();await page.locator('#save').click();
    await page.waitForFunction(()=>document.getElementById('drive-status').textContent.includes('retiros-'));
    await page.evaluate(()=>syncTeamMap());assert.equal(await page.evaluate(()=>sharedPoints.length),1);
    await page.locator('#campaigns-jump').click();
    await page.locator('#campaign-select').selectOption(newFolder.id+':'+campaign.account);
    await page.locator('#campaign-open').click();
    await page.waitForFunction(()=>typeof db!=='undefined'&&db?.name.includes('campana_geologia_creada'));
    assert.equal(await page.evaluate(async()=>(await snapshot()).records.length),0);
    const guest=await context.newPage();
    await guest.goto(pilot+'#campana='+campaign.id);
    await guest.waitForFunction(()=>!document.querySelector('#save').disabled);
    assert.equal(await guest.locator('#campaign-link').inputValue(),campaign.id);
    assert.equal(await guest.locator('#panel-export').isVisible(),true);
    for(const width of [320,375,768]){
      await guest.setViewportSize({width,height:740});
      for(const tab of ['new','list','map','export']){
        await guest.locator('#tab-'+tab).click();
        assert.ok(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
    }
    console.log('PASS aislamiento, audio, revisión, reserva, respaldo, ZIP QGIS, cola offline, Drive simulado, QR, mapa y retiro');
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
