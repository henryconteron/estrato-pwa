'use strict';
const noteLimits = {team:100,evidence:2000,alternative:300,review:300,reviewer:100,date:10,reason:1500};
const audioTypes = {'audio/mpeg':'mp3','audio/mp4':'m4a','audio/wav':'wav','audio/ogg':'ogg','audio/webm':'webm','audio/aac':'aac','audio/opus':'opus'};
let fieldAudio = '', teamPanel, sending = false, sharedPoints = [], sharedMediaUrls = [];
// Some WebKit stores reject Blob values. Store bytes there and expose Blobs to the app.
const storedMedia = new WeakMap();
let useBinaryBuffers = false;
async function checkBinaryStorage(){
  try{
    await writeTransaction('meta',tx=>{
      const store=tx.objectStore('meta');
      store.put({key:'blob-storage-probe',value:new Blob(['1'])});
      store.delete('blob-storage-probe');
    });
  }catch(error){
    if(error.name!=='UnknownError')throw error;
    useBinaryBuffers=true;
  }
}
async function prepareStoredMedia(blob){
  if(blob&&useBinaryBuffers&&!storedMedia.has(blob)){
    storedMedia.set(blob,{estratoMediaBytes:await blob.arrayBuffer(),mime:blob.type});
  }
  return blob;
}
function mapStoredValue(value,rewrite){
  const converted=rewrite(value);
  if(converted!==value)return converted;
  if(Array.isArray(value))return value.map(item=>mapStoredValue(item,rewrite));
  if(value&&Object.getPrototypeOf(value)===Object.prototype){
    return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,mapStoredValue(item,rewrite)]));
  }
  return value;
}
function writeStoredMedia(value){
  return useBinaryBuffers?mapStoredValue(value,item=>{
    if(!(item instanceof Blob))return item;
    const encoded=storedMedia.get(item);
    if(!encoded)throw Error('No se preparó el archivo para guardarlo.');
    return encoded;
  }):value;
}
function readStoredMedia(value){
  return mapStoredValue(value,item=>{
    if(!(item?.estratoMediaBytes instanceof ArrayBuffer))return item;
    const blob=new Blob([item.estratoMediaBytes],{type:item.mime});
    storedMedia.set(blob,item);
    return blob;
  });
}
function copySamples(samples){
  return samples.map(sample=>({...sample,photos:sample.photos.map(photo=>({...photo}))}));
}
function validateFieldNotes(value = {}) {
  if (!value || typeof value !== 'object') throw Error('Ficha de interpretación inválida.');
  const result = {};
  for (const [key,limit] of Object.entries(noteLimits)) {
    const text = value[key] ?? '';
    if (typeof text !== 'string' || text.length > limit) throw Error('Campo de revisión inválido: '+key);
    result[key] = text;
  }
  if (value.reserved != null && typeof value.reserved !== 'boolean') throw Error('Reserva inválida.');
  result.reserved = value.reserved === true;
  result.audio = value.audio ?? '';
  if(typeof result.audio!=='string' || result.audio.length > 20*1048576+40 ||
    (result.audio && !/^data:audio\/(mpeg|mp4|wav|ogg|webm|aac|opus);base64,[A-Za-z0-9+/]+={0,2}$/.test(result.audio))) throw Error('Audio de campo inválido.');
  return result;
}
function readFieldNotes(){
  const notes = {reserved:$('field-private').checked,audio:fieldAudio};
  for(const key of Object.keys(noteLimits)) notes[key]=$('field-'+key).value;
  return notes;
}
function fillFieldNotes(notes = {}){
  for(const key of Object.keys(noteLimits)) $('field-'+key).value=notes[key] || '';
  $('field-private').checked=notes.reserved===true;
  $('rock-comparison').textContent='';$('rock-options').replaceChildren();
  setAudio(notes.audio || '');
}
function setAudio(data){
  fieldAudio=data;
  const player=$('field-player');
  if(data)player.src=data;
  else {player.removeAttribute('src');player.load();}
  player.hidden=$('audio-remove').hidden=!data;
  $('field-audio').value='';
}
function audioName(id,data){return id+'-audio.'+audioTypes[data.slice(5,data.indexOf(';'))];}
function fieldProperties(notes={},id){
  return {equipo:notes.team||'',rasgos:notes.evidence||'',alternativa:notes.alternative||'',
    determinacion_revisada:notes.review||'',revisor:notes.reviewer||'',fecha_revision:notes.date||'',
    fundamento:notes.reason||'',reservada:!!notes.reserved,audio:notes.audio?audioName(id,notes.audio):''};
}
function appendFieldDetail(container, notes={}){
  for(const [key,label] of Object.entries({team:'Equipo',evidence:'Rasgos',alternative:'Alternativa',review:'Revisión',reviewer:'Revisó',date:'Fecha de revisión',reason:'Fundamento'})){
    if(notes[key])container.append(element('p',label+': '+notes[key]));
  }
  if(notes.reserved)container.append(element('p','Estación reservada','badge'));
  if(notes.audio){const player=document.createElement('audio');player.controls=true;player.src=notes.audio;container.append(player);}
}
async function metaValue(key){
  const tx=db.transaction('meta','readonly');
  return (await request(tx.objectStore('meta').get(key)))?.value;
}
async function changeMeta(key,modify){
  return writeTransaction('meta',async tx=>{
    const store=tx.objectStore('meta');
    const value=modify((await request(store.get(key)))?.value);
    store.put(writeStoredMedia({key,value}));return value;
  });
}
function teamStatus(text){$('drive-status').textContent=text;}
async function setupTeamBook(){
  teamPanel=await import('./campanas-ui.mjs');
  const book=teamPanel.activeBook();
  if(book) DB_NAME+=':geologia:'+book;
  teamPanel.setupCampaigns({openPanel:()=>switchTab('export'),beforeSwitch:async()=>{
    if(busy||photoBusy)throw Error('Espera a que termine la operación actual.');
    await persistDraft();
  },retry:()=>retryTeamQueue()});
  if(location.hash.startsWith('#campana=')||$('drive-campaigns').open)switchTab('export');
  $('drive-send').disabled=$('drive-retry').disabled=$('drive-map').disabled=!book;
  if(!book)teamStatus('Abre un cuaderno de equipo para enviar o consultar salidas.');
  $('drive-send').onclick=()=>stageTeamPackage().catch(e=>teamStatus(e.message));
  $('drive-retry').onclick=()=>retryTeamQueue();
  $('drive-map').onclick=()=>syncTeamMap().catch(e=>teamStatus(e.message));
  window.addEventListener('online',()=>retryTeamQueue());
  $('napo-reference').onchange=async()=>{
    try{if($('napo-reference').checked){
      napoData ||= await (await fetch('./recursos/mapa-napo.json')).json();
      mapFit(napoData.lines.flatMap(line=>line.points));mapReady=true;
    }queueMap();}catch(e){notify('No se pudo abrir la referencia de Napo.',true);}
  };
  $('audio-remove').onclick=()=>{setAudio('');markDirty();};
  $('field-audio').onchange=async()=>{
    const file=$('field-audio').files[0]; if(!file)return;
    try{
      if(!file.size||file.size>15*1048576)throw Error('Elige un audio de hasta 15 MiB.');
      const ext=file.name.split('.').pop().toLowerCase();
      const mime=Object.keys(audioTypes).find(key=>audioTypes[key]===ext)||file.type.toLowerCase().split(';')[0];
      if(!audioTypes[mime])throw Error('Formato de audio incompatible.');
      const epoch=draftEpoch;photoBusy=true;setBusy(true);
      const data=await toDataURL(file.slice(0,file.size,mime));
      if(epoch===draftEpoch){setAudio(data);markDirty();await persistDraft();}
    }catch(e){notify(e.message,true);}finally{photoBusy=false;setBusy(false);}
  };
  $('field-evidence').addEventListener('input',()=>{
    $('rock-comparison').textContent='';$('rock-options').replaceChildren();
  });
  $('compare-rocks').onclick=()=>{
    const text=normalized($('field-evidence').value);
    const hints=[[ /clasto|grano|cemento/,'Sedimentaria: compara tamaño, redondez, selección y cemento.'],
      [/foliaci|esquistos|bandead/,'Metamórfica: contrasta orientación mineral, foliación y bandeado.'],
      [/vesicul|fenocrist|porfir|cristales entrelazados/,'Ígnea: revisa la matriz, el tamaño de los cristales y las vesículas.']];
    $('rock-comparison').textContent=hints.filter(([re])=>re.test(text)).map(x=>x[1]).join(' ') ||
      'Describe granos, cristales, texturas y estructuras para orientar la comparación.';
    const options=$('rock-options');options.replaceChildren();
    const comparisons=[
      [/clastos? (?:redondeados?|subredondeados?)/,'Conglomerado','Comprueba el predominio de fragmentos de más de 2 mm y su redondez.'],
      [/clastos? (?:angulosos?|angulares?)/,'Brecha','Comprueba tamaño, angularidad y contexto de los fragmentos.'],
      [/granos? de arena/,'Arenisca','Comprueba la granulometría y si los granos están consolidados.'],
      [/bandeado (?:mineral|gneisico)/,'Gneis','Comprueba si alternan bandas minerales claras y oscuras.']
    ];
    for(const [rule,name,check] of comparisons){
      if(!rule.test(text))continue;
      const card=element('div'),use=element('button','Usar '+name+' como propuesta');
      use.type='button';use.onclick=()=>{
        if($('litologia').value.trim()&&!confirm('¿Cambiar la propuesta de litología a '+name+'?'))return;
        $('litologia').value=name;markDirty();notify('Propuesta registrada. Los rasgos originales siguen en la ficha.');
      };
      card.append(element('p',name+' · '+check),use);options.append(card);
    }
  };
}
async function stageTeamPackage(){
  if(!teamPanel.activeBook()||busy||photoBusy)return;
  setBusy(true);
  try{
    const snap=await snapshot(), selection=$('export-campaign').value;
    const records=snap.records.filter(r=>campaignMatch(r,selection)&&!r.field?.reserved);
    if(!records.length)throw Error('La selección no tiene estaciones compartibles.');
    const blob=await prepareStoredMedia(await geologyPackage(records,snap.campaigns)),digest=await rasterHash(blob);
    await writeTransaction('meta',async tx=>{
      const store=tx.objectStore('meta'),key='delivery:'+digest;
      if(!(await request(store.get('sent:'+digest)))&&!(await request(store.get(key))))store.put(writeStoredMedia({key,value:{digest,blob,revisions:Object.fromEntries(records.map(r=>[r.uid,r.revision]))}}));
      for(const r of records)store.put({key:'shared:'+r.uid,value:true});
    });
    teamStatus('Paquete guardado en la cola.');
  }finally{setBusy(false);}
  await retryTeamQueue();
}
async function retryTeamQueue(){
  if(!db||!teamPanel?.activeBook()||sending)return;
  if(navigator.locks)return navigator.locks.request(DB_NAME+':entrega',{ifAvailable:true},lock=>lock&&deliverPending());
  return deliverPending();
}
async function deliverPending(){
  if(sending)return;
  sending=true;
  try{
    const tx=db.transaction('meta','readonly');
    const queued=await request(tx.objectStore('meta').getAll(IDBKeyRange.bound('delivery:','delivery:\uffff')));
    if(!queued.length){teamStatus('Cola al día.');return;}
    if(!navigator.onLine){teamStatus(queued.length+' paquete(s) en espera de conexión.');return;}
    for(const {key,value} of queued){
      const current=await readAll();
      if(Object.entries(value.revisions||{}).some(([uid,revision])=>!current.some(r=>r.uid===uid&&r.revision===revision&&!r.field?.reserved))){
        await writeTransaction('meta',tx=>tx.objectStore('meta').delete(key));
        teamStatus('Envío cancelado porque cambió la reserva o se retiró una estación.');continue;
      }
      let upload=value;
      if(value.withdrawn&&!value.blob){
        const prepared=await withdrawalUpload(value);
        upload=await changeMeta(key,old=>old.blob?old:prepared);
      }
      const receipt=await teamPanel.sendCampaign(upload,async id=>{
        const entry=await changeMeta(key,old=>({...old,driveId:old.driveId||id}));return entry.driveId;
      });
      await writeTransaction('meta',tx=>{
        const store=tx.objectStore('meta');store.delete(key);
        if(!upload.withdrawn)store.put({key:'sent:'+upload.digest,value:receipt.file});
      });
      teamStatus('Drive confirmó el paquete '+receipt.file);
    }
  }catch(e){teamStatus(e.message+' Los envíos pendientes siguen en el cuaderno.');}
  finally{sending=false;}
}
// The field package writer uses ZIP32 stored entries without data descriptors.
async function packageFiles(blob){
  const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer),files=new Map();
  let at=0;
  while(at+30<=bytes.length && view.getUint32(at,true)===0x04034b50){
    const size=view.getUint32(at+18,true),nameLen=view.getUint16(at+26,true);
    const start=at+30+nameLen+view.getUint16(at+28,true),end=start+size;
    if(view.getUint16(at+8,true)!==0 || end>bytes.length)throw Error('Paquete geológico incompleto.');
    const name=new TextDecoder().decode(bytes.subarray(at+30,at+30+nameLen));
    if(files.has(name))throw Error('Archivo duplicado en la salida.');
    files.set(name,blob.slice(start,end));at=end;
  }
  if(!files.has('estaciones.geojson'))throw Error('Falta la capa de estaciones.');
  return files;
}
async function syncTeamMap(){
  const connection=teamPanel.campaignConnection(),folder=teamPanel.activeCampaign.id;
  await connection.open(folder);
  const list=[];let token='';
  do{
    const query=new URLSearchParams({q:"'"+folder+"' in parents and trashed = false and mimeType = 'application/zip'",
      fields:'nextPageToken,files(id,name,size,sha256Checksum,createdTime)',pageSize:'100',...(token?{pageToken:token}:{})});
    const data=await connection.data('https://www.googleapis.com/drive/v3/files?'+query);
    list.push(...data.files.filter(f=>/^estrato-geologia-(?:retiros-)?[a-f0-9]{64}\.zip$/.test(f.name)));token=data.nextPageToken;
  }while(token);
  const points=new Map();
  for(const file of list.sort((a,b)=>a.createdTime.localeCompare(b.createdTime))){
    const cached=await metaValue('team-file:'+file.id);
    let features=cached?.digest===file.sha256Checksum?cached.features:null;
    if(!features){
      const res=await connection.request('https://www.googleapis.com/drive/v3/files/'+file.id+'?alt=media');
      if(!res.ok)throw Error('No se pudo descargar el paquete del equipo.');
      const blob=await res.blob();
      if(await rasterHash(blob)!==file.sha256Checksum)throw Error('La descarga no coincide con el paquete.');
      const files=await packageFiles(blob),collection=JSON.parse(await files.get('estaciones.geojson').text());
      if(collection.features.length)validateGeoJSON(collection);
      features=collection.features.filter(f=>validUID(f.id)&&f.geometry?.type==='Point'&&f.properties?.reservada===false)
        .map(f=>({id:f.id,coords:f.geometry.coordinates,p:f.properties,photos:String(f.properties.nombres_fotos||'').split(';').filter(n=>files.has(n)).map(n=>files.get(n)),
          audio:files.get(f.properties.audio)||null}));
      if(files.has('retiros.json')){
        const entries=JSON.parse(await files.get('retiros.json').text());
        for(const [id,revision] of entries)if(validUID(id)&&Number.isSafeInteger(revision))features.push({id,p:{revision},withdrawn:true});
      }
      for(const feature of features){
        await Promise.all((feature.photos||[]).map(prepareStoredMedia));
        await prepareStoredMedia(feature.audio);
      }
      await changeMeta('team-file:'+file.id,()=>({digest:file.sha256Checksum,features}));
    }
    for(const feature of features){
      const previous=points.get(feature.id);
      const newer=!previous || feature.p.revision>previous.p.revision;
      const same=previous && feature.p.revision===previous.p.revision;
      if(newer || (same && (feature.withdrawn || !previous.withdrawn)))points.set(feature.id,feature);
    }
  }
  sharedPoints=[...points.values()].filter(f=>!f.withdrawn);
  const known=new Set(list.map(f=>'team-file:'+f.id));
  await writeTransaction('meta',async tx=>{
    const store=tx.objectStore('meta');
    for(const k of await request(store.getAllKeys()))if(String(k).startsWith('team-file:')&&!known.has(k))store.delete(k);
  });
  $('map-selected').replaceChildren();sharedMediaUrls.forEach(url=>URL.revokeObjectURL(url));sharedMediaUrls=[];
  const withdrawn=new Set([...points.values()].filter(f=>f.withdrawn).map(f=>f.id));
  await writeTransaction('meta',async tx=>{
    const store=tx.objectStore('meta');
    for(const row of await request(store.getAll())){
      if(!row.key.startsWith('team-file:'))continue;
      const kept=row.value.features.filter(f=>f.withdrawn||!withdrawn.has(f.id));
      if(kept.length!==row.value.features.length)store.put(writeStoredMedia({...row,value:{...row.value,features:kept}}));
    }
    store.put(writeStoredMedia({key:'team-map',value:sharedPoints}));
  });queueMap();
  if(sharedPoints.length)mapFit(sharedPoints.map(p=>p.coords));
  teamStatus(sharedPoints.length+' estaciones del equipo disponibles sin conexión.');switchTab('map');
}
function showSharedPoint(uid){
  const f=sharedPoints.find(f=>f.id===uid);if(!f)return;
  const card=$('map-selected');card.hidden=false;card.replaceChildren(element('h2',f.p.id+' · '+f.p.litologia),
    element('p',[f.p.equipo,f.p.observaciones,f.p.determinacion_revisada].filter(Boolean).join(' · ')));
  sharedMediaUrls.forEach(url=>URL.revokeObjectURL(url));sharedMediaUrls=[];
  for(const [tag,blob] of [...f.photos.map(b=>['img',b]),...(f.audio?[['audio',f.audio]]:[])]){
    const el=document.createElement(tag),url=URL.createObjectURL(blob);sharedMediaUrls.push(url);
    el.src=url;if(tag==='audio')el.controls=true;else el.alt='Fotografía de estación';card.append(el);
  }
}

let napoData;
function drawNapo(ctx,trace){
  if(!$('napo-reference').checked||!napoData)return;
  ctx.save();
  for(const line of napoData.lines){
    ctx.strokeStyle=line.kind==='road'?'#a16e51':'#59829d';
    ctx.lineWidth=1.5;ctx.beginPath();trace(line.points);ctx.stroke();
  }
  ctx.restore();
}
function drawTeamPoints(ctx,width,height){
  for(const f of sharedPoints){
    const [x,y]=mapProject(...f.coords);
    if(x<0||y<0||x>width||y>height)continue;
    ctx.fillStyle='#306f9a';ctx.fillRect(x-6,y-6,12,12);
    mapState.hits.push({x,y,id:'team:'+f.id});
  }
}
async function queueWithdrawal(store,uid,revision){
  if(!teamPanel?.activeBook() || !(await request(store.get('shared:'+uid))))return;
  store.put({key:'delivery:withdraw:'+uid+':'+revision,value:{withdrawn:[[uid,revision]]}});
  setTimeout(()=>retryTeamQueue(),200);
}
async function withdrawalUpload(value){
  const blob=await makeZIP([
    {name:'estaciones.geojson',blob:new Blob(['{"type":"FeatureCollection","features":[]}'])},
    {name:'retiros.json',blob:new Blob([JSON.stringify(value.withdrawn)])}
  ]);
  return {...value,blob:await prepareStoredMedia(blob),digest:await rasterHash(blob)};
}

function fieldReport(notes){
  if(!notes)return '';
  const section=document.createElement('section');
  appendFieldDetail(section,notes);
  return section.outerHTML;
}

async function queueWithdrawalIfReserved(meta,record,revision){
  if(record.field?.reserved)await queueWithdrawal(meta,record.uid,revision);
}
