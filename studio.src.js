import * as T from 'three';
import {planTransitions,decodeTransitions,includeInternal} from './early.mjs';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {STLLoader} from 'three/examples/jsm/loaders/STLLoader.js';
import {SVGLoader} from 'three/examples/jsm/loaders/SVGLoader.js';
import {OBJLoader} from 'three/examples/jsm/loaders/OBJLoader.js';
import {STLExporter} from 'three/examples/jsm/exporters/STLExporter.js';
import init from './local-manifold.mjs';
const {send,esc,switchTo,toast,plates,review}=window.desk;
const el=id=>document.getElementById(id), on=(id,fn)=>el(id).onclick=fn, validNum=v=>typeof v==='number'&&Number.isFinite(v), fmt=n=>Math.round(n*100)/100;
let engine,M,CS,scene,cam,controls,renderer,model,highlight,preview,view='monitor',ready=false,active=false,idx=0,items=[],error='',bounds,volume=0,meshGood=false;
const history=[],future=[],viewport=el('viewport'),axis=new T.Vector3(0,0,1);
const shapeIcons={
 Box:'M3 8 16 2 29 8 16 15Z M3 8V23L16 30 29 23V8 M16 15V30',
 Cylinder:'M5 8a11 5 0 1 0 22 0 11 5 0 1 0-22 0 M5 8V24a11 5 0 0 0 22 0V8',
 Sphere:'M2 16a14 14 0 1 0 28 0 14 14 0 1 0-28 0M2 16a14 5 0 1 0 28 0 14 5 0 1 0-28 0M16 2a6 14 0 1 1 0 28 6 14 0 1 1 0-28',
 Hex:'M2 10 9 4H23L30 10 23 16H9Z M2 10V22L9 28H23L30 22V10M9 16V28M23 16V28',
 Ring:'M2 12a14 8 0 1 0 28 0 14 8 0 1 0-28 0 M9 12a7 4 0 1 0 14 0 7 4 0 1 0-14 0 M2 12V21a14 8 0 0 0 28 0V12',
 Hole:'M3 12 16 5 29 12 16 20Z M3 12V20L16 28 29 20V12 M11 12a5 2.5 0 1 0 10 0 5 2.5 0 1 0-10 0 M16 20V28',
 Cone:'M3 23 16 2 29 23A13 6 0 1 1 3 23 M3 23a13 6 0 0 1 26 0',
 Sketch:'M3 24 8 7 19 3 29 17 21 28Z M8 7 21 28M19 3 3 24'
};
const types=Object.keys(shapeIcons).concat('Mesh');
const settings=[['layer','Layer (mm)',.2,.1,.28,.01],['walls','Wall loops',3,1,12],['infill','Infill %',15,0,100],['bed','Bed °C',55,40,65],['nozzle','Nozzle °C',215,190,230],['first','First layer °C',220,190,230],['top','Top layers',4,2,15],['bottom','Bottom layers',4,2,15],['outer','Outer mm/s',100,10,250],['inner','Inner mm/s',150,10,300]];
el('settingsGrid').innerHTML=settings.map(([k,l,v,min,max,step])=>`<label>${l}<input type="number" required id="opt_${k}" min="${min}" max="${max}" step="${step||1}" value="${v}"></label>`).join('');
el('accels').innerHTML=[['Normal printing',4500],['Outer wall',2550],['Inner wall',2550],['Bridge',500],['Sparse infill',500],['Internal solid infill',3500],['First layer',250],['First layer travel',500],['Top surface',500],['Travel',4500],['Accel to decel','Off']].map(([k,v])=>`<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');
function options(){
 const o={palette:window.materialPlan.get(),pattern:el('pattern').value.toLowerCase()};
 for(let [k] of settings)o[k]=+el('opt_'+k).value;
 for(let k of ['tree','support','brim'])o[k]=el(k).checked;
 return o;
}
function restoreOptions(o){
 window.materialPlan.restore(o?.palette);if(!o)return;
 for(let [k] of settings)if(validNum(o[k]))el('opt_'+k).value=o[k];
 for(let k of ['tree','support','brim'])if(k in o)el(k).checked=!!o[k];
 if(['gyroid','grid','honeycomb','rectilinear','cubic'].includes(o.pattern))el('pattern').value=o.pattern[0].toUpperCase()+o.pattern.slice(1);
}
function newPart(type,changes={}){
 let h=type==='Box'?12:24;
 return {type,name:type,cut:type==='Hole',w:type==='Box'?55:30,d:type==='Box'?36:30,h,x:0,y:0,z:0,rx:0,ry:0,rz:0,r:0,bore:16,path:'-20,-12 20,-12 20,0 0,18 -20,0',...changes}
}
function example(){
 el('partName').value='Mounting plate';
 items=[newPart('Box',{name:'Rounded base',w:100,d:62,h:6,r:8}),newPart('Ring',{name:'Raised collar',w:38,d:38,h:12,bore:24,z:5.9}),newPart('Hole',{name:'Center bore',w:24,d:24,h:22,z:-1})];
 for(let x of [-39,39])for(let y of [-20,20])items.push(newPart('Hole',{name:'Bolt hole '+(items.length-2),w:6.4,d:6.4,h:10,z:-1,x,y}));
 setSelection(0);
}
// Keep the primary index for the single-part tools. Additional picks are
// editor state only, restored by undo without changing the saved part format.
let peers=new Set(),rangeAnchor=0,outlines=[];
const picked=i=>idx===i||peers.has(i);
const selectedIds=()=>items.map((_,i)=>i).filter(picked);
function setSelection(primary,others=[],anchor=primary){
 idx=primary;rangeAnchor=anchor;
 peers=new Set(others.filter(i=>items[i]&&i!==idx))
}
const snapshot=()=>({version:1,name:el('partName').value,items,settings:options()});
const historyState=()=>({...snapshot(),idx,others:[...peers],rangeAnchor});
function withHistory(){history.push(historyState());if(history.length>55)history.shift();future.length=0}
function transact(next,i=idx,others=[],anchor=i){
 withHistory();items=next;setSelection(Math.min(Math.max(0,i),items.length-1),others,anchor);build();saveDraft()
}
function change(obj){if(idx<0)return;transact(items.map((s,n)=>n===idx?{...s,...obj}:s))}
function undo(from,to){if(!from.length)return;to.push(historyState());const state=from.pop();items=state.items;setSelection(state.idx,state.others,state.rangeAnchor);el('partName').value=state.name;restoreOptions(state.settings);build();saveDraft()}
let database;
function db(){
 if(!database)database=new Promise((ok,no)=>{let req=indexedDB.open('brutal-workbench',1);req.onupgradeneeded=()=>req.result.createObjectStore('drafts');req.onerror=no;req.onsuccess=()=>ok(req.result)});
 return database;
}
// Multi-plate document. Keep the active plate as a v1 design for older readers.
// Only inactive plates are serialized under book. Undo stacks stay in memory.
let decks=[{}],deckIndex=0,deckJob=null,deckRestoring=false;
function activeDeck(){return {...snapshot(),recipe:window.plateProfiles?.capture()??null}}
function collectDecks(){
 const entry=decks[deckIndex];entry.doc=activeDeck();entry.undo=[...history];entry.redo=[...future];entry.selected=idx;entry.peers=[...peers];
 return decks
}
function deckDocument(){
 const current=activeDeck(),others=decks.filter((_,i)=>i!==deckIndex).map(p=>p.doc);
 if(others.length||current.recipe)current.book={index:deckIndex,others};
 return current
}
const bookMessage=s=>el('bookMessage').textContent=s;
function tabTitle(){el('bookOpen').textContent=decks.length>1?'Plate '+(deckIndex+1)+' / '+decks.length:'Plates'}
function restoreDecks(doc,fromDraft=false){
 const book=doc?.book;
 if(!book){readDesign(doc);decks=[{}];deckIndex=0;tabTitle();return}
 if(!Array.isArray(book.others)||book.others.length>19||!Number.isInteger(book.index)||book.index<0||book.index>book.others.length)throw Error('Invalid plate list.');
 const {book:discard,...main}=doc;
 const list=[...book.others];list.splice(book.index,0,main);
 for(const p of list){
  validatedParts(p);
  if(p.book||!p.settings||typeof p.settings!=='object'||p.settings.palette?.colors&&!Array.isArray(p.settings.palette.colors))throw Error('Invalid plate in this project.');
  if(p.recipe)window.plateProfiles.validate(p.recipe)
 }
 decks=list.map(doc=>({doc}));deckIndex=book.index;readDesign(main);tabTitle();
 window.plateProfiles.apply(main.recipe)
}
function loadDeck(i,focus=true){
 const entry=decks[i];if(!entry)throw Error('Plate unavailable.');
 if(entry.doc.recipe)window.plateProfiles.validate(entry.doc.recipe);
 deckRestoring=true;
 try{
  readDesign(entry.doc);deckIndex=i;
  history.splice(0,history.length,...entry.undo||[]);future.splice(0,future.length,...entry.redo||[]);
  if(items[entry.selected])setSelection(entry.selected,entry.peers||[]);
  window.plateProfiles.apply(entry.doc.recipe);
  tabTitle();if(focus){frame('fit');edit(true)}
 }finally{deckRestoring=false}
}
function switchDeck(i){
 if(deckJob)return;
 try{collectDecks();loadDeck(i);saveDraft();el('plateBook').close()}catch(e){bookMessage(e.message)}
}
function addDeck(copy){
 if(deckJob)return;
 if(decks.length>=20)return bookMessage('This project already has 20 plates.');
 collectDecks();const doc=structuredClone(decks[deckIndex].doc);
 if(copy)doc.name=(doc.name.slice(0,38)+' · copy').slice(0,48);
 else{doc.items=[];doc.name='Plate '+(decks.length+1)}
 decks.push({doc});loadDeck(decks.length-1);saveDraft();showDecks()
}
function orderDeck(i,dir){
 if(deckJob)return;
 collectDecks();const focus=decks[deckIndex];
 const j=i+dir;if(!decks[j])return;
 [decks[i],decks[j]]=[decks[j],decks[i]];deckIndex=decks.indexOf(focus);tabTitle();saveDraft();showDecks()
}
function dropDeck(i){
 if(deckJob||decks.length===1)return;
 collectDecks();
 if(!confirm('Remove '+decks[i].doc.name+' from this project? This clears its plate history.'))return;
 const focus=decks[deckIndex];
 decks.splice(i,1);
 if(decks.includes(focus))deckIndex=decks.indexOf(focus);
 else loadDeck(Math.min(i,decks.length-1));
 tabTitle();saveDraft();showDecks()
}
function showDecks(){
 if(!ready||active||deckJob)return toast('Wait for the active slice to finish.');
 if(measuring)ruleMode(false);if(painting)endPainting();
 collectDecks();const list=el('bookList');list.replaceChildren();
 el('bookCount').textContent=decks.length+' / 20 plates';
 for(const [i,{doc}] of decks.entries()){
  const row=document.createElement('div');row.className='bookRow'+(i===deckIndex?' here':'');
  const recipe=doc.recipe,colors=doc.settings.palette?.colors||[],used=new Set(doc.items.filter(s=>!s.cut).flatMap(s=>[s.channel||0,...(s.paint||[]).map(b=>b.channel)]));
  row.innerHTML='<strong>'+String(i+1).padStart(2,'0')+'</strong><div><input maxlength="48" aria-label="Plate '+(i+1)+' name" value="'+esc(doc.name)+'"><div class="bookDots"></div><div class="muted"></div><div class="bookState"></div></div><div class="row"></div>';
  const input=row.querySelector('input');
  input.onchange=()=>{
   const name=input.value=input.value.trim()||'Plate '+(i+1);
   if(i===deckIndex)el('partName').value=name;
   decks[i].doc.name=name;saveDraft()
  };
  for(const k of used){const dot=document.createElement('i');dot.style.backgroundColor=colors[k]?.color||'gray';row.querySelector('.bookDots').append(dot)}
  row.querySelector('.muted').textContent=doc.items.length+(doc.items.length===1?' part  ·  ':' parts  ·  ')+(recipe?recipe.label+'  /  '+recipe.processLabel:'Basic AD5X  /  '+(doc.settings.layer??'0.2')+' mm');
  function button(id,label,fn,disabled=false){const b=document.createElement('button');b.textContent=label;b.dataset.deck=id;b.onclick=fn;b.disabled=disabled;row.lastElementChild.append(b)}
  const mark=document.createElement('input');mark.type='checkbox';mark.className='bookMark';mark.setAttribute('aria-label','Include plate '+(i+1)+' in selected slices');mark.title='Include in selected slices';mark.checked=!!decks[i].pickedForSlice;
  mark.onchange=()=>{decks[i].pickedForSlice=mark.checked;refreshChecked()};
  row.querySelector('strong').append(mark);
  button('up','↑',()=>orderDeck(i,-1),!i);button('down','↓',()=>orderDeck(i,1),i===decks.length-1);
  button('select',i===deckIndex?'Editing':'Edit',()=>switchDeck(i),i===deckIndex);
  button('delete','Remove',()=>dropDeck(i),decks.length===1);
  list.append(row)
 }
 refreshChecked();const blank=decks.some(p=>!p.doc.items.length);
 el('bookSlice').disabled=blank;bookMessage(blank?'Fill or remove blank plates before slicing all.':'Each completed slice stays in Queue, even if a later plate fails.');
 if(!el('plateBook').open)el('plateBook').showModal()
}
on('bookOpen',showDecks);on('bookDone',()=>el('plateBook').close());
on('bookAdd',()=>addDeck(false));on('bookClone',()=>addDeck(true));
function deckEvent(m){
 if(!deckJob)return false;
 if(m.type==='sliceStage')bookMessage(deckJob.prefix+m.text);
 if(m.type==='slicing'&&m.active){deckJob.id=m.id;if(deckJob.stop)send('cancelLocal',{id:m.id})}
 if(m.type==='sliced'||m.type==='designError'||m.type==='slicing'&&m.stopped){
  const pending=deckJob.finish;deckJob.finish=null;
  if(pending)pending(m);return true
 }
 return false
}
el('plateBook').oncancel=e=>{if(deckJob)e.preventDefault()};
on('bookStop',()=>{
 if(!deckJob)return;
 deckJob.stop=true;if(deckJob.id)send('cancelLocal',{id:deckJob.id});
 el('bookStop').disabled=true;bookMessage('Stopping local slices…')
});
function waitProfile(){
 return new Promise((ok,no)=>{
  const start=performance.now();
  function tick(){
   if(deckJob.stop)return no(Error('Stopped.'));
   if(!active&&(!window.boundPrinter||window.plateProfiles.canRun()))return ok();
   if(performance.now()-start>20000)return no(Error('Profile did not load. Check the installed presets.'));
   setTimeout(tick,45)
  }
  tick()
 })
}
function refreshChecked(){
 const selected=decks.filter(e=>e.pickedForSlice);
 el('bookPicked').hidden=!!deckJob||!selected.length;
 el('bookPicked').classList.add('primary');el('bookSlice').classList.toggle('primary',!selected.length);
 el('bookPicked').textContent='Slice selected ('+selected.length+')';
 el('bookPicked').disabled=selected.some(e=>!e.doc.items.length)
}
on('bookPicked',()=>sliceDecks(true));
on('bookSlice',()=>sliceDecks(false));
async function sliceDecks(checked){

 if(deckJob||active)return;
 collectDecks();
 const ids=decks.map((d,i)=>!checked||d.pickedForSlice?i:-1).filter(n=>n>=0);
 if(!ids.length)return;
 const start=deckIndex,box=el('plateBook'),list=el('bookList');
 deckJob={stop:false,prefix:''};box.classList.add('busy');box.querySelector('.bookMain').inert=true;
 el('bookDone').disabled=true;el('bookStop').hidden=false;el('bookStop').disabled=false;el('bookSlice').hidden=el('bookPicked').hidden=true;
 let completed=0;
 try{
  for(const x of list.querySelectorAll('.bookState'))x.textContent='';
  for(const i of ids){
   deckJob.id='';deckJob.prefix='Plate '+(i+1)+' · '+(completed+1)+' of '+ids.length+'  ·  ';
   const row=list.children[i];row.querySelector('.bookState').textContent='Preparing';row.scrollIntoView({block:'nearest'});
   bookMessage(deckJob.prefix+'Preparing');loadDeck(i,false);
   if(!meshGood)throw Error(error||'Place the model on the bed first.');
   await waitProfile();
   const message=await new Promise((resolve,reject)=>{
    deckJob.finish=resolve;
    if(window.boundPrinter){window.plateProfiles.run();return}
    if(needsProfile())throw Error('Apply the correct printer profile to this multicolor or custom nozzle plate first.');
    if(settings.some(([k])=>!el('opt_'+k).checkValidity()))throw Error('Check the basic slice settings.');
    send('modelSlice',{stl:stl(true),settings:options(),name:el('partName').value})
   });
   if(message.type!=='sliced')throw Error(message.stopped?'Stopped.':message.text||'Could not slice.');
   completed++;row.querySelector('.bookState').textContent=message.single?'In Queue · 0 switches':'In Queue';
   if(deckJob.stop)throw Error('Stopped.')
  }
  bookMessage(completed+' plates sliced. Open Queue to preview them. No prints started.')
 }catch(e){
  const reason=deckJob.stop?'Stopped.':e.message;
  if(list.children[ids[completed]])list.children[ids[completed]].querySelector('.bookState').textContent=reason;
  bookMessage(deckJob.prefix+reason+'  '+completed+' completed.')
 }finally{
  try{loadDeck(start);saveDraft()}catch(e){bookMessage(e.message)}
  deckJob=null;box.classList.remove('busy');box.querySelector('.bookMain').inert=false;
  el('bookDone').disabled=false;el('bookStop').hidden=true;el('bookSlice').hidden=false;refreshChecked()
 }
}


async function saveDraft(){
 if(deckRestoring||deckJob)return;
 try{let record=deckDocument(),store=(await db()).transaction('drafts','readwrite');store.objectStore('drafts').put(record,'current');store.oncomplete=()=>el('draft').textContent='Saved locally';store.onerror=()=>el('draft').textContent='Use Save design'}
 catch{el('draft').textContent='Use Save design'}
}
async function loadDraft(){return new Promise(async(ok)=>{try{let req=(await db()).transaction('drafts').objectStore('drafts').get('current');req.onsuccess=()=>ok(req.result);req.onerror=()=>ok(null)}catch{ok(null)}})}
const versions=el('versions');

function backupOld(reason){
 if(!ready||!items.length&&decks.length===1)return Promise.resolve(false);
 const value={doc:deckDocument(),time:Date.now(),reason};
 return new Promise((resolve,reject)=>{
  db().then(database=>{
   const t=database.transaction('drafts','readwrite'),d=t.objectStore('drafts');
   const key='backup-'+value.time+'-'+crypto.randomUUID();
   const q=d.getAllKeys();
   q.onsuccess=()=>{
    const keys=q.result.filter(k=>String(k).startsWith('backup-')).sort().reverse();
    for(const stale of keys.slice(5))d.delete(stale);
    d.put(value,key)
   };
   t.oncomplete=()=>{resolve(true)};t.onabort=()=>reject(t.error)
  }).catch(reject)
 }).catch(()=>{toast('Recovery copy unavailable. Use Save design to keep a separate file.');return false})
}
async function showBackups(){
 try{
  const database=await db();
  const rows=await new Promise((ok,no)=>{
   const q=database.transaction('drafts').objectStore('drafts').getAll(IDBKeyRange.bound('backup-','backup-\uffff'));
   q.onsuccess=()=>ok(q.result.reverse());q.onerror=()=>no(q.error)
  });
  const list=el('backupList');list.replaceChildren();
  if(!rows.length)list.textContent='No recovery copies yet.';
  for(const r of rows){
   const row=document.createElement('div');row.className='backupRow';
   row.innerHTML='<div class="grow clip"><b>'+esc(r.doc.name||'Untitled')+'</b><div class="muted">'+esc(new Date(r.time).toLocaleString())+' · '+esc(r.reason)+' · '+r.doc.items.length+' parts'+(r.doc.book?.others.length?' · '+(r.doc.book.others.length+1)+' plates':'')+'</div></div><button>Restore</button>';
   row.querySelector('button').onclick=()=>{
    if(r.doc.book?.others?.length){
     if(!confirm('Restore the complete multi-plate project? A copy of your current project will be kept in Recovery.'))return;
     backupOld('Before restore').then(ok=>{
      if(!ok&&(items.length||decks.length>1))return;
      try{restoreDecks(r.doc);history.length=future.length=0;versions.close();edit(true);build();frame();saveDraft();toast('Restored '+decks.length+' plates. The previous project is in Recovery.')}catch(e){toast(e.message)}
     });return
    }
    backupOld('Before restore');
    withHistory();readDesign(r.doc);versions.close();edit(true);build();frame();saveDraft();toast('Restored '+r.doc.name+'. Ctrl+Z reverses the restore.')
   };
   list.append(row)
  }
  el('checkpoint').disabled=!items.length&&decks.length===1;
  if(!versions.open)versions.showModal()
 }catch{toast('Could not open local recovery. Use Open / import for saved files.')}
}
on('openVersions',showBackups);
on('closeVersions',()=>versions.close());
on('checkpoint',async()=>{el('checkpoint').disabled=true;if(await backupOld('Manual copy'))await showBackups();el('checkpoint').disabled=!items.length&&decks.length===1});


function validatedParts(obj){
 if(obj?.version!==1||!Array.isArray(obj.items)||obj.items.length>200)throw Error('Invalid design file.');
 let next=obj.items.map(s=>{
  if(!types.includes(s.type)||!['w','d','h','x','y','z','rx','ry','rz','r','bore'].every(k=>validNum(s[k])&&Math.abs(s[k])<5001)||Math.min(s.w,s.d,s.h)<0.01||typeof s.name!=='string'||typeof s.path!=='string'||s.path.length>4000)throw Error('Invalid feature in design.');
  if(s.type==='Mesh'&&(typeof s.mesh!=='string'||s.mesh.length>92000000))throw Error('Invalid mesh.');
  if(s.points&&(!Array.isArray(s.points)||s.points.length<3||s.points.length>12000||!s.points.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(v=>validNum(v)&&Math.abs(v)<=500))||!Number.isInteger(s.smooth)||s.smooth<0||s.smooth>6))throw Error('Invalid sketch data.');
  if(s.drill===true&&(s.rx!==0||s.ry<0||s.ry>180||s.faceY!=null&&(!validNum(s.faceY)||!validNum(s.faceZ))))throw Error('Invalid hole direction.');
  if(s.thread){threadSpec(s);if(!validNum(s.thread.original)||s.thread.original<=0||s.thread.original>5000)throw Error('Invalid original thread diameter.')}
  if(s.paint!=null&&!validPaint(s.paint))throw Error("Invalid paint data.");
  return {...s,channel:Number.isInteger(s.channel)&&s.channel>=0&&s.channel<24?s.channel:0,cut:!!s.cut}
 });
 return next
}
function readDesign(obj){
 items=validatedParts(obj);setSelection(items.length?0:-1);el('partName').value=String(obj.name||'Part').slice(0,48);restoreOptions(obj.settings);
}
function encode(arr){let parts=[];for(let i=0;i<arr.length;i+=24000)parts.push(String.fromCharCode(...arr.subarray(i,i+24000)));return btoa(parts.join(''))}
function decode(txt){const bin=atob(txt);const data=new Uint8Array(bin.length);for(let i=0;i<data.length;i++)data[i]=bin.charCodeAt(i);return data}
const menu=el('partMenu'),moveHint=el('moveHint'),handles=el('handles');
let targets=[],action=null,press=null,clipboardPart=null;
const moveModes=el('moveModes'),solidBox=new T.Box3();
const holePart=s=>s?.cut&&(s.type==='Hole'||s.type==='Cylinder');
const drilled=s=>holePart(s)&&s.drill===true;
const rad=Math.PI/180;
const precision=n=>Math.round(n*1e6)/1e6;
function normalAngles(n){
 const d=n.clone().normalize().negate();
 return {rx:0,ry:precision(Math.acos(T.MathUtils.clamp(d.z,-1,1))/rad),rz:Math.hypot(d.x,d.y)<1e-7?0:precision(Math.atan2(d.y,d.x)/rad)}
}
function onFace(hit){
 const p=hit.point,rot=normalAngles(hit.face.normal);
 return {x:precision(p.x),y:precision(p.y),z:precision(p.z),drill:true,blind:false,...rot,faceY:rot.ry,faceZ:rot.rz}
}
function drillHere(hit){
 if(items.length>=200)return toast('This editor supports 200 features.');
 const s=newPart('Hole',{name:'Hole '+(1+items.filter(s=>s.type==='Hole').length),w:6,d:6,h:10,...onFace(hit)});
 edit(true);transact([...items,s],items.length)
}
// The bore pivots at the picked surface point. Project the full solid bounds
// onto its axis so each end clears the material even for a slanted cut.
function bore(s){
 const entry=new T.Vector3(s.x,s.y,s.z);
 const dir=axis.clone().applyEuler(new T.Euler(0,s.ry*rad,s.rz*rad,'ZYX')).normalize();
 let low=-.05,high=s.h;
 if(s.blind&&validNum(s.faceY)){
  const inward=axis.clone().applyEuler(new T.Euler(0,s.faceY*rad,s.faceZ*rad,'ZYX'));
  const cos=inward.dot(dir);
  if(cos>.01)low-=Math.min(500,s.w*.5*Math.sqrt(Math.max(0,1-cos*cos))/cos)
 }
 if(!s.blind&&!solidBox.isEmpty()){
  const extent=solidBox.getSize(new T.Vector3()).multiplyScalar(.5);
  const span=extent.x*Math.abs(dir.x)+extent.y*Math.abs(dir.y)+extent.z*Math.abs(dir.z);
  const mid=solidBox.getCenter(new T.Vector3()).sub(entry).dot(dir);
  low=mid-span-1;high=mid+span+1
 }
 return {entry,dir,center:entry.clone().addScaledVector(dir,(low+high)/2),length:high-low,low,high}
}
function switchDirection(dir){
 const s=items[idx];
 if(!holePart(s))return;
 const pivot=targets[idx]?.geometry.boundingBox.getCenter(new T.Vector3())||new T.Vector3(s.x,s.y,s.z);
 const setup=drilled(s)?{}:{drill:true,blind:false,x:fmt(pivot.x),y:fmt(pivot.y),z:fmt(pivot.z)};
 const rot=dir==='face'?{ry:s.faceY,rz:s.faceZ}:dir==='x'?{ry:90,rz:s.faceZ===180||s.faceZ===-180?180:0}:dir==='y'?{ry:90,rz:s.faceZ===-90?-90:90}:{ry:180,rz:0};
 change({...setup,rx:0,...rot})
}
function solidInstead(){
 const s=items[idx];
 if(!drilled(s))return change({cut:false});
 const b=bore(s);
 change({cut:false,drill:false,x:b.center.x,y:b.center.y,z:targets[idx]?.geometry.boundingBox.min.z??s.z,h:b.length})
}
function holePanel(s){
 const active=drilled(s),face=active&&validNum(s.faceY);
 const angle=(id,title,val,min,max)=>'<label>'+title+'<input id="'+id+'" type="number" min="'+min+'" max="'+max+'" step="any" required value="'+fmt(val)+'"></label>';
 return '<div class="drillBox"><button id="snapHole">Place on face</button>'+
 '<h3>Hole direction</h3><div class="axisChoice">'+
 [['x','X','Left to right'],['y','Y','Front to back'],['z','Z','Vertical'],['face','Face','Perpendicular to the picked face']].map(([k,label,title])=>'<button data-axis="'+k+'" title="'+title+'" '+(k==='face'&&!face?'disabled':'')+'>'+label+'</button>').join('')+'</div>'+
 (active?'<label><input type="checkbox" id="fullBore" '+(s.blind?'':'checked')+'>Through all solids</label><div class="dimensions">'+angle('heading','Heading °',s.rz,-360,360)+angle('slope','Slope °',90-s.ry,-90,90)+'</div><div class="axisHelp">Slope 0° is horizontal. Positive angles go up, negative angles go down.</div>':'<div class="axisHelp">Pick a face to aim inward, or choose an axis for a through hole.</div>')+'</div>'
}
function connectHole(s){
 on('snapHole',()=>begin('move',null));
 for(const b of el('props').querySelectorAll('[data-axis]'))b.onclick=()=>switchDirection(b.dataset.axis);
 if(!drilled(s))return;
 for(const id of ['slope','heading']){
  const node=el(id);
  node.onkeydown=e=>{if(e.key==='Enter')node.blur()};
  node.onchange=()=>{
   if(!node.reportValidity()){node.value=fmt(id==='slope'?90-s.ry:s.rz);return}
   change(id==='slope'?{ry:90-Number(node.value)}:{rz:Number(node.value)})
  }
 }
 el('fullBore').onchange=e=>change({blind:!e.target.checked})
}
function disposeGuide(a){
 if(!a.guide)return;
 scene.remove(a.guide);a.guide.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()});a.guide=null
}
function showBore(a,s){
 if(!a.guide){
  const group=a.guide=new T.Group();
  const tube=new T.Mesh(new T.CylinderGeometry(.5,.5,1,64),new T.MeshBasicMaterial({color:0x42caff,transparent:true,opacity:.34,depthTest:false,depthWrite:false}));
  const mark=new T.Mesh(new T.RingGeometry(.465,.51,64),new T.MeshBasicMaterial({color:0xd6faff,depthTest:false,depthWrite:false,side:T.DoubleSide,transparent:true}));
  const line=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0,0,-.5),new T.Vector3(0,0,.5)]),new T.LineBasicMaterial({color:0xe6ffff,transparent:true,depthTest:false,depthWrite:false}));
  const dot=new T.Mesh(new T.SphereGeometry(.35,12,8),new T.MeshBasicMaterial({color:0xffffff,depthTest:false,transparent:true}));
  tube.renderOrder=4;line.renderOrder=5;mark.renderOrder=6;dot.renderOrder=7;
  group.add(tube,mark,line,dot);scene.add(group)
 }
 const [tube,mark,line,dot]=a.guide.children;
 const {entry,dir,center,length}=bore(s);
 const size=s.thread?threadSpec(s).major*2:s.w;
 a.guide.visible=true;
 tube.scale.set(size,length,size);tube.position.copy(center);tube.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir);
 mark.position.copy(entry);mark.quaternion.setFromUnitVectors(axis,dir);mark.scale.setScalar(size);
 dot.position.copy(entry);line.position.copy(center);line.scale.z=length+6;line.quaternion.copy(mark.quaternion)
}
function setMode(mode){
 const a=action;if(!a||a.kind!=='move')return;
 a.mode=mode;a.values={};a.valid=false;
 moveHint.lastElementChild.textContent='Click to place · Esc to cancel';
 for(const b of moveModes.children){b.hidden=b.dataset.mode==='face'&&(a.group||!holePart(a.s)||!a.rest);b.classList.toggle('selected',b.dataset.mode===mode)}
 a.obj.visible=mode!=='face';if(highlight)highlight.visible=a.obj.visible;
 if(a.guide)a.guide.visible=false;
 updatePreview();
 moveHint.querySelector('span').textContent=({face:'Point at a top, side or sloped face',xy:'Move across the bed',xz:'Move left or right and up or down',yz:'Move front or back and up or down',z:'Move up or down only'})[mode];
}
for(const button of moveModes.children)button.onclick=()=>setMode(button.dataset.mode);
function movePoint(a,e){
 const ray=cast(e.clientX,e.clientY).ray,anchor=a.start;
 let n=new T.Vector3(0,0,1);
 if(a.mode==='xz')n.set(0,1,0);
 if(a.mode==='yz')n.set(1,0,0);
 if(a.mode==='z'){
  n.copy(cam.position).sub(anchor);n.z=0;
  if(n.lengthSq()<.001)return null;
  n.normalize()
 }
 const p=ray.intersectPlane(new T.Plane().setFromNormalAndCoplanarPoint(n,anchor),new T.Vector3());
 if(!p||Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>500)return null;
 if(a.mode==='z'){p.x=anchor.x;p.y=anchor.y}
 return p
}


// Single-start, 60 degree truncated V. Distances are in millimeters.
// Each column tracks four profile corners per pitch as they wind around Z.
// Wrap the final angular sector one pitch higher to close the helix.
const metricPairs=[[3,.5],[4,.7],[5,.8],[6,1],[8,1.25],[10,1.5],[12,1.75],[14,2],[16,2],[18,2.5],[20,2.5],[22,2.5],[24,3],[27,3],[30,3.5]];
const threadable=s=>s.type==='Hole'||s.type==='Cylinder'||s.type==='Ring'&&!s.cut;
const female=s=>s.type==='Ring'||s.cut;
const nominal=s=>s.type==='Ring'?s.bore:s.w;
const hexNut=s=>s.type==='Ring'&&s.hexNut===true;
const flatRatio=Math.sqrt(3)/2;
const outerWidth=s=>hexNut(s)?s.w*flatRatio:s.w;
const minWidth=s=>s.type==='Ring'?(s.bore+2*(s.thread?.gap||0)+.1)/(hexNut(s)?flatRatio:1):.1;
function threadSpec(s){
 const {pitch,gap,hand}=s.thread,diameter=nominal(s);
 if(!threadable(s)||!validNum(diameter)||diameter<2||diameter>220||!validNum(pitch)||pitch<.4||pitch>16||!validNum(gap)||gap<0||gap>2||!['left','right'].includes(hand))throw Error('Check the thread size, pitch, clearance and direction.');
 const depth=5*Math.sqrt(3)/16*pitch;
 const major=diameter/2+(female(s)?gap:-gap),minor=major-depth;
 if(minor<.45)throw Error('Choose a larger diameter or a smaller pitch.');
 if(gap>=depth)throw Error('Reduce clearance below the thread depth of '+fmt(depth)+' mm.');
 if(s.type==='Ring'&&major>=outerWidth(s)/2-.001)throw Error('The thread would break through the wall. Increase the outside width.');
 return {pitch,gap,hand,major,minor,depth}
}
const phaseCorners=[0,.125,.4375,.6875];
function threadLevel(f){
 f-=Math.floor(f);
 return f<=.125?1:f<.4375?(.4375-f)/.3125:f<=.6875?0:(f-.6875)/.3125
}
function threadLayout(s,length){
 const spec=threadSpec(s),{major,pitch}=spec;
 const n=Math.min(160,Math.max(64,Math.ceil(Math.PI*major/0.55)*2));
 const count=Math.ceil(length/pitch);
 if(count*n>32000)throw Error('This thread is too long for the selected pitch. Reduce depth or increase pitch.');
 return {...spec,n,count}
}
// Both the live drag and the solid use a helix measured from the base in mm.
function threadMesh(s,length,offset,preview=false){
 const {pitch,major,minor,depth,n:resolution,count}=threadLayout(s,length);
 const n=preview&&hexNut(s)?6*Math.ceil(resolution/6):resolution;
 const ring=preview&&s.type==='Ring',outerLo=[],outerHi=[];
 const tip=preview&&!female(s)&&length>pitch*1.5?minor+.04*depth:Infinity;
 const pos=[],tri=[],cols=[],bottom=[],top=[],angleBias=.347/n;
 const index=(x,y,z)=>{pos.push(x,y,z);return pos.length/3-1};
 const face=(a,b,c)=>{if(a!==b&&b!==c&&c!==a)tri.push(a,b,c)};
 const phase=offset/pitch-Math.floor(offset/pitch);
 const z0=-length/2,z1=length/2;
 for(let j=0;j<n;j++){
  const theta=j/n,cos=Math.cos(theta*Math.PI*2),sin=Math.sin(theta*Math.PI*2);
  const at=(r,z)=>{r=Math.min(r,tip+(z1-z));return index(cos*r,sin*r,z)};
  if(ring){
   // Sample all six flat faces even when the helix resolution is not a multiple of six.
   const radius=hexNut(s)?outerWidth(s)/2/Math.cos((theta*6%1-.5)*Math.PI/3):s.w/2;
   outerLo.push(at(radius,z0));outerHi.push(at(radius,z1))
  }
  const start=phase-theta-angleBias;
  const b=bottom[j]=at(minor+depth*threadLevel(start),z0);
  const t=top[j]=at(minor+depth*threadLevel(start+length/pitch),z1);
  const col=cols[j]=[];
  for(let k=-8;k<=(count+4)*4;k++){
   const corner=(k+8)%4;
   const z=(Math.floor(k/4)+phaseCorners[corner]-start)*pitch;
   col[k+8]=z<.00001?b:z>length-.00001?t:at(corner<2?major:minor,z+z0)
  }
 }
 const lo=index(0,0,z0),hi=index(0,0,z1);
 for(let j=0;j<n;j++){
  const next=(j+1)%n,a=cols[j],b=cols[next],shift=next?0:4;
  if(ring){
   const l=outerLo[j],r=outerLo[next],u=outerHi[j],v=outerHi[next];
   face(l,r,v);face(l,v,u);
   face(l,bottom[j],bottom[next]);face(l,bottom[next],r);
   face(u,v,top[next]);face(u,top[next],top[j])
  }else{face(lo,bottom[next],bottom[j]);face(hi,top[j],top[next])}
  for(let k=0;k<a.length-5;k++){
   const p=a[k],q=b[k+shift],r=b[k+shift+1],t=a[k+1];
   if(ring){face(p,r,q);face(p,t,r)}else{face(p,q,r);face(p,r,t)}
  }
 }
 return {numProp:3,vertProperties:new Float32Array(pos),triVerts:new Uint32Array(tri)}
}
function helicalTool(s,length,offset,keep){
 const {pitch,hand,minor,depth,n}=threadLayout(s,length);
 const mesh=new engine.Mesh(threadMesh(s,length,offset));
 let tool=keep(M.ofMesh(mesh));
 if(hand==='left')tool=keep(tool.mirror([0,1,0]));
 // Taper the exposed end of a post to help the mating threads engage.
 if(!female(s)&&length>pitch*1.5){
  const tip=minor+.04*depth;
  const taper=keep(M.cylinder(length,tip+length,tip,n,true));
  tool=keep(M.intersection([tool,taper]))
 }
 return tool
}
function threadSpan(s){
 const turns=fmt(s.h/s.thread.pitch);
 return s.thread.pitch+' mm pitch · '+turns+(turns===1?' turn':' turns')
}
function liveThread(s){
 // Keep the exact helical profile. The final boolean cuts the lead-in on release.
 if(s.type==='Ring')threadLayout(s,s.h+.2);
 const m=threadMesh(s,s.h,0,true),g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(m.vertProperties,3));
 g.setIndex(new T.BufferAttribute(m.triVerts,1));
 const x=s.flipx?-1:1,z=s.flipz?-1:1,y=x*z*(s.thread.hand==='left'?-1:1);
 g.scale(x,y,z);g.rotateZ(s.rz*rad);g.translate(s.x,s.y,s.z+s.h/2);
 g.computeBoundingBox();
 return g
}
const threadDialog=el('threads');
function setDiameter(s,d){return s.type==='Ring'?{bore:d}:{w:d,d}}
function threadLabel(s){
 const d=nominal(s),{pitch,hand}=s.thread;
 return (metricPairs.some(([a,p])=>a===d&&pitch===p)?'M':'Ø')+fmt(d)+' × '+fmt(pitch)+' · '+(hand==='left'?'LH':'RH')
}
function defaultPitch(d){return metricPairs.find(([a])=>a===d)?.[1]??(d>=12?2:d>=7?1.25:d>=4 ? .8:.5)}
function readThread(){
 const s=items[idx],d=Number(el('threadDiameter').value);
 for(const id of ['threadDiameter','threadPitch','threadGap']){
  if(!el(id).validity.valid)throw Error('Use values within the indicated range for '+el(id).parentElement.firstChild.textContent.split(' ·')[0].toLowerCase()+'.')
 }
 return {...s,...setDiameter(s,d),thread:{pitch:+el('threadPitch').value,hand:el('threadHand').value,gap:+el('threadGap').value,original:s.thread?.original??nominal(s)}}
}
function previewThread(){
 const warn=el('threadWarn'),apply=el('threadApply'),plot=el('threadPlot');
 try{
  const s=readThread(),{major,minor,pitch,depth,gap}=threadSpec(s);
  const length=drilled(s)?bore(s).length:s.h;
  if(length/pitch>500)throw Error('Choose a coarser pitch or reduce the depth.');
  const inside=female(s),px=74,h=px*depth/pitch;
  let line='';
  for(let i=0;i<=88;i++){
   const z=i/16,r=threadLevel(z);
   line+=(i?'L':'M')+(16+z*px)+' '+(inside?30+h*r:76-h*r)
  }
  const edge=inside?9:94;
  plot.innerHTML='<path d="'+line+' L423 '+edge+' H16 Z" fill="#ffa46426"/><path d="'+line+'" fill="none" stroke="#ffa464" stroke-width="2" stroke-linejoin="round"/>'+
    '<path d="M16 22V14 M16 18H90 M90 22V14" fill="none" stroke="#afcfeb"/><text x="102" y="22" fill="#c2d9eb" font-size="13">Pitch '+pitch+' mm</text>';
  el('threadMin').textContent='Minor Ø '+fmt(minor*2)+' mm';
  el('threadMax').textContent='Major Ø '+fmt(major*2)+' mm';
  const messages=[];
  if(pitch<6*+el('opt_layer').value)messages.push('Fine pitch for this layer height. Try thinner layers or a coarser pitch.');
  if(gap>=depth*.55)messages.push('Little overlap remains between the threads. Try less clearance.');
  if(length<2*pitch)messages.push('The feature spans fewer than two turns.');
  if(s.type==='Ring'&&outerWidth(s)/2-major<1.2)messages.push('Check the thin wall around the bore.');
  if(Math.abs(nominal(items[idx])-nominal(s))>.001)messages.push('Nominal diameter will change from '+fmt(nominal(items[idx]))+' to '+fmt(nominal(s))+' mm.');
  if(s.type==='Ring')messages.push('Another cut through this ring may remove the threads.');
  warn.textContent=messages.join(' ');apply.disabled=false;
  return s
 }catch(err){apply.disabled=true;warn.textContent=err.message;plot.replaceChildren();el('threadMin').textContent=el('threadMax').textContent=''}
}
function openThreads(){
 const s=items[idx];if(!s||!threadable(s))return;
 hideMenu();finish();const inside=female(s);
 el('threadKind').textContent=(inside?'INTERNAL':'EXTERNAL')+' · '+s.name;
 el('threadTitle').textContent=s.thread?'Edit threads':'Add threads';
 el('threadNotes').textContent=(inside?'Clearance widens the hole on each side.':'Clearance reduces the post radius. The exposed end tapers for easier starting.')+' Match diameter, pitch and direction. For a printed pair, start with clearance on the hole only. Test the fit before printing the full part.';
 el('threadRemove').hidden=!s.thread;
 const d=nominal(s),p=s.thread?.pitch??defaultPitch(d),preset=el('threadPreset');
 el('threadDiameter').value=d;el('threadPitch').value=p;
 el('threadGap').value=s.thread?.gap??(inside ? .2:0);
 el('threadHand').value=s.thread?.hand||'right';
 const option=([d,p],prefix)=>'<option value="'+d+','+p+'">'+prefix+d+' × '+p+' mm</option>';
 preset.innerHTML='<option value="">Custom</option><optgroup label="Coarse for printed pairs">'+[[8,1.5],[10,2],[12,2],[16,2.5],[20,3],[24,4]].map(a=>option(a,'Printed · Ø')).join('')+'</optgroup><optgroup label="Metric coarse">'+metricPairs.map(a=>option(a,'M')).join('')+'</optgroup>';
 preset.value=[...preset.options].some(o=>o.value===d+','+p)?d+','+p:'';
 previewThread();threadDialog.showModal()
}
el('threadPreset').onchange=e=>{
 if(e.target.value){const [d,p]=e.target.value.split(',');el('threadDiameter').value=d;el('threadPitch').value=p}
 previewThread()
};
for(const id of ['threadDiameter','threadPitch','threadGap','threadHand']){
 el(id).oninput=()=>{if(id==='threadDiameter'||id==='threadPitch')el('threadPreset').value='';previewThread()}
}
on('threadCancel',()=>threadDialog.close());on('threadClose',()=>threadDialog.close());
on('threadApply',()=>{
 const next=previewThread();if(!next)return;
 threadDialog.close();change(next)
});
on('threadRemove',()=>{
 const s=items[idx];if(!s.thread)return;
 threadDialog.close();change({...setDiameter(s,s.thread.original),thread:null})
});
function addMate(roundNut=false){
 const s=items[idx];if(!s?.thread||!bounds)return;
 if(items.length>=200)return toast('This editor supports 200 features.');
 const d=nominal(s),{pitch,hand,gap}=s.thread;
 const post=female(s),diam=post?d:fmt(d+Math.max(6,4*pitch)),height=fmt(Math.max(post?12:6,pitch*(post?8:4)));
 const hex=!post&&!roundNut,width=hex?diam/flatRatio:diam;
 const pad=width/2+4;
 let x=0,y=0;
 if(width>Math.min(...dims().slice(0,2)))return toast('This matching part is wider than the bed.');
 const mateFits=(x,y)=>fitsBedBox({x:-width/2,y:-width/2},{x:width/2,y:width/2},x,y);
 if(mateFits(bounds.max.x+pad,0))x=fmt(bounds.max.x+pad);
 else if(mateFits(bounds.min.x-pad,0))x=fmt(bounds.min.x-pad);
 else if(mateFits(0,bounds.max.y+pad))y=fmt(bounds.max.y+pad);
 else if(mateFits(0,bounds.min.y-pad))y=fmt(bounds.min.y-pad);
 else return toast('Leave more space along one edge of the bed for the matching part.');
 const label=post?'Matching post':hex?'Hex nut':'Round nut';
 const mate=newPart(post?'Cylinder':'Ring',{name:label,w:width,d:width,h:height,bore:d,x,y,...(hex?{hexNut:true}:{}),
  thread:{pitch,hand,gap:post?0:fmt(Math.max(0,Math.min(.2,.25*pitch)-gap)),original:d}});
 edit(true);transact([...items,mate],items.length);frame();
 if(!post&&model)toast(label+' · '+threadLabel(mate)+' · '+mate.thread.gap+' mm clearance per side')
}


const glyph={
 thread:'M7 3h10v18H7zM4 8l16-4M4 13l16-4M4 18l16-4M4 22l16-4',
 nut:'M12 2 21 7v10l-9 5-9-5V7Z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 drill:'M12 2v5M12 17v5M2 12h5M17 12h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 11v2',
 move:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',
 clone:'M9 9h12v12H9zM5 15H3V3h12v2M12 15h6m-3-3v6',
 copy:'M9 9h12v12H9zM5 15H3V3h12v2',paste:'M8 5H4v16h16V5h-4M8 3h8v5H8zM8 13h8m-8 4h6',
 rotate:'M4 10a8 8 0 1 1 1 7M4 4v6h6',mirror:'M12 2v20M3 5v14l6-7zM21 5v14l-6-7z',
 align:'M12 2v20M4 6h16v4H4zM7 14h10v4H7z',drop:'M12 3v13m-5-5 5 5 5-5M3 21h18',
 cut:'M4 4h11v11H4zM10 10h10v10H10z',edit:'M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4',
 trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
 stack:'M2 8l10-5 10 5-10 5zM2 13l10 5 10-5M2 17l10 5 10-5',back:'M21 12H3m7-7-7 7 7 7'
};
function addCopy(part=items[idx],point=null){
 if(!part)return;
 if(items.length>=200)return toast('This editor supports 200 features.');
 // Leave a gap so the copied solid doesn't immediately fuse to the original.
 const box=targets[items.indexOf(part)]?.geometry.boundingBox;
 if(!point&&box){
  let size=box.getSize(new T.Vector3()),dx=size.x+3,dy=size.y+3;
  for(const [x,y] of [[dx,0],[-dx,0],[0,dy],[0,-dy]]){
   const next=box.clone().translate(new T.Vector3(x,y,0));
   if(fitsBedBox(next.min,next.max,0,0)&&(part.cut||targets.every((t,i)=>!t||items[i].cut||!t.geometry.boundingBox.intersectsBox(next)))){
    point={x:part.x+x,y:part.y+y};break
   }
  }
 }
 let c={...part,x:fmt(point?.x??(part.x+(part.x>0?-10:10))),y:fmt(point?.y??part.y),name:part.name.replace(/ copy( \d+)?$/,'')+' copy'};
 let base=c.name,n=2;while(items.some(s=>s.name===c.name))c.name=base+' '+n++;
 edit(true);transact([...items,c],items.length);
}
// Placement is a single edit, never a constraint. Keep round parts on their
// design axis even when a thread, taper or angled cut makes the mesh asymmetric.
function centerXY(i){
 const s=items[i],box=targets[i].geometry.boundingBox;
 if(['Mesh','Sketch','Cone'].includes(s.type)&&!drilled(s)){
  const v=box.getCenter(new T.Vector3());return {x:v.x,y:v.y}
 }
 return {x:s.x,y:s.y}
}
function placementChoices(stack=false){
 return items.map((p,i)=>({p,i})).filter(({p,i})=>i!==idx&&targets[i]&&(!stack||!p.cut))
  .sort((a,b)=>Number(a.p.cut)-Number(b.p.cut))
}
function placeOn(i,stack){
 const s=items[idx],base=items[i];
 if(i===idx||!s||!base||!targets[i]||!targets[idx]||stack&&(base.cut||s.cut))return;
 const here=centerXY(idx),there=centerXY(i);
 const next={x:precision(s.x+there.x-here.x),y:precision(s.y+there.y-here.y)};
 if(stack)next.z=targets[i].userData.top;
 if(Object.entries(next).some(([k,v])=>v!==s[k]))change(next);
 if(el('placeTarget')){el('placeTarget').value=String(i);el('placeTarget').onchange?.()}
 if(!meshGood&&error)return toast(error);
 toast((stack?'Centered on top of ':'Centered in XY on ')+base.name+(stack?'':' · height unchanged'))
}
function addCenteredPost(){
 const s=items[idx];
 if(!s||s.cut||!targets[idx])return;
 if(items.length>=200)return toast('This editor supports 200 features.');
 const diameter=Math.max(.1,fmt(s.w/2));
 const part=newPart('Cylinder',{...centerXY(idx),name:'Post '+(1+items.filter(p=>p.type==='Cylinder').length),w:diameter,d:diameter,z:targets[idx].userData.top});
 edit(true);transact([...items,part],items.length);frame()
}
function placementPanel(){
 const choices=placementChoices();
 if(!choices.length||!targets[idx])return '';
 return '<div class="placePanel"><label>Center on part<select id="placeTarget">'+choices.map(({i,p})=>'<option value="'+i+'">'+(i+1)+' · '+esc(p.name)+(p.cut?' (cut)':'')+'</option>').join('')+'</select></label>'+
 '<div class="row"><button id="placeXY" title="Move the selected part in X and Y only">XY only</button>'+
 (items[idx].cut?'':'<button id="placeTop" title="Center in X and Y and place the bottom on the target’s top">On top</button>')+'</div></div>'
}
function connectPlacement(){
 const picker=el('placeTarget');if(!picker)return;
 on('placeXY',()=>placeOn(+picker.value,false));
 if(el('placeTop')){
  on('placeTop',()=>placeOn(+picker.value,true));
  picker.onchange=()=>el('placeTop').disabled=!!items[+picker.value].cut;
  picker.onchange()
 }
}


// A selection has one transform origin at the bottom center of its solids.
// Cutters follow their host geometry but do not lift the host off the bed.
function selectionBox(){
 const ids=selectedIds(),solid=ids.some(i=>!items[i].cut),box=new T.Box3();
 for(const i of ids){
  if(!targets[i])return null;
  if(!solid||!items[i].cut)box.union(targets[i].geometry.boundingBox)
 }
 return box.isEmpty()?null:box
}
function commitSelection(mapper){
 try{
  const next=items.map((p,i)=>picked(i)?mapper(p):p);
  for(const i of selectedIds()){
   const p=next[i];
   if([p.x,p.y,p.z,p.w,p.d,p.h].some(v=>!validNum(v)||Math.abs(v)>5000)||Math.min(p.w,p.d,p.h)<.01)throw Error('Choose a different size or position.');
   if(p.thread)threadLayout(p,drilled(p)?bore(p).length:p.h+(p.type==='Ring'?.2:0))
  }
  transact(next,idx,[...peers],rangeAnchor)
 }catch(e){toast(e.message)}
}
function shiftSelection(x,y,z){
 if(!x&&!y&&!z)return;
 commitSelection(p=>({...p,x:p.x+x,y:p.y+y,z:p.z+z}))
}
function scaleSelection(k,scalePitch){
 const box=selectionBox();if(!box||k===1)return;
 if(!validNum(k)||k<=0)return toast('Choose a positive scale.');
 const origin=box.getCenter(new T.Vector3());origin.z=box.min.z;
 commitSelection(p=>{
  const a={...p};
  for(const key of ['x','y','z'])a[key]=origin[key]+(p[key]-origin[key])*k;
  for(const key of ['w','d','h'])a[key]=p[key]*k;
  if(p.type==='Box')a.r=p.r*k;
  if(p.type==='Ring')a.bore=p.bore*k;
  if(p.type==='Sketch'&&!p.points){
   a.path=p.path.trim().split(/\s+/).map(pair=>pair.split(',').map(n=>{
    const v=Number(n)*k;
    if(!validNum(v)||Math.abs(v)>500)throw Error('The scaled outline is outside the coordinate range.');
    return v
   }).join(',')).join(' ')
  }
  // Thread clearance is a printer tolerance in mm, independent of scale.
  if(p.thread)a.thread={...p.thread,original:p.thread.original*k,pitch:scalePitch?p.thread.pitch*k:p.thread.pitch};
  return a
 })
}
let sampleType='switch',sampleDoc=null;
const sampleChoices={
 switch:[['Colors',4,2,4,1],['Height (mm)',4,1,12,.2]],
 fit:[['Pin diameter (mm)',8,3,16,.1],['First gap per side (mm)',.1,0,.8,.05]],
 thread:[['Diameter (mm)',12,8,24,.5],['Pitch (mm)',2,1,4,.1]],
 patch:[['Square (mm)',18,8,35,1],['First layer (mm)',.2,.05,.6,.01]],
 size:[['Cube (mm)',20,10,50,1],['Wall thickness (mm)',1.2,.3,4,.1]],
 bridge:[['Shortest span (mm)',10,4,30,1],['Span increment (mm)',10,2,20,1]]
};
function drawSample(){
 const doc=activeDeck(),parts=[],palette=doc.settings.palette,colors=palette.colors;
 sampleDoc=null;el('testApply').disabled=true;
 try{
  const [a,b]=Array.from(el('testFields').querySelectorAll('input'),input=>{
   if(!input.checkValidity()||!input.value)throw Error('Check the size ranges and increments.');
   return input.valueAsNumber
  });
  const solid=(type,name,x,y,w,d,h,opts={})=>parts.push(newPart(type,{name,x,y,w,d,h,channel:0,...opts}));
  const box=(name,x,y,w,d,h,opts)=>solid('Box',name,x,y,w,d,h,opts);
  const cut=(name,x,y,d,h)=>solid('Hole',name,x,y,d,d,h+2,{z:-1});
  let title,note,labels=[];
  if(sampleType==='switch'){
   title=a+'-color transition sample';
   for(let i=0;i<a;i++)box('Color '+(i+1),16*(i-(a-1)/2),0,16,22,b,{channel:i});
   if(!doc.recipe){
    doc.recipe=window.plateProfiles.defaultAD();
    palette.mode='AD5X';palette.colors=colors.slice(0,4).map(c=>({...c,nozzle:'0.4',head:1}))
   }
   doc.recipe.towerMode='standard';
   note='Start with the standard tower. For AD5X, compare the same color order with and without a tower in Profiles. Look for streaks and gaps along each boundary. This sample does not measure the cutter distance.'
  }else if(sampleType==='fit'){
   title='Pin clearance · '+a+' mm';const cell=a+6;
   box('Clearance strip',0,0,cell*5,cell,5,{r:2});
   for(let i=0;i<5;i++){
    const gap=fmt(b+.1*i);cut('Gap '+gap+' mm per side',cell*(i-2),0,fmt(a+2*gap),5);labels.push(gap)
   }
   solid('Cylinder','Test pin',0,-cell-1,a,a,10);
   note='From left to right, the radial gaps are '+labels.join(', ')+' mm. Try the loose pin in each hole. A 0.2 mm radial gap adds 0.4 mm to the hole diameter.'
  }else if(sampleType==='thread'){
   title='Thread fit · '+a+' × '+b+' mm';
   const spec=gap=>({gap,original:a,pitch:b,hand:'right'}),h=Math.max(6,b*3),w=(a+6)/flatRatio;
   const shapes=[];
   for(const [i,gap] of [.1,.2,.3].entries()){
    solid('Ring','Nut +'+gap+' mm',(i-1)*(w+4),0,w,w,h,{hexNut:true,bore:a,thread:spec(gap)});shapes.push(parts.at(-1))
   }
   solid('Hex','Head',0,-w-5,w,w,4);
   solid('Cylinder','Test post',0,-w-5,a,a,h+3,{z:4,thread:spec(0)});shapes.push(parts.at(-1));
   for(const s of shapes)threadLayout(s,s.h);
   note='The nuts use the same pitch, with 0.10, 0.20 and 0.30 mm radial clearance from left to right. Keep them in order and try the loosest one first.'
  }else if(sampleType==='patch'){
   title='First layer · '+b+' mm';const [w,d]=dims();
   let dx=w*.36,dy=d*.36;
   const points=()=>[[-dx,-dy],[dx,-dy],[0,0],[-dx,dy],[dx,dy]];
   for(let k=0;k<12&&points().some(([x,y])=>!fitsBedBox({x:-a/2,y:-a/2},{x:a/2,y:a/2},x,y,2));k++){dx*=.9;dy*=.9}
   if(Math.min(dx,dy)<a+2)throw Error('Reduce the patch size for this plate.');
   for(const [x,y] of points())box('Patch '+(parts.length+1),x,y,a,a,b);
   if(doc.recipe)doc.recipe.changes.initial_layer_print_height=String(b);
   else{doc.recipe=window.plateProfiles.defaultAD();doc.recipe.changes.initial_layer_print_height=String(b)}
   note='Check that Preview shows one layer, then compare line gaps and ridges between the center and the four corners. The layout uses the active bed.'
  }else if(sampleType==='size'){
   title='Dimensions · '+a+' mm';
   box('Reference cube',-(a+6)/2,0,a,a,a);
   box('Wall sample',(a+6)/2,0,a,a,a/2);
   box('Open center',(a+6)/2,0,a-2*b,a-2*b,a/2+2,{cut:true,z:-1});
   note='Measure the cooled cube along X, Y and Z. Check the open square for '+b+' mm walls. Verify wall paths in Preview before printing.'
  }else{
   title='Bridge test';
   for(let i=0;i<3;i++){
    const gap=a+i*b,y=18*(i-1);
    for(const sign of [-1,1])box('Pillar '+(i+1),sign*(gap/2+2.5),y,5,10,9);
    box('Bridge '+gap+' mm',0,y,gap+10,10,1.2,{z:9});labels.push(gap)
   }
   note='Spans from front to back are '+labels.join(', ')+' mm. Keep supports off for this test. Check the underside for sagging and broken lines.'
  }
  doc.items=parts;doc.name=title;
  doc.settings.support=false;doc.settings.brim=false;
  if(doc.recipe){
   doc.recipe={...doc.recipe,changes:{...doc.recipe.changes,enable_support:'0'}};
   window.plateProfiles.validate(doc.recipe)
  }
  const bounds=meshBox(parts),size=bounds.getSize(new T.Vector3()),c=bounds.getCenter(new T.Vector3()),scale=Math.min(420/size.x,144/size.y);
  let html='';
  for(const p of [...parts].sort((a,b)=>a.cut-b.cut)){
   const col=p.cut?'#151c27':colors[p.channel]?.color||'#da904e',x=230+(p.x-c.x)*scale,y=87-(p.y-c.y)*scale,w=p.w*scale,d=p.d*scale;
   const attr=' fill="'+col+'" fill-opacity="'+(p.cut?1:.78)+'" stroke="#ffffff88" stroke-width="1.2"';
   if(p.type==='Box')html+='<rect x="'+(x-w/2)+'" y="'+(y-d/2)+'" width="'+w+'" height="'+d+'" rx="2"'+attr+'/>';
   else if(p.hexNut||p.type==='Hex'){
    const pts=Array.from({length:6},(_,i)=>[x+w/2*Math.cos(i*Math.PI/3),y+w/2*Math.sin(i*Math.PI/3)].join(','));
    html+='<polygon points="'+pts.join(' ')+'"'+attr+'/>';
    if(p.bore&&p.hexNut)html+='<circle cx="'+x+'" cy="'+y+'" r="'+p.bore*scale/2+'" fill="#1a2230"/>'
   }else html+='<circle cx="'+x+'" cy="'+y+'" r="'+w/2+'"'+attr+'/>'
  }
  el('testDiagram').innerHTML=html+'<text x="14" y="180">Top view · '+fmt(size.x)+' × '+fmt(size.y)+' mm</text>';
  el('testPurpose').textContent=title;el('testNotes').textContent=note;
  if(size.x>dims()[0]||size.y>dims()[1]||size.z>dims()[2]+2)throw Error('This sample is too large for the current plate.');
  el('testMsg').textContent=(doc.recipe?.label||'Basic AD5X')+' · A new editable plate will be added. No print will start.';
  el('testApply').disabled=false;sampleDoc=doc
 }catch(e){el('testMsg').textContent=e.message}
}
function chooseSample(k){
 sampleType=k;
 for(const b of document.querySelectorAll('[data-sample]'))b.classList.toggle('selected',b.dataset.sample===k);
 const specs=sampleChoices[k];
 el('testFields').innerHTML=specs.map(([title,v,min,max,step])=>'<label>'+title+'<input type="number" value="'+v+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('');
 drawSample()
}
for(const b of document.querySelectorAll('[data-sample]'))b.onclick=()=>chooseSample(b.dataset.sample);
el('testFields').oninput=drawSample;
on('testOpen',()=>{
 if(!ready||active||deckJob)return;
 if(decks.length>=20)return toast('This project already has 20 plates.');
 if(measuring)ruleMode(false);if(painting)endPainting();chooseSample('switch');el('testBox').showModal()
});
on('testClose',()=>el('testBox').close());
on('testApply',()=>{
 if(!sampleDoc)return;
 const previous=deckIndex;
 try{
  collectDecks();decks.push({doc:sampleDoc});loadDeck(decks.length-1);
  if(!meshGood)throw Error(error||'Unable to create this sample.');
  el('testBox').close();saveDraft();frame('iso');toast('Test plate added. Check the settings before slicing.')
 }catch(e){decks.pop();loadDeck(previous);el('testMsg').textContent=e.message}
});


// A new, separate build plate per color. Mesh normalization and palette
// reassignment happen only on the new plates. The original remains editable.
let soloDraft=null;
const soloBox=el('soloBox'),soloMsg=el('soloMsg');
function assembleSolo(){
 const gap=el('soloGap').valueAsNumber,clearance=el('soloFit').valueAsNumber,fixed=+el('soloBase').value;
 if(!Number.isFinite(gap)||gap<1||gap>50||!Number.isFinite(clearance)||clearance<0||clearance>1)throw Error('Choose a 1–50 mm gap and 0–1 mm inset.');
 const recipe=window.plateProfiles.adRecipe(),profile=window.plateProfiles.validate(recipe);
 const original=activeDeck(),colors=original.settings.palette.colors;
 if(original.settings.palette.mode!=='AD5X')throw Error('Select the AD5X plan under Manage colors.');
 if(window.boundPrinter&&window.boundPrinter.machine!==recipe.machine)throw Error('Use the selected AD5X profile in Design first.');
 let bytes=0,total=0;
 const result=partitions((channel,v,keep)=>{
  const color=colors[channel];
  if(!color||profile.nozzle!==color.nozzle)throw Error('Match each color to the selected nozzle in Profiles.');
  const shells=v.decompose().map(keep),parts=[];
  if(!shells.length||shells.length>200)throw Error('Color '+(channel+1)+' has too many separate pieces for one plate.');
  let flat=true,removed=0;
  for(let i=0;i<shells.length;i++){
   const solid=shells[i],bounds=solid.boundingBox(),z=bounds.min[2],h=bounds.max[2]-z;
   const section=keep(solid.slice(z+h*.5));
   let prism=false;
   if(!section.isEmpty()){
    const full=keep(keep(section.extrude(h)).translate([0,0,z]));
    const tol=Math.max(.000001,solid.volume()*1e-6);
    const diff=keep(solid.subtract(full));
    prism=full.status()==='NoError'&&diff.status()==='NoError'&&Math.abs(full.volume()-solid.volume())<tol&&Math.abs(diff.volume())<tol;
   }
   flat&&=prism;
   let piece=solid;
   if(clearance>0&&channel!==fixed){
    if(!prism)throw Error('Color '+(channel+1)+' is not a straight extrusion. Use zero inset or keep this color full size.');
    const reduced=keep(section.offset(-clearance,'Round',2,32));
    if(reduced.isEmpty()||reduced.toPolygons().length!==section.toPolygons().length)throw Error('Inset would remove a feature in color '+(channel+1)+'. Use a smaller inset.');
    piece=keep(reduced.extrude(h));
    if(piece.status()!=='NoError'||piece.decompose().map(keep).length!==1||piece.volume()>=solid.volume())throw Error('Inset changed the piece topology. Try less clearance.');
    removed+=solid.volume()-piece.volume()
   }
   const part=bakedPart(piece,0,'Color '+(channel+1)+' · Piece '+(i+1)+' · Z '+fmt(z),keep);
   bytes+=part.mesh.length;
   if(bytes>80e6)throw Error('The color plates would exceed the local design size limit. Simplify the model first.');
   if(part.h>profile.size[2])throw Error('Color '+(channel+1)+' exceeds the printer height.');
   parts.push(part)
  }
  const entries=parts.map((p,i)=>{
   const size=new T.Vector3(p.w,p.d,p.h),box=new T.Box3().setFromCenterAndSize(new T.Vector3(p.x,p.y,p.z+p.h/2),size);
   return {p,i,box,size}
  });
  const next=packEntries(entries,gap).next;
  const settings=structuredClone(original.settings),palette=settings.palette.colors;
  [palette[0],palette[channel]]=[palette[channel],palette[0]];
  const name=original.name.slice(0,33)+' - Color '+(channel+1);
  const doc={version:1,name,items:next,settings,recipe:structuredClone(recipe)};
  validatedParts(doc);total+=next.length;
  return {doc,channel,color:color.color,count:next.length,flat,removed,volume:v.volume()-removed,low:v.boundingBox().min[2]}
 });
 if(result.length<2)throw Error('Use two or more visible colors. Assign parts or paint in Design first.');
 if(decks.length+result.length>20)throw Error('This project needs '+result.length+' available plates. The limit is 20.');
 if(clearance>0&&!result.some(r=>r.channel===fixed))throw Error('Choose a visible full-size color.');
 return {result,total,recipe}
}
function renderSolo(){
 el('soloApply').disabled=true;soloDraft=null;el('soloList').replaceChildren();el('soloSummary').textContent='';
 try{
  soloDraft=assembleSolo();
  const {result,total,recipe}=soloDraft;
  el('soloSummary').textContent=total+' piece'+(total===1?'':'s')+' on '+result.length+' single-color plates · '+recipe.label+' · '+recipe.processLabel;
  for(const r of result){
   const row=document.createElement('div'),swatch=document.createElement('i');swatch.style.backgroundColor=r.color;
   const text=document.createElement('strong');text.textContent='Color '+(r.channel+1);
   row.append(swatch,text);
   for(const v of [r.count+' pc',fmt(r.volume/1000)+' cm³','From Z '+fmt(r.low),r.flat?'Straight extrusion':'Check fit & supports',r.removed>0?'Inset '+fmt(+el('soloFit').value)+' mm':'Full size']){
    const cell=document.createElement('span');cell.textContent=v;row.append(cell)
   }
   el('soloList').append(row)
  }
  soloMsg.textContent=result.every(r=>r.flat)?'Start assembly with the lowest Z pieces. Check fit before gluing.':'Check that all pieces can be printed and assembled. Curved, enclosed or painted regions may be impossible to insert.';
  el('soloApply').disabled=false
 }catch(e){soloMsg.textContent=e.message}
}
function openSolo(){
 try{
  if(!ready||active||deckJob||!model)throw Error('Prepare a solid design and wait for any slice to finish.');
  const palette=materialPlan.get(),used=[...new Set(window.designBridge.used())].sort((a,b)=>a-b);
  if(used.length<2)throw Error('Assign two or more colors to the model first.');
  const list=el('soloBase');list.replaceChildren(...used.map(i=>new Option('Color '+(i+1)+' · '+palette.colors[i]?.color,String(i))));
  el('soloFit').value='0';el('soloGap').value='5';
  if(painting)endPainting();if(measuring)ruleMode(false);
  el('palette').close();renderSolo();soloBox.showModal()
 }catch(e){toast(e.message)}
}
for(const id of ['soloBase','soloGap','soloFit']){
 el(id).oninput=()=>{el('soloApply').disabled=true;soloDraft=null;soloMsg.textContent='Finish editing to recheck the pieces.'};
 el(id).onchange=renderSolo
}
on('soloCheck',renderSolo);
on('soloClose',()=>soloBox.close());
on('separateColors',openSolo);on('separatePlan',openSolo);
soloBox.onclose=()=>soloDraft=null;
on('soloApply',()=>{
 if(!soloDraft||deckJob||active)return;
 const before=decks.length,prior=decks.map(d=>d.pickedForSlice);
 try{
  const {result}=soloDraft;
  collectDecks();
  for(const entry of decks)entry.pickedForSlice=false;
  for(const r of result)decks.push({doc:r.doc,pickedForSlice:true});
  tabTitle();showDecks();saveDraft();soloBox.close();
  bookMessage('Only the new color plates are selected. Slice selected to check for zero tool changes. Match each color to its physical spool.')
 }catch(e){decks.splice(before);decks.forEach((d,i)=>d.pickedForSlice=prior[i]);tabTitle();soloMsg.textContent=e.message}
});


let layoutDraft=null;
const copyStyle=el('copiesStyle');
function placeBounds(box,angle,pivot,dest){
 const out=new T.Box3();
 for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
  out.expandByPoint(new T.Vector3(x,y,z).sub(pivot).applyAxisAngle(axis,angle).add(dest))
 }
 return out
}
function packIndependent(gap){
 if(items.length<2||items.some((p,i)=>p.cut||!targets[i]))throw Error('Arrange requires two or more independent solids without cutting tools. For an assembly, use Repeat on a selection.');
 if(gap<0||gap>100)throw Error('Choose a gap from 0 to 100 mm.');
 const entries=items.map((p,i)=>({p,i,box:targets[i].geometry.boundingBox,size:targets[i].geometry.boundingBox.getSize(new T.Vector3())}));
 return packEntries(entries,gap)
}
function packEntries(entries,gap){
 const [w,d]=dims(),maxX=w-1,maxY=d-1;
 let best,tries=0;
 // Shelf packing tries several usable widths and both size and color orders.
 for(const primary of ['y','x','color']){
  const sorted=[...entries].sort((a,b)=>primary==='color'?((a.p.channel||0)-(b.p.channel||0))||b.size.y-a.size.y:b.size[primary]-a.size[primary]);
  const step=Math.max(maxX/18,1),min=Math.max(...sorted.map(t=>t.size.x));
  for(let width=maxX;width>=min-.0001;width-=step){
   let x=0,y=0,height=0,max=0;
   const boxes=[];
   for(const entry of sorted){
    if(x+entry.size.x>width+.0001){x=0;y+=height+gap;height=0}
    boxes.push({...entry,x,y});
    height=Math.max(height,entry.size.y);max=Math.max(max,x+entry.size.x);x+=entry.size.x+gap
   }
   if(y+height>maxY)continue;
   const score=Math.max(max/w,(y+height)/d)+.1*(max/w+(y+height)/d);
   if(best&&score>=best.score)continue;
   const next=[],bounds=[];
   for(const b of boxes){
    const shift=new T.Vector3(b.x-max/2-b.box.min.x,b.y-(y+height)/2-b.box.min.y,-b.box.min.z);
    if(!fitsBedBox(b.box.min,b.box.max,shift.x,shift.y))break;
    next[b.i]={...b.p,x:b.p.x+shift.x,y:b.p.y+shift.y,z:0};
    bounds.push({box:b.box.clone().translate(shift),p:b.p})
   }
   if(bounds.length===entries.length)best={next,bounds,score,ids:entries.map(b=>b.i)};
   tries++
  }
 }
 if(!best)throw Error('Could not fit this arrangement on the printable area. Try a smaller gap or split the job across plates.');
 return best
}
function repeatSelection(){
 const mode=copyStyle.value;
 function num(id){
  const n=el('copies'+id).valueAsNumber;
  if(!Number.isFinite(n)||Math.abs(n)>5000)throw Error('Enter a number in each active field.');
  return n
 }
 if(mode==='pack')return packIndependent(num('Gap'));
 const ids=selectedIds(),box=selectionBox(),ring=mode==='ring',grid=mode==='grid',nx=num('Count'),ny=grid?num('Rows'):1,count=nx*ny;
 if(!box||!ids.length)throw Error('Select a part first.');
 if(!Number.isInteger(nx)||!Number.isInteger(ny)||nx<1||ny<1||count<2||items.length+(count-1)*ids.length>200)throw Error('Choose at least two instances. The design supports up to 200 features.');
 if(ids.reduce((n,i)=>n+(items[i].mesh?.length||0),0)*count>88e6)throw Error('Too many copies for this mesh. Use fewer copies.');
 const pivot=box.getCenter(new T.Vector3()),dx=num('X'),dy=num('Y'),dz=mode==='line'?num('Z'):0;
 const radius=ring?num('Radius'):0,span=ring?num('Span'):0,start=ring?num('Angle'):0;
 if(ring&&(radius<.01||Math.abs(span)>360||span===0))throw Error('Enter a positive radius and a nonzero span of up to 360°.');
 if(!ring&&((grid&&(nx>1&&!dx||ny>1&&!dy))||(!grid&&!dx&&!dy&&!dz)))throw Error('Give each instance a different position.');
 const next=[...items],bounds=[],added=[];
 for(let n=0;n<count;n++){
  const angle=span*n/(Math.abs(span)===360?count:count-1),rotation=ring&&el('copiesRotate').checked?angle:0;
  const center=grid&&el('copiesCenter').checked;
  const dest=ring?new T.Vector3(dx+radius*Math.cos((start+angle)*rad),dy+radius*Math.sin((start+angle)*rad),pivot.z):pivot.clone().add(new T.Vector3(((n%nx)-(center?(nx-1)/2:0))*dx,(grid?Math.floor(n/nx)-(center?(ny-1)/2:0):n)*dy,n*dz));
  for(const i of ids){
   const p=items[i],at=new T.Vector3(p.x,p.y,p.z).sub(pivot).applyAxisAngle(axis,rotation*rad).add(dest);
   const q={...p,x:precision(at.x),y:precision(at.y),z:precision(at.z),rz:precision((p.rz+rotation)%360)};
   if(validNum(p.faceZ))q.faceZ=(p.faceZ+rotation)%360;
   if(Math.max(Math.abs(q.x),Math.abs(q.y),Math.abs(q.z))>5000)throw Error('Move the pattern closer to the bed.');
   if(n){q.name=p.name.slice(0,38)+' · '+(n+1);added.push(next.length);next.push(q)}else next[i]=q;
   bounds.push({box:placeBounds(targets[i].geometry.boundingBox,rotation*rad,pivot,dest),p:q})
  }
 }
 return {next,bounds,ids:[...ids,...added]}
}
function drawPattern(){
 const canvas=el('copiesChart'),c=canvas.getContext('2d'),[w,d,h]=dims(),s=Math.min(670/w,470/d);
 c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,720,520);
 c.translate(360,260);c.scale(s,-s);c.fillStyle='#263343';c.strokeStyle='#7089a4';c.lineWidth=1.5/s;
 c.fillRect(-w/2,-d/2,w,d);c.strokeRect(-w/2,-d/2,w,d);
 if(usableBed){
  c.fillStyle='#673e46';c.fillRect(-w/2,-d/2,w,d);c.fillStyle='#263343';c.beginPath();
  for(const ring of usableBed.toPolygons()){for(const [i,[x,y]] of ring.entries())i?c.lineTo(x,y):c.moveTo(x,y);c.closePath()}c.fill('evenodd')
 }
 c.beginPath();c.moveTo(0,-d/2);c.lineTo(0,d/2);c.moveTo(-w/2,0);c.lineTo(w/2,0);c.stroke();
 const outline=({min:a,max:b},col)=>{c.strokeStyle=col;c.fillStyle=col+'38';c.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);c.fillRect(a.x,a.y,b.x-a.x,b.y-a.y)};
 if(copyStyle.value!=='pack')for(const [i,t] of targets.entries())if(t&&!picked(i))outline(t.geometry.boundingBox,'#8192a4');
 let warning=0;
 for(const {box,p} of layoutDraft.bounds){
  const bad=!p.cut&&(!fitsBedBox(box.min,box.max,0,0)||box.min.z<-.001||box.max.z>h+.001);
  if(bad)warning++;
  outline(box,bad?'#ff796b':p.cut?'#ffbe6a':materialPlan.get().colors[p.channel||0]?.color||'#5dd7bb')
 }
 return warning
}
function refreshPattern(){
 try{
  layoutDraft=repeatSelection();
  const warn=drawPattern();
  el('copiesReport').textContent=layoutDraft.bounds.length+' positioned  ·  '+layoutDraft.next.length+' total'+(warn?'  ·  '+warn+' bounds outside printable area. Check before slicing.':'');
  el('copiesMake').disabled=false
 }catch(e){
  layoutDraft=null;el('copiesReport').textContent=e.message;el('copiesMake').disabled=true;
  const c=el('copiesChart').getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,720,520)
 }
}
function changePattern(){
 const mode=copyStyle.value,ring=mode==='ring',pack=mode==='pack',grid=mode==='grid';
 const box=selectionBox()||bounds,size=box.getSize(new T.Vector3()),pivot=box.getCenter(new T.Vector3());
 el('copiesNumLabel').hidden=pack;el('copiesNumLabel').firstChild.textContent=grid?'Columns':'Count';
 el('copiesYLabel').hidden=!grid;el('copiesXY').hidden=pack;el('copiesZLabel').hidden=mode!=='line';
 el('copiesCenterLabel').hidden=!grid;el('copiesRing').hidden=!ring;el('copiesGapLabel').hidden=!pack;
 el('copiesX').value=ring?0:fmt(size.x+4);el('copiesY').value=grid?fmt(size.y+4):0;
 el('copiesCount').value=ring?6:3;el('copiesRows').value=2;el('copiesZ').value=0;
 el('copiesRadius').value=fmt(Math.hypot(pivot.x,pivot.y)||Math.max(size.x,size.y,12)*1.25);
 el('copiesAngle').value=fmt(Math.atan2(pivot.y,pivot.x)/rad);
 el('copiesXY').querySelectorAll('span').forEach((e,i)=>e.textContent=(ring?'Center ':'Step ')+(i?'Y':'X')+' (mm)');
 el('copiesInfo').textContent=pack?'Moves all independent solids onto the bed. This separates stacked parts. Orientation stays fixed.':'Counts include the original selection. Its location changes when the pattern is centered. The entire operation is one undo step.';
 refreshPattern()
}
function openPattern(style='grid'){
 if(!ready||!selectionBox())return toast('Select a shape or group first.');
 if(painting)endPainting();if(measuring)ruleMode(false);
 copyStyle.value=style;changePattern();el('copiesBox').showModal()
}
on('layoutOpen',()=>openPattern());
el('copiesFields').oninput=e=>e.target===copyStyle?changePattern():refreshPattern();
on('copiesCancel',()=>el('copiesBox').close());
el('copiesBox').onclose=()=>layoutDraft=null;
on('copiesMake',()=>{
 if(!layoutDraft)return;
 const {next,ids}=layoutDraft;transact(next,ids[0],ids.slice(1));el('copiesBox').close();edit(true);frame()
});


function groupCopy(){
 return {parts:selectedIds().map(i=>items[i]),box:selectionBox()}
}
function pasteGroup(packet,point){
 const {parts,box}=packet;
 if(!box)return toast('Check your selected shapes first.');
 if(items.length+parts.length>200)return toast('This editor supports 200 features.');
 const c=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());
 let delta;
 if(point)delta=[point.x-c.x,point.y-c.y];
 else{
  const occupied=targets.filter(Boolean).map(t=>t.geometry.boundingBox);
  const xs=[0,size.x+3,-size.x-3],ys=[0,size.y+3,-size.y-3];
  for(const b of occupied){
   xs.push(b.max.x+3-box.min.x,b.min.x-3-box.max.x);
   ys.push(b.max.y+3-box.min.y,b.min.y-3-box.max.y)
  }
  const fits=(x,y)=>fitsBedBox(box.min,box.max,x,y)&&
   occupied.every(b=>box.max.x+x<b.min.x||box.min.x+x>b.max.x||box.max.y+y<b.min.y||box.min.y+y>b.max.y);
  delta=xs.map(x=>[x,0]).concat(ys.map(y=>[0,y])).find(([x,y])=>fits(x,y));
  if(!delta)search:for(const x of xs)for(const y of ys)if(fits(x,y)){delta=[x,y];break search}
 }
 if(!delta)return toast('Make room on the bed for a copy of the selection.');
 const names=new Set(items.map(s=>s.name));
 const next=parts.map(s=>{
  const base=s.name.replace(/ copy( \d+)?$/,'').slice(0,37)+' copy';
  let name=base,n=2;while(names.has(name))name=base+' '+n++;names.add(name);
  return {...s,name,x:s.x+delta[0],y:s.y+delta[1]}
 });
 const ids=next.map((_,i)=>items.length+i);
 edit(true);transact([...items,...next],ids.at(-1),ids,ids[0])
}
function copyPicked(){
 clipboardPart=peers.size?groupCopy():items[idx];
 toast('Copied '+(peers.size?(peers.size+1)+' parts':items[idx].name))
}
function pastePicked(point=null){
 if(clipboardPart?.parts)pasteGroup(clipboardPart,point);
 else if(clipboardPart)addCopy(clipboardPart,point)
}
function clonePicked(){if(peers.size)pasteGroup(groupCopy());else addCopy()}
function drawGroup(){
 const box=selectionBox(),count=peers.size+1,ids=selectedIds(),threaded=ids.some(i=>items[i].thread);
 const props=el('props');
 props.innerHTML='<div class="eyebrow">'+count+' PARTS SELECTED</div>';
 if(!box){props.innerHTML+='<p>Check the selected shapes before resizing.</p>';return}
 const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
 props.innerHTML+=`
 <div class="multi">
 <h3>Scale together</h3>
 <label>Scale (%)<input id="groupPercent" type="number" min="0.01" step="any" value="100"></label>
 <div class="dimensions triple">${['x','y','z'].map(key=>'<label>'+key.toUpperCase()+' (mm)<input type="number" step="any" min="0.01" data-length="'+key+'" value="'+fmt(size[key])+'"></label>').join('')}</div>
 ${threaded?'<label><input type="checkbox" id="scalePitch">Scale thread pitch too</label>':''}
 <button class="primary" id="groupScale">Apply scale</button>
 <p>Change any dimension to scale all three. The bottom center stays in place.${threaded?' Clearance stays fixed in mm.':''}</p>
 <h3>Move together</h3>
 <button id="groupMove">Move selection</button>
 <div class="dimensions triple">${['X','Y','Z'].map(k=>'<label>Δ '+k+' (mm)<input type="number" min="-500" max="500" step="any" value="0" data-offset="'+k+'"></label>').join('')}</div>
 <button id="groupOffset">Apply offset</button>
 <div class="row"><button id="groupCenter">Bed center</button><button id="groupBed">On bed</button></div>
 <p>Ctrl-click toggles a part. Shift-click a range in Parts. Click one part to edit it alone.</p>
 </div>`;
 let k=1;
 const percent=el('groupPercent'),dims=[...props.querySelectorAll('[data-length]')],offsets=[...props.querySelectorAll('[data-offset]')];
 for(const f of [percent,...dims]){
  f.oninput=()=>{
   k=f.valueAsNumber/(f===percent?100:size[f.dataset.length]);
   el('groupScale').disabled=!validNum(k)||k<=0||!f.validity.valid;
   if(el('groupScale').disabled)return;
   if(f!==percent)percent.value=precision(k*100);
   for(const v of dims)if(v!==f)v.value=fmt(size[v.dataset.length]*k)
  };
  f.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();el('groupScale').click()}}
 }
 on('groupScale',()=>scaleSelection(k,el('scalePitch')?.checked));
 on('groupMove',()=>begin('move',null));
 on('groupOffset',()=>{if(offsets.every(f=>f.value!==''&&f.reportValidity()))shiftSelection(...offsets.map(f=>f.valueAsNumber))});
 for(const f of offsets)f.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();el('groupOffset').click()}};
 on('groupCenter',()=>shiftSelection(-center.x,-center.y,0));
 on('groupBed',()=>shiftSelection(0,0,-box.min.z))
}

function hideMenu(){menu.hidden=true;menu.replaceChildren()}
function showSelection(i,others=[],anchor=i){
 if(action)return;
 plateKit.close();
 hideMenu();setSelection(i,others,anchor);edit(true);drawOutlines();drawPanel();render()
}
function selectPart(i,event={}){
 plateKit.close();
 if(!items[i])return;
 if(event.shiftKey&&items[rangeAnchor]){
  const first=Math.min(i,rangeAnchor),last=Math.max(i,rangeAnchor);
  const block=Array.from({length:last-first+1},(_,n)=>first+n);
  showSelection(i,event.ctrlKey?[...selectedIds(),...block]:block,rangeAnchor)
 }else if(event.ctrlKey){
  const ids=selectedIds().filter(n=>n!==i);
  showSelection(picked(i)?(i===idx?ids.at(-1)??-1:idx):i,ids)
 }else showSelection(i)
}
function selectAllParts(){
 if(items.length)showSelection(items.length-1,items.map((_,i)=>i),0)
}
function openTools(x,y,hits=[],inList=false){
 if(!ready||action)return;
 let selected=hits[0]?.i??idx;
 if(selected>=0&&(!peers.size||!picked(selected)))selectPart(selected);
 const menuHit=hits[0]?.point;
 const surface=!inList&&model?cast(x,y).intersectObject(model,false)[0]:null;
 const s=items[idx],pastePoint=inList?null:onPlane(x,y,0);
 function page(title,back=false){
  menu.replaceChildren();menu.hidden=false;
  if(back)row('back','Back',main,'',true);
  let cap=document.createElement('div');cap.className='cap';cap.textContent=title;cap.title=title;menu.append(cap);
 }
 function row(icon,label,fn,key='',next=false){
  const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.dataset.tool=icon;
  b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyph[icon]+'"/></svg><span class="label">'+esc(label)+'</span><span class="key">'+esc(key)+'</span>';
  if(icon==='trash')b.className='danger';
  b.disabled=!fn;
  b.onclick=e=>{e.stopPropagation();if(!next)hideMenu();fn()};
  menu.append(b);return b
 }
 const divider=()=>menu.append(document.createElement('hr'));
 function place(){
  menu.style.left=Math.max(8,Math.min(x+3,innerWidth-menu.offsetWidth-10))+'px';
  menu.style.top=Math.max(8,Math.min(y+3,innerHeight-menu.offsetHeight-10))+'px';
  menu.scrollTop=0;menu.querySelector('button:enabled')?.focus({preventScroll:true})
 }
 function sub(icon,label,content){return row(icon,label,()=>{page(label,true);content();place()},'›',true)}
 function main(){
  if(peers.size){
   page((peers.size+1)+' parts selected');
   const box=selectionBox();
   row('move','Move selection',box?()=>begin('move',null,menuHit):null,'M');
   row('align','Scale together',box?()=>{edit(true);el('groupPercent').focus();el('groupPercent').select()}:null).id='scalePicked';
   row('clone','Clone selection',box?clonePicked:null,'Ctrl+D');
   row('stack','Repeat selection',box?()=>openPattern():null);
   row('copy','Copy selection',box?copyPicked:null,'Ctrl+C');
   row('paste',pastePoint?'Paste here':'Paste',clipboardPart?()=>pastePicked(pastePoint):null,'Ctrl+V');
   divider();
   row('align','Center on bed',box?()=>el('groupCenter').click():null);
   row('drop','Place on bed',box?()=>el('groupBed').click():null);
   row('edit','Select only this part',()=>selectPart(selected));
   row('trash','Remove selection',()=>el('removePart').click(),'Del');
   place();return
  }
  page(s?.name||'Build plate');
  if(s){
   row('move','Move',targets[idx]?()=>begin('move',null,menuHit):null,'M');
   if(s.thread&&!female(s))row('nut','Make a nut',()=>addMate()).id='makeNut';
   if(s.type==='Hex'&&!s.cut&&targets[idx])row('stack','Add centered post',addCenteredPost).id='centeredPost';
   function alignMenu(stack,nested){
    const choices=placementChoices(stack);
    if(!targets[idx]||!choices.length||stack&&s.cut)return;
    const text=stack?(nested?'Stack on part':'Center on top'):(nested?'Match XY of part':'Center XY on part');
    sub(stack?'stack':'align',text,()=>choices.forEach(({p,i})=>{
     const btn=row(p.cut?'cut':'stack',p.name,()=>placeOn(i,stack),'#'+(i+1));btn.dataset.base=i;btn.title=p.name
    })).id=stack?'onTopMenu':'matchXYMenu'
   }
   alignMenu(true,false);alignMenu(false,false);
   if(surface&&!s.cut)row('drill','Drill hole here',()=>drillHere(surface));
   if(holePart(s))sub('drill','Hole direction',()=>{
    row('move','Place on face',()=>begin('move',null));
    for(const [k,t] of [['x','Left / right · X'],['y','Front / back · Y'],['z','Vertical · Z']])row('drill',t,()=>switchDirection(k));
    row('rotate','Custom angle',()=>{if(!drilled(s))switchDirection('x');el('slope').focus();el('slope').select()})
   });
   if(threadable(s))row('thread',s.thread?'Edit threads':'Add threads',openThreads);
   if(s.thread)row('clone',female(s)?'Add matching post':'Make a round nut',()=>addMate(true)).id='roundMate';
   if(!s.cut&&meshGood)row('edit','Edit in advanced tools',()=>openWorkshop(null,s));
   if(isKit(s))row('edit','Edit Workshop dimensions',()=>plateKit.edit(s));
   if(hasLid(s))row('clone','Make fitted lid',()=>plateKit.lid(s));
   row('clone','Clone',()=>addCopy(),'Ctrl+D');
   row('stack','Repeat pattern',()=>openPattern());
   sub('edit','Mesh tools',()=>{
    row('align','Measure',()=>ruleMode(true),'Q');
    row('edit','Cut design',chooseCut);row('stack','Separate by color & shell',splitShells).id='splitShells';
   });
   if(s.type==='Sketch')row('edit','Edit sketch',()=>openSketch(s));
   if(s.lettering&&s.type==='Mesh')row('edit','Edit lettering',()=>openMark(null,s));
   if(hits.length>1)sub('stack','Overlapping parts',()=>hits.forEach(h=>row('stack',items[h.i].name,()=>openTools(x,y,[h]))));
   divider();
   if(!drilled(s))sub('rotate','Rotate',()=>{
    for(const axis of ['X','Y','Z'])for(const v of [90,-90]){
     let k='r'+axis.toLowerCase();row('rotate',axis+'  '+(v>0?'+':'')+v+'°',()=>change({[k]:(s[k]+v)%360}))
    }
    row('rotate','Reset rotation',()=>change({rx:0,ry:0,rz:0}))
   });
   if(!drilled(s))sub('mirror','Mirror',()=>{for(const a of ['x','y','z'])row('mirror','Local '+a.toUpperCase(),()=>change({['flip'+a]:!s['flip'+a]}),s['flip'+a]?'✓':'')});
   sub('align','Align',()=>{
    row('align','Center on bed',()=>change({x:0,y:0}));
    row('align','Center X',()=>change({x:0}));row('align','Center Y',()=>change({y:0}));
    alignMenu(true,true);alignMenu(false,true);
   });
   row('drop','Place on bed',()=>change({z:0}));
   row('cut',s.cut?'Make solid':'Make cut',()=>s.cut?solidInstead():change(s.type==='Ring'?{cut:true,thread:null}:{cut:true}));
   divider();
   row('copy','Copy',()=>{clipboardPart=s;toast('Copied '+s.name)},'Ctrl+C');
  }
  row('paste',pastePoint?'Paste here':'Paste',clipboardPart?()=>pastePicked(pastePoint):null,'Ctrl+V');
  if(s){
   row('edit','Rename',()=>{el('itemName').focus();el('itemName').select()},'F2');
   divider();row('trash','Remove',()=>el('removePart').click(),'Del')
  }
  place()
 }
 main();
}
menu.oncontextmenu=e=>e.preventDefault();
menu.onkeydown=e=>{
 let buttons=[...menu.querySelectorAll('button:enabled')],n=buttons.indexOf(document.activeElement);
 if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();buttons[(n+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length]?.focus()}
 if(e.key==='ArrowLeft')menu.querySelector('[data-tool=back]')?.click()
};
el('parts').oncontextmenu=e=>{
 const b=e.target.closest('[data-id]');if(!b)return;
 e.preventDefault();openTools(e.clientX,e.clientY,[{i:+b.dataset.id}],true)
};
function cast(x,y){
 let b=renderer.domElement.getBoundingClientRect(),ray=new T.Raycaster();
 ray.setFromCamera(new T.Vector2((x-b.left)/b.width*2-1,1-(y-b.top)/b.height*2),cam);
 return ray
}
function onPlane(x,y,z){
 const p=cast(x,y).ray.intersectPlane(new T.Plane(axis,-z),new T.Vector3());
 return p&&Math.abs(p.x)<500&&Math.abs(p.y)<500?p:null
}
function picks(x,y){
 let seen=new Set(),hits=[];
 for(const h of cast(x,y).intersectObjects(targets.filter(Boolean),false)){
  const i=h.object.userData.i;
  if(!seen.has(i)){hits.push({i,point:h.point,d:h.distance});seen.add(i)}
 }
 return hits.sort((a,b)=>Math.abs(a.d-b.d)<.001?(a.i===idx?-1:b.i===idx?1:b.i-a.i):a.d-b.d)
}

function project(p){
 const v=p.clone().project(cam),r=renderer.domElement.getBoundingClientRect();
 return {x:(v.x+1)*r.width/2,y:(1-v.y)*r.height/2,visible:Math.abs(v.z)<1}
}
function grip(s,u,v){
 return new T.Vector3(u*s.w/2,v*s.d/2,0).applyAxisAngle(axis,s.rz*Math.PI/180).add(new T.Vector3(s.x,s.y,s.z+s.h))
}
function drawHandles(){
 const s=items[idx];
 handles.hidden=!el('kitPanel').hidden||measuring||painting||!!action||!!peers.size||!s||drilled(s)||!targets[idx]||el('props').hidden||!!(s.rx||s.ry)||s.type==='Sketch'&&!s.points;
 if(handles.hidden)return;
 for(const b of handles.children){
  let p=project(grip(s,+b.dataset.u,+b.dataset.v));
  b.hidden=!p.visible;b.style.left=p.x+'px';b.style.top=p.y+'px'
 }
}
function fixedModel(){
 const trash=[],keep=a=>{trash.push(a);return a},adds=[],cuts=[];
 try{
  items.forEach((s,i)=>{if(!picked(i))(s.cut?cuts:adds).push(makeSolid(s,keep))});
  if(!adds.length)return;
  let a=adds.length===1?adds[0]:keep(M.union(adds));
  if(cuts.length)a=keep(M.difference([a,...cuts]));
  if(a.isEmpty())return;
  const mesh=new T.Mesh(geometry(a),new T.MeshStandardMaterial({color:0xd7905c,flatShading:true,roughness:.7}));
  scene.add(mesh);return mesh
 }catch{return null}finally{for(const a of trash.reverse())a.delete()}
}
function begin(kind,e,hit=null,u=0,v=0){
 if(measuring)ruleMode(false);
 const s=items[idx],obj=targets[idx];
 if(action||!s||!obj)return;
 hideMenu();press=null;
 const group=peers.size>0,box=group?selectionBox():obj.geometry.boundingBox;
 if(!box)return toast('Check the selected shapes before moving.');
 const center=box.getCenter(new T.Vector3());
 const anchor=!group&&drilled(s)?new T.Vector3(s.x,s.y,s.z):(hit||center),z=kind==='corner'?s.z+s.h:anchor.z;
 const start=e?onPlane(e.clientX,e.clientY,z):anchor;
 if(!start&&kind!=='height')return toast('Tilt the view or choose Top to adjust the part.');
 const moving=selectedIds().map(i=>targets[i]);
 const a=action={s,kind,u,v,start,z,y0:e?.clientY,values:{},pointer:e?.pointerId,rest:fixedModel(),obj,group,moving,visuals:[...moving,...outlines]};
 if(e)renderer.domElement.setPointerCapture(e.pointerId);
 const front=project(center),up=project(center.clone().add(axis));
 a.ppm=Math.max(Math.abs(front.y-up.y),renderer.domElement.clientHeight/(2*center.distanceTo(cam.position)*Math.tan(cam.fov*Math.PI/360))*.55);
 if(model)model.visible=false;
 scene.add(...moving);controls.enabled=false;
 viewport.classList.add('moving');moveHint.hidden=false;
 moveHint.querySelector('strong').textContent=({move:'Move',drag:'Move',corner:'Stretch',height:'Height'})[kind]+' · '+(group?moving.length+' parts':s.name);
 moveHint.lastElementChild.textContent=(e?'Release':'Click')+' to place · Esc to cancel';
 el('sliceLocal').disabled=true;
 if(kind==='move'){
  moveModes.hidden=false;setMode(!group&&holePart(s)&&a.rest?'face':'xy')
 }else updatePreview()
}
function updatePreview(){
 const {s,obj,values}=action,next={...s,...values};
 if(action.kind==='height'&&s.thread){
  moveHint.classList.add('pitchDrag');const hint=moveHint.querySelector('span');
  if(action.previewH===next.h)return;
  try{
   const geometry=liveThread(next);
   action.original??=obj.geometry;
   if(obj.geometry!==action.original)obj.geometry.dispose();
   obj.geometry=geometry;action.previewH=next.h;action.valid=true;
   if(highlight)highlight.visible=false;
   const b=geometry.boundingBox;
   const outside=!s.cut&&(b.min.x< -(dims()[0]/2+.001)||b.max.x>(dims()[0]/2+.001)||b.min.y< -(dims()[1]/2+.001)||b.max.y>(dims()[1]/2+.001)||b.max.z>dims()[2]+.001);
   obj.material.color.set(outside?0xff685b:s.cut?0x55caff:0xffbe78);
   hint.textContent=fmt(next.h)+' mm · '+threadSpan(next)+(outside?' · Off bed':'');
   el('pitchInfo').textContent=threadSpan(next);
   el('props').querySelector('[data-field=h]').value=next.h;
   render()
  }catch(err){action.previewH=null;action.valid=false;hint.textContent=err.message}
  return
 }
 const sx=next.w/s.w,sy=next.d/s.d,sz=next.h/s.h;
 const m=new T.Matrix4().makeTranslation(next.x,next.y,next.z)
 .multiply(new T.Matrix4().makeRotationZ(s.rz*Math.PI/180))
 .multiply(new T.Matrix4().makeScale(sx,sy,sz))
 .multiply(new T.Matrix4().makeRotationZ(-s.rz*Math.PI/180))
 .multiply(new T.Matrix4().makeTranslation(-s.x,-s.y,-s.z));
 for(const o of action.visuals){o.matrixAutoUpdate=false;o.matrix.copy(m);o.matrixWorldNeedsUpdate=true}
 let outside=false;
 for(const part of action.moving){
  const bounds=part.geometry.boundingBox.clone().applyMatrix4(m),cut=items[part.userData.i].cut;
  const off=!cut&&(bounds.min.x< -(dims()[0]/2+.001)||bounds.max.x>(dims()[0]/2+.001)||bounds.min.y< -(dims()[1]/2+.001)||bounds.max.y>(dims()[1]/2+.001)||bounds.max.z>dims()[2]+.001||bounds.min.z<-.001);
  outside||=off;part.material.color.set(off?0xff685b:cut?0x55caff:0xffbe78)
 }
 moveHint.querySelector('span').textContent=(action.group?'Δ X '+fmt(next.x-s.x)+'  Y '+fmt(next.y-s.y)+'  Z '+fmt(next.z-s.z):action.kind==='height'?'Z '+fmt(next.h):action.kind==='corner'?'X '+fmt(next.w)+'  Y '+fmt(next.d) :'X '+fmt(next.x)+'  Y '+fmt(next.y)+'  Z '+fmt(next.z))+' mm'+(outside?' · Off bed':'');
 render()
}
function track(e){
 let a=action;if(!a||a.pointer!=null&&a.pointer!==e.pointerId)return;
 if(a.mode==='face'){
  const hit=cast(e.clientX,e.clientY).intersectObject(a.rest,false)[0];
  a.valid=!!hit;
  if(hit){
   a.values=onFace(hit);showBore(a,{...a.s,...a.values});
   const p=hit.point;
   moveHint.querySelector('span').textContent='X '+fmt(p.x)+'  Y '+fmt(p.y)+'  Z '+fmt(p.z)+' mm';
   moveHint.lastElementChild.textContent='Slope '+fmt(90-a.values.ry)+'° · Click to drill through · Esc to cancel'
  }else{
   if(a.guide)a.guide.visible=false;
   moveHint.querySelector('span').textContent='Point at a solid face';
   moveHint.lastElementChild.textContent='Esc to cancel'
  }
  render();return
 }
 const {s,start,u,v}=a,limit=(n,min=.1,max=500)=>fmt(Math.max(min,Math.min(max,n)));
 if(a.kind==='height'){
  a.values={h:limit(s.h+(a.y0-e.clientY)/a.ppm)};
 }else{
  const p=a.kind==='move'?movePoint(a,e):onPlane(e.clientX,e.clientY,a.z);a.valid=!!p;
  if(!p){moveHint.querySelector('span').textContent='Choose a visible plane or change the view';return}
  const delta=p.sub(start);
  if(a.kind==='corner'){
   const angle=s.rz*Math.PI/180;
   delta.applyAxisAngle(axis,-angle);
   let w=limit(s.w+u*delta.x,s.type==='Box'?s.r*2+.1:.1),d=limit(s.d+v*delta.y,s.type==='Box'?s.r*2+.1:.1);
   if(['Cylinder','Ring','Hole','Cone','Hex'].includes(s.type)){
    w=d=limit(Math.abs(delta.x)>Math.abs(delta.y)?w:d,minWidth(s))
   }else if(e.shiftKey||el('linkDims')?.checked){let k=Math.min(500/Math.max(s.w,s.d),Math.max((s.type==='Box'?2*s.r+.1:.1)/Math.min(s.w,s.d),Math.abs(w-s.w)>Math.abs(d-s.d)?w/s.w:d/s.d));w=fmt(s.w*k);d=fmt(s.d*k)}
   const shift=new T.Vector3(u*(w-s.w)/2,v*(d-s.d)/2,0).applyAxisAngle(axis,angle);
   a.values={w,d,x:fmt(s.x+shift.x),y:fmt(s.y+shift.y)}
  }else a.values={x:delta.x===0?s.x:limit(s.x+delta.x,-500),y:delta.y===0?s.y:limit(s.y+delta.y,-500),z:!a.mode||a.mode==='xy'?s.z:limit(s.z+delta.z,-500)}
 }
 updatePreview()
}
function finish(commit=false){
 if(!action)return;
 const {obj,rest,s,values,pointer,valid,moving,visuals,group}=action;
 if(action.original){
  obj.geometry.dispose();obj.geometry=action.original;
  el('pitchInfo').textContent=threadSpan(s);
  el('props').querySelector('[data-field=h]').value=s.h
 }
 disposeGuide(action);moveModes.hidden=true;obj.visible=true;if(highlight)highlight.visible=true;
 moveHint.classList.remove('pitchDrag');action=null;press=null;
 if(pointer!=null&&renderer.domElement.hasPointerCapture(pointer))renderer.domElement.releasePointerCapture(pointer);
 scene.remove(...moving);dispose(rest);
 if(model)model.visible=true;
 for(const o of visuals){o.matrixAutoUpdate=true;o.matrix.identity();o.matrixWorldNeedsUpdate=true}
 controls.enabled=true;viewport.classList.remove('moving');moveHint.hidden=true;
 el('sliceLocal').disabled=active||!meshGood;
 if(commit&&valid!==false&&items[idx]===s&&Object.keys(values).some(k=>values[k]!==s[k])){
  if(group)shiftSelection(values.x-s.x,values.y-s.y,values.z-s.z);else change(values)
 }
 else render()
}

// Paint is a reversible feature on its owning solid. Positions are stored in
// local fractions so clones, mirrors, moves and dimension changes retain them.
let painting=false,stroke=null,brushGhost=null;
const poses=new WeakMap();
const point3=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<1e5);
function validPaint(list){
 return Array.isArray(list)&&list.length<=120&&list.every(b=>b&&['brush','erase','plane','band'].includes(b.mode)&&Number.isInteger(b.channel)&&b.channel>=0&&b.channel<24&&Number.isFinite(b.size)&&b.size>=.1&&b.size<=100&&point3(b.axis)&&Math.hypot(...b.axis)>.000001&&Array.isArray(b.points)&&b.points.length>0&&b.points.length<=256&&b.points.every(point3))&&list.reduce((n,b)=>n+b.points.length,0)<=4096
}
function registerPose(s,z){
 const rot=new T.Quaternion().setFromEuler(new T.Euler(s.rx*rad,s.ry*rad,s.rz*rad,'ZYX'));
 const scale=new T.Vector3(s.flipx?-s.w:s.w,s.flipy?-s.d:s.d,s.flipz?-s.h:s.h);
 poses.set(s,new T.Matrix4().compose(new T.Vector3(s.x,s.y,s.z-z),rot,scale))
}
function maskFor(s,b,keep){
 const mat=poses.get(s),pts=b.points.map(v=>new T.Vector3(...v).applyMatrix4(mat));
 if(b.mode==='brush'||b.mode==='erase'){
  const ball=keep(M.sphere(b.size,16));
  const balls=pts.map(p=>keep(ball.translate(p.toArray())));
  return balls.length===1?balls[0]:keep(M.union(balls))
 }
 const n=new T.Vector3(...b.axis).applyNormalMatrix(new T.Matrix3().getNormalMatrix(mat));
 const {ry,rz}=normalAngles(n),face=b.mode==='plane',w=4*Math.hypot(s.w,s.h,s.d)+2;
 const center=pts[0].clone().addScaledVector(n,face?(.02-b.size)/2:0);
 return keep(keep(keep(M.cube([w,w,b.size+(face?.02:0)],true)).rotate([0,ry,rz])).translate(center.toArray()))
}
function paintChoices(){
 const picker=el('paintChannel'),old=picker.value||'1',colors=materialPlan.get().colors;
 picker.replaceChildren(...colors.map((c,i)=>new Option((i+1)+' · '+c.color.toUpperCase(),i)));
 picker.value=colors[+old]?old:'0';picker.onchange();
 const mode=el('paintMode').value;
 el('paintSizeLabel').textContent=mode==='plane'?'Depth · mm':mode==='band'?'Band · mm':'Radius · mm';
 el('paintNote').textContent=({brush:'Drag to paint. A round brush colors into the solid by its radius.',erase:'Drag to restore the part color.',plane:'Click a flat surface to color a slice parallel to that plane across this part.',band:'Click to center a horizontal color band at that height.'})[mode];
 picker.disabled=mode==='erase';el('clearPaint').disabled=!items[idx]?.paint?.length
}
function resetGhost(){
 if(brushGhost){dispose(brushGhost);brushGhost=null;render()}
}
function endPainting(){if(controls)controls.mouseButtons.RIGHT=T.MOUSE.PAN;painting=false;stroke=null;resetGhost();el('paintTools').hidden=true;el('paintToggle').textContent='Paint';if(renderer){renderer.domElement.style.cursor='';drawOutlines();render()}}
on('paintToggle',()=>{
 if(measuring)ruleMode(false);
 if(painting)return endPainting();
 if(!model)return toast('Create or import a solid first.');
 finish();controls.mouseButtons.RIGHT=T.MOUSE.ROTATE;painting=true;el('paintTools').hidden=false;el('paintToggle').textContent='Done painting';renderer.domElement.style.cursor='crosshair';paintChoices();drawOutlines();render()
});
el('paintChannel').onchange=()=>{const t=el('paintChannel');t.style.borderLeft='12px solid '+materialPlan.get().colors[+t.value].color};
el('paintMode').onchange=paintChoices;
on('clearPaint',()=>{if(items[idx]?.paint?.length)change({paint:[]})});
function paintHit(e){
 if(!model)return;
 const ray=cast(e.clientX,e.clientY),hit=ray.intersectObject(model,false)[0];if(!hit)return;
 // Resolve the last positive part containing the surface, including bore walls.
 const inside=hit.point.clone().addScaledVector(hit.face.normal,-.0002);
 for(let i=items.length-1;i>=0;i--){
  if(items[i].cut||!targets[i])continue;
  const target=targets[i];
  if(!target.geometry.boundingBox.containsPoint(inside))continue;
  const h=new T.Raycaster(inside,new T.Vector3(.493,.373,.811).normalize()).intersectObject(target,false)[0];
  if(h&&h.face.normal.dot(h.point.clone().sub(inside))>0)return {i,p:hit.point,n:hit.face.normal}
 }
}
function samplePaint(e,first=false){
 const hit=paintHit(e);
 if(!hit){resetGhost();return}
 const {i,p,n}=hit,s=items[i],mat=poses.get(s),mode=el('paintMode').value,channel=+el('paintChannel').value;
 const size=+el('paintSize').value;
 if(!mat||!(size>=.1&&size<=100)){if(first)toast('Use a size from 0.1 to 100 mm.');return}
 const round=mode==='brush'||mode==='erase';
 if(!brushGhost){
  brushGhost=new T.Mesh(new T.SphereGeometry(1,24,14),new T.MeshBasicMaterial({transparent:true,opacity:.5,depthWrite:false}));scene.add(brushGhost)
 }
 brushGhost.scale.setScalar(round?size:1);brushGhost.position.copy(p);brushGhost.material.color.set(mode==='erase'?'#ffffff':materialPlan.get().colors[channel].color);render();
 if(first){
  const axis=(mode==='band'?new T.Vector3(0,0,1):n.clone()).applyNormalMatrix(new T.Matrix3().getNormalMatrix(mat.clone().invert())).toArray();
  stroke={i,id:e.pointerId,s,b:{mode,channel,axis,size,points:[]}}
 }
 if(!stroke||i!==stroke.i||e.pointerId!==stroke.id||!first&&!round)return;
 const b=stroke.b,inv=mat.clone().invert();
 if(b.points.length>=256){if(!stroke.warned)toast('Stroke full. Release and start another.');stroke.warned=true;return}
 const step=size*.55,dist=stroke.last?.distanceTo(p)??0;
 if(!first&&dist<step)return;
 const count=dist>size*7?1:Math.min(256-b.points.length,Math.max(1,Math.ceil(dist/step)));
 for(let k=1;k<=count;k++)b.points.push((stroke.last||p).clone().lerp(p,k/count).applyMatrix4(inv).toArray());
 stroke.last=p
}
function finishPaint(){
 const t=stroke;stroke=null;resetGhost();if(!t||items[t.i]!==t.s)return;
 const paint=[...(t.s.paint||[]),t.b];
 if(!validPaint(paint))return toast('Paint limit reached for this part. Undo or clear some strokes.');
 transact(items.map((s,i)=>i===t.i?{...s,paint}:s),t.i);
 if(error)toast(error)
}


// Only numeric, filled SVG contours are used. Never mount an imported document in the WebView.
function svgGroups(source){
 const fail='Use an SVG with filled paths only. Convert strokes, symbols and text into outlines first.';
 if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet|url\s*\(|@import/i.test(source))throw Error(fail);
 const xml=new DOMParser().parseFromString(source,'image/svg+xml'),nodes=xml.querySelectorAll('*');
 if(xml.documentElement.localName!=='svg'||nodes.length>3000||xml.querySelector('parsererror'))throw Error('Choose a valid SVG with fewer than 3,000 elements.');
 for(const node of nodes){
  if(!['svg','path','g','circle','ellipse','rect','polygon','polyline','desc','title'].includes(node.localName)||node.parentElement?.closest('desc,title'))throw Error(fail);
  if([...node.attributes].some(a=>/^on|href|class|src/i.test(a.name)||/url\s*\(/i.test(a.value)))throw Error(fail);
  if(/display\s*:\s*none|visibility\s*:\s*hidden|clip-path|mask\s*:/i.test(node.getAttribute('style')||''))throw Error(fail)
 }
 const data=new SVGLoader().parse(source),groups=[];
 let count=0;
 for(const p of data.paths){
  const style=p.userData.style;
  if(style.stroke&&style.stroke!=='none'&&style.strokeWidth!==0)throw Error(fail);
  if(style.fill==='none'||style.fillOpacity===0||style.opacity===0||style.visibility==='hidden')continue;
  const loops=[];
  for(const sub of p.subPaths){
   const points=sub.getPoints(18).map(q=>[q.x,-q.y]);count+=points.length;
   if(count>60000||points.some(pair=>pair.some(n=>!Number.isFinite(n)||Math.abs(n)>1e6)))throw Error('Simplify the SVG to fewer than 60,000 vertices and check its size.');
   if(points.length>=3)loops.push(points)
  }
  if(loops.length)groups.push({loops,rule:style.fillRule==='evenodd'?'EvenOdd':'NonZero'})
 }
 if(!groups.length)throw Error(fail);
 return groups
}
let markTicket=0,markWait,markState=null;
const markBox=el('markBox'),markMode=el('markMode'),markFont=el('markFont');
function releaseMark(){
 clearTimeout(markWait);markTicket++;
 if(markState?.section){markState.section.delete();markState.section=null}
 el('markMake').disabled=true;el('markInfo').textContent='';el('markPreview').replaceChildren()
}
function markError(why){releaseMark();el('markStatus').textContent=why}
function markSettings(){
 return {content:el('markText').value,font:markFont.value,bold:el('markBold').checked,italic:el('markItalic').checked,align:el('markAlign').value}
}
function letterQuery(){
 releaseMark();
 const spec=markSettings();
 if(!spec.content.trim())return markError('Type a label.');
 el('markStatus').textContent='Building outlines…';
 const ticket=markTicket;markWait=setTimeout(()=>send('letterPaths',{ticket,...spec}),125)
}
function showMark(groups){
 const temp=[],keep=o=>{temp.push(o);return o};
 try{
  const parts=groups.map(q=>keep(new CS(q.loops,q.rule))),section=parts.length===1?parts[0]:keep(CS.union(parts));
  if(section.isEmpty())throw Error('These outlines are empty.');
  const b=section.bounds(),w=b.max[0]-b.min[0],h=b.max[1]-b.min[1],pad=Math.max(w,h)*.07;
  if(!(w>0&&h>0))throw Error('The outline must have a width and height.');
  const shape=section.toPolygons();
  el('markPreview').setAttribute('viewBox',[b.min[0]-pad,-b.max[1]-pad,w+pad*2,h+pad*2].join(' '));
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('fill-rule','evenodd');path.setAttribute('d',shape.map(ring=>'M'+ring.map(([x,y])=>x+','+(-y)).join('L')+'Z').join(''));
  el('markPreview').replaceChildren(path);
  markState.section=section;temp.splice(temp.indexOf(section),1);
  markState.w=w;markState.h=h;updateMark()
 }catch(e){markError(e.message)}finally{for(const t of temp.reverse())t.delete()}
}
function markReply(m){
 if(!markBox.open||!markState||m.ticket!==markTicket)return;
 if(!m.result)return markError(m.text||'Cannot draw this typeface.');
 const {contours,face,faces,regular}=m.result;
 markFont.replaceChildren(...faces.map(n=>new Option(n,n)));markFont.value=face;
 markState.plain=regular&&(el('markBold').checked||el('markItalic').checked);
 showMark([{loops:contours,rule:'NonZero'}])
}
function markNumbers(){
 const vals=['markWidth','markDepth','markX','markY'].map(id=>el(id).valueAsNumber);
 const [w,h,x,y]=vals,d=w*markState.h/markState.w;
 if(!vals.every(Number.isFinite)||w<.1||w>2000||h<.05||h>500||d<.01||d>2000||Math.max(Math.abs(x),Math.abs(y))>1000)throw Error('Check the size and offsets. Use at least 0.1 mm width and 0.05 mm depth.');
 return {w,h,x,y,d}
}
function updateMark(){
 const state=markState,mode=markMode.value,cut=mode==='engrave'||mode==='stay'&&state.prior?.cut;
 el('markColor').disabled=!!cut;
 el('markTarget').textContent=mode==='free'?'Offsets start from bed center.':mode==='stay'?'Offsets start from the existing position. Rotations are preserved.':'Centered over '+state.name+'. Use a flat top face and check the overlap in 3D.';
 if(!state.section)return;
 try{
  const {w,d,h,x,y}=markNumbers();
  const c=materialPlan.get().colors[+el('markColor').value];
  el('markPreview').firstChild.setAttribute('fill',cut?'#f69e95':c?.color||'currentColor');
  el('markInfo').textContent=fmt(w)+' × '+fmt(d)+' × '+fmt(h)+' mm   ·   '+fmt(state.section.area()*(w/state.w)**2)+' mm²';
  const tips=[];
  if(state.plain)tips.push('This typeface uses its regular style.');
  if(mode==='inlay')tips.push('Choose a second color for an inlay.');
  if(mode!=='free'&&mode!=='stay'){
   if(w+Math.abs(x*2)>state.size.x+.001||d+Math.abs(y*2)>state.size.y+.001)tips.push('Extends beyond the selected part.');
   if(mode!=='emboss'&&h>state.size.z)tips.push('Depth exceeds the part thickness.')
  }
  el('markStatus').textContent=tips.join(' ')||'Verify fine details in the sliced preview.';el('markMake').disabled=false
 }catch(e){el('markMake').disabled=true;el('markInfo').textContent='';el('markStatus').textContent=e.message}
}
function openMark(svg=null,prior=null){
 if(!ready)return;
 if(!prior&&items.length>=200)return toast('This editor supports 200 features.');
 if(measuring)ruleMode(false);if(painting)endPainting();
 const anchor=items[idx],box=!prior&&anchor&&!anchor.cut&&targets[idx]?.geometry.boundingBox;
 const colors=materialPlan.get().colors,spec=prior?.lettering;
 markState={prior,svg,box,name:anchor?.name||'',size:box&&box.getSize(new T.Vector3())};
 el('markName').textContent=svg?'Extrude SVG':prior?'Edit lettering':'Lettering';el('markTextTools').hidden=!!svg;el('markSVGTools').hidden=!svg;
 markMode.options[4].hidden=!prior;
 for(const i of [0,1,2])markMode.options[i].hidden=!box;
 markMode.value=prior?'stay':box?'emboss':'free';
 el('markWidth').value=prior?.w||(box?Math.max(.1,fmt(markState.size.x*.75)):50);
 el('markDepth').value=prior?.h||(box?1:2);el('markX').value=el('markY').value=0;
 el('markColor').replaceChildren(...colors.map((c,i)=>new Option((i+1)+' · '+c.color.toUpperCase(),i)));
 el('markColor').value=String(prior?.channel??(box?((anchor.channel||0)+1)%colors.length:0));
 el('markMake').textContent=prior?'Apply':'Create';
 markBox.showModal();
 if(svg){showMark(svg.groups);return}
 el('markText').value=spec?.content||'BRUTAL';el('markBold').checked=spec?.bold??true;el('markItalic').checked=!!spec?.italic;
 el('markAlign').value=spec?.align||'center';
 if(spec?.font&&!Array.from(markFont.options).some(o=>o.value===spec.font))markFont.add(new Option(spec.font,spec.font));
 if(spec?.font)markFont.value=spec.font;
 el('markText').focus();el('markText').select();letterQuery()
}
el('markTextTools').oninput=letterQuery;
for(const id of ['markMode','markWidth','markDepth','markX','markY','markColor'])el(id).oninput=updateMark;
on('markCancel',()=>markBox.close());
markBox.onclose=()=>{releaseMark();markState=null};
on('markMake',()=>{
 const temp=[],keep=o=>{temp.push(o);return o};
 try{
  const {w,d,h,x,y}=markNumbers(),{box,prior,svg,section}=markState;
  if(!section)return;
  const spec=markSettings(),name=svg?svg.name:spec.content.trim().replace(/\s+/g,' ').slice(0,48);
  const mode=markMode.value,cut=mode==='engrave'||mode==='stay'&&prior?.cut;
  const unit=keep(section.scale(w/markState.w)),solid=keep(unit.extrude(h));
  const part=bakedPart(solid,+el('markColor').value,name,keep);
  part.cut=!!cut;if(!svg)part.lettering=spec;
  if(mode==='stay'){
   if(prior.paint?.length&&!confirm('Changing the outline removes paint strokes on this lettering. Continue?'))return;
   for(const k of ['rx','ry','rz','flipx','flipy','flipz'])part[k]=prior[k];
   part.x=prior.x+x;part.y=prior.y+y;part.z=prior.z
  }else if(mode==='free'){part.x=x;part.y=y;part.z=0}
  else{
   const c=box.getCenter(new T.Vector3());
   part.x=c.x+x;part.y=c.y+y;part.z=box.max.z-(mode==='emboss'?0:h);
   if(part.z<-.0001&&!cut)throw Error('Decrease depth so the inlay stays above the bed.')
  }
  const next=prior?items.map((p,i)=>i===idx?part:p):[...items,part];
  const oldVolume=volume;
  transact(next,prior?idx:items.length-1);
  if(!model||cut&&!prior&&Math.abs(oldVolume-volume)<1e-7){
   const why=error;undo(history,future);future.pop();throw Error(why||'The lettering misses the part. Adjust its position.')
  }
  markBox.close();edit(true);frame()
 }catch(e){el('markStatus').textContent=e.message}finally{for(const t of temp.reverse())t.delete()}
});

// Bake only the resolved solid. Verify a normalized mesh survives reimport before replacing the design.
function bakedPart(solid,channel,name,keep){
 if(solid.status()!=='NoError'||solid.volume()<=0)throw Error('A piece has invalid geometry.');
 const g=geometry(solid);
 try{
  const {x:w,y:d,z:h}=g.boundingBox.getSize(new T.Vector3()),{x,y}=g.boundingBox.getCenter(new T.Vector3()),{z}=g.boundingBox.min;
  if(Math.min(w,d,h)<.01||Math.max(w,d,h)>5000)throw Error('A piece is too thin or too large. Move the cut plane.');
  g.center();g.scale(1/w,1/d,1/h);
  const mesh=encode(new Uint8Array(g.attributes.position.array.buffer));
  const part=newPart('Mesh',{w,d,h,x,y,z,mesh,channel,name});
  const roundtrip=makeSolid(part,keep);
  if(roundtrip.status()!=='NoError'||Math.abs(roundtrip.volume()-solid.volume())>Math.max(.0001,solid.volume()*.0001))throw Error('This piece could not be rebuilt accurately. Change the position slightly.');
  return part
 }finally{g.dispose()}
}
function replaceSolid(parts,selectAll=false){
 if(!parts.length||parts.length>200||parts.reduce((n,p)=>n+(p.mesh?.length||0),0)>88e6)throw Error('The result is empty or exceeds the design size limit.');
 const previous=historyState(),redo=[...future];
 transact(parts,0,selectAll?parts.map((_,i)=>i):[]);
 if(!model){const why=error;history.pop();future.splice(0,future.length,...redo);items=previous.items;setSelection(previous.idx,previous.others,previous.rangeAnchor);build();saveDraft();throw Error(why||'The design could not be rebuilt.')}
 frame();edit(true)
}
let cutDrawing=null;
const cutDir=el('cutDir'),cutSide=el('cutSide'),cutPos=el('cutPos'),cutBar=el('cutBar'),cutGraph=el('cutGraph');
function loadCut(){
 const dir=cutDir.value,up=dir==='z',across=dir==='y'?'x':dir==='x'?'y':'x';
 const lo=bounds.min[dir],hi=bounds.max[dir],dist=hi-lo,span=bounds.max[across]-bounds.min[across];
 const zoom=Math.min(686/span,377/dist),base=253+dist*zoom/2;
 const ink=document.createElement('canvas');ink.width=cutGraph.width;ink.height=cutGraph.height;
 const c=ink.getContext('2d'),p=model.geometry.attributes.position.array,u='xyz'.indexOf(across),v='xyz'.indexOf(dir);
 const cx=420-(bounds.min[across]+span/2)*zoom,cy=base+lo*zoom;
 c.fillStyle='#fff';
 for(let i=0;i<p.length;i+=9){
  c.beginPath();c.moveTo(cx+p[i+u]*zoom,cy-p[i+v]*zoom);
  c.lineTo(cx+p[i+3+u]*zoom,cy-p[i+3+v]*zoom);c.lineTo(cx+p[i+6+u]*zoom,cy-p[i+6+v]*zoom);c.fill()
 }
 cutDrawing={dir,lo,hi,ink,zoom,base,across,span};
 cutPos.min=cutBar.min=precision(lo+.01);cutPos.max=cutBar.max=precision(hi-.01);cutBar.step=.01;
 cutPos.value=precision((lo+hi)/2);
 cutSide.options[1].text=up?'Above the plane':dir==='x'?'Right side':'Back side';
 cutSide.options[2].text=up?'Below the plane':dir==='x'?'Left side':'Front side';
 showCut()
}
function showCut(){
 if(!cutDrawing)return;
 const {dir,lo,hi,ink,zoom,base,across,span}=cutDrawing,axis=dir.toUpperCase(),t=cutPos.valueAsNumber,ok=Number.isFinite(t)&&t>=lo+.009999&&t<=hi-.009999,mode=cutSide.value;
 const y=base-((ok?t:(lo+hi)/2)-lo)*zoom;
 if(ok)cutBar.value=t;
 const c=cutGraph.getContext('2d');c.clearRect(0,0,840,520);c.drawImage(ink,0,0);c.globalCompositeOperation='source-in';
 const gradient=c.createLinearGradient(0,0,0,520);
 gradient.addColorStop(y/520,mode==='lo'?'#354151':'#66dacf');
 gradient.addColorStop(y/520,mode==='hi'?'#354151':'#759bf0');
 c.fillStyle=gradient;c.fillRect(0,0,840,520);c.globalCompositeOperation='source-over';
 c.font='600 23px system-ui';c.fillStyle='#d5e0f3';
 c.fillText('↑ '+axis+'    → '+across.toUpperCase(),28,38);c.fillText(fmt(span)+' × '+fmt(hi-lo)+' mm',30,496);
 if(ok){
  c.strokeStyle='#fff';c.lineWidth=3;c.setLineDash([12,6]);c.strokeRect(25,y,790,.01);c.setLineDash([]);
  c.fillStyle='#112032';c.fillRect(634,y-20,190,40);c.fillStyle='white';c.fillText(axis+'  '+fmt(t)+' mm',642,y+7);
 }
 el('cutApply').disabled=!ok;
 el('cutHints').textContent=ok?'Low side   '+fmt(t-lo)+' mm    /    High side   '+fmt(hi-t)+' mm':'Enter a position between '+fmt(lo)+' and '+fmt(hi)+' mm.';
 el('cutHelp').textContent=ok?((dir==='z'&&mode==='hi')?'Enter the height from the plate. Print the remaining piece separately. ':'Positions use bed coordinates. ')+'Colors and holes become meshes. Undo restores editable features.':'Choose a plane inside the design.'
}
function chooseCut(){
 if(!model)return toast('Add a solid first.');
 if(measuring)ruleMode(false);if(painting)endPainting();
 cutDir.value='z';cutSide.value='both';el('cutPlace').value='same';loadCut();el('cutBox').showModal()
}
on('cutOpen',chooseCut);on('cutCancel',()=>el('cutBox').close());
el('cutBox').onclose=()=>cutDrawing=null;
cutDir.onchange=loadCut;cutPos.oninput=cutSide.onchange=showCut;
cutBar.oninput=()=>{cutPos.value=cutBar.value;showCut()};
on('cutHalf',()=>{cutPos.value=precision((cutDrawing.hi+cutDrawing.lo)/2);showCut()});
on('cutRecovery',()=>{if(cutDir.value!=='z'){cutDir.value='z';loadCut()}cutSide.value='hi';el('cutPlace').value='same';showCut();cutPos.focus();cutPos.select()});
function dragPlane(e){
 const {lo,base,zoom}=cutDrawing,r=cutGraph.getBoundingClientRect();
 cutBar.value=lo+(base-(e.clientY-r.top)*520/r.height)/zoom;cutBar.oninput()
}
cutGraph.onpointerdown=e=>{if(e.isTrusted)cutGraph.setPointerCapture(e.pointerId);dragPlane(e)};
cutGraph.onpointermove=e=>{if(cutGraph.hasPointerCapture(e.pointerId))dragPlane(e)};
function meshBox(parts){
 const box=new T.Box3();
 for(const p of parts){box.expandByPoint(new T.Vector3(p.x-p.w/2,p.y-p.d/2,p.z));box.expandByPoint(new T.Vector3(p.x+p.w/2,p.y+p.d/2,p.z+p.h))}
 return box
}
function layoutHalves(halves){
 const size=halves.map(h=>meshBox(h).getSize(new T.Vector3())),bed=dims();
 const score=k=>Math.max((size.reduce((n,s)=>n+s[k],0)+(size.length-1)*5)/bed[k==='x'?0:1],...size.map(s=>k==='x'?s.y/bed[1]:s.x/bed[0]));
 const axis=score('x')<=score('y')?'x':'y';
 let start=-(size.reduce((n,s)=>n+s[axis],0)+(size.length-1)*5)/2;
 for(const [i,h] of halves.entries()){
  const box=meshBox(h),delta=box.getCenter(new T.Vector3()).negate();delta[axis]=start-box.min[axis];delta.z=-box.min.z;
  for(const s of h){s.x+=delta.x;s.y+=delta.y;s.z+=delta.z}
  start+=size[i][axis]+5
 }
}
on('cutApply',()=>{
 try{
  const pos=cutPos.valueAsNumber,k=cutDir.value,placement=el('cutPlace').value,normal=[+(k==='x'),+(k==='y'),+(k==='z')];
  if(!Number.isFinite(pos)||pos<=bounds.min[k]||pos>=bounds.max[k])throw Error('Choose a position inside the design.');
  const output=[[],[]];let total=0;
  partitions((channel,v,keep)=>{
   const pieces=v.splitByPlane(normal,pos).map(keep);
   for(const [i,solid] of pieces.entries()){
    if(solid.status()!=='NoError')throw Error('The plane could not cut this mesh.');
    if(solid.isEmpty()||solid.volume()<1e-8)continue;
    total+=solid.volume();const sign=i===0?1:-1;
    const rotation=k==='x'?[0,-sign*90,0]:k==='y'?[sign*90,0,0]:[i===0?0:180,0,0];
    const part=bakedPart(placement==='flat'?keep(solid.rotate(rotation)):solid,channel,(i?'Low':'High')+' · '+k.toUpperCase()+' '+fmt(pos)+' · Color '+(channel+1),keep);
    output[i].push(part)
   }
  });
  if(output.some(v=>!v.length)||Math.abs(total-volume)>Math.max(.0001,volume*.00001))throw Error('The plane must split the model into two solid sides.');
  const groups=cutSide.value==='both'?output:[output[cutSide.value==='hi'?0:1]];
  if(placement!=='original')layoutHalves(groups);
  replaceSolid(groups.flat(),groups.length===1);el('cutBox').close();
  toast(meshGood?'Cut complete. Use Undo to restore the original design.':'Pieces are outside the bed. Undo and keep one side at a time.')
 }catch(e){el('cutHelp').textContent=e.message}
});
function splitShells(){
 if(!model)return toast('Add a solid first.');
 try{
  const result=[];
  partitions((channel,v,keep)=>{
   const shells=v.decompose().map(keep);
   if(shells.length>200||shells.some(z=>z.volume()<=0))throw Error('Cannot separate these shells without changing an enclosed cavity.');
   for(const z of shells)result.push(bakedPart(z,channel,'Piece '+(result.length+1)+' · Color '+(channel+1),keep))
  });
  if(result.length<2)return toast('The design is a single connected piece.');
  replaceSolid(result);toast(result.length+' separate pieces. Select a piece to move or resize it.')
 }catch(e){toast(e.message)}
}


let measuring=false, rulerPoints=[], rulerHover=null;
function ruleMode(enabled){
 if(enabled && !model)return toast('Add a solid first.');
 if(enabled){hideMenu();finish();if(painting)endPainting();press=null}
 measuring=enabled;rulerPoints=[];rulerHover=null;
 el('rulerTools').hidden=!enabled;el('ruleLines').style.display=enabled?'block':'none';
 el('ruleToggle').classList.toggle('selected',enabled);
 el('viewport').classList.toggle('measuring',enabled);
 if(controls)controls.mouseButtons.RIGHT=enabled?T.MOUSE.ROTATE:T.MOUSE.PAN;
 drawOutlines();render()
}
on('ruleToggle',()=>ruleMode(!measuring));on('ruleClose',()=>ruleMode(false));
on('ruleClear',()=>{rulerPoints=[];rulerHover=null;drawRule()});
function rulerHit(e){
 const hit=model&&cast(e.clientX,e.clientY).intersectObject(model,false)[0];
 if(!hit)return null;
 let at=hit.point, kind='surface';
 if(el('ruleSnap').checked&&!e.altKey){
  const p=project(at);let gap=13;
  for(const id of [hit.face.a,hit.face.b,hit.face.c]){
   const v=new T.Vector3().fromBufferAttribute(model.geometry.attributes.position,id),q=project(v),d=Math.hypot(p.x-q.x,p.y-q.y);
   if(d<gap){kind='vertex';at=v;gap=d}
  }
 }
 return {at,kind,normal:hit.face.normal.clone().normalize()}
}
function drawRule(){
 if(!measuring)return;
 const [a,b]=rulerPoints.length===2?rulerPoints:[...rulerPoints,rulerHover],out=el('ruleResult'),pa=a&&project(a.at),pb=b&&project(b.at);
 const svg=el('ruleLines');
 const circle=(p,t)=>p?.visible?'<circle cx="'+p.x+'" cy="'+p.y+'" r="5"/><text x="'+(p.x+10)+'" y="'+(p.y-10)+'">'+t+'</text>':'';
 const line=pa?.visible&&pb?.visible?'<line x1="'+pa.x+'" y1="'+pa.y+'" x2="'+pb.x+'" y2="'+pb.y+'"/>':'';
 svg.innerHTML=line+circle(pa,'A')+circle(pb,'B');
 const f=n=>Number(n.toFixed(3)),coord=p=>p.at.toArray().map(f).join(' / ')+' mm';
 out.title=a?'A   '+coord(a)+(b?'\nB   '+coord(b):''):'';
 if(!a||!b){
  out.textContent=(rulerPoints.length?'Pick point B':'Pick point A')+(a?'  ·  '+a.kind+'   '+coord(a):'  ·  Right-drag to orbit');return
 }
 const d=b.at.clone().sub(a.at),l=d.length(),angle=Math.acos(Math.min(1,Math.abs(a.normal.dot(b.normal))))*180/Math.PI;
 out.innerHTML='<strong>'+f(l)+' mm</strong>   /   '+Number((l/25.4).toFixed(4))+' in   ·   Faces '+f(angle)+'°<br>ΔX '+f(d.x)+'    ΔY '+f(d.y)+'    ΔZ '+f(d.z)+' mm';
}


function wireEditing(){
 const c=renderer.domElement;
 for(const [u,v] of [[-1,1],[1,1],[-1,-1],[1,-1],[0,0]]){
  const b=document.createElement('button');b.dataset.u=u;b.dataset.v=v;b.className=u?'cornerGrip':'heightGrip';
  b.title=u?'Drag to stretch · Shift keeps proportions':'Drag up or down to change height';b.setAttribute('aria-label',b.title);
  b.style.cursor=u?(u*v>0?'nesw-resize':'nwse-resize'):'ns-resize';if(!u)b.textContent='↕';
  b.onpointerdown=e=>{if(e.button===0){e.preventDefault();if(e.ctrlKey){selectPart(picks(e.clientX,e.clientY)[0]?.i??idx,{ctrlKey:true});return}begin(u?'corner':'height',e,null,u,v)}};
  b.oncontextmenu=e=>{e.preventDefault();openTools(e.clientX,e.clientY,[{i:idx}])};
  handles.append(b)
 }
 c.addEventListener('contextmenu',e=>e.preventDefault(),true);
 c.addEventListener('pointerdown',e=>{
  if(measuring){
   if(e.button===0){
    e.stopImmediatePropagation();e.preventDefault();
    const q=rulerHit(e);
    if(q){if(rulerPoints.length===2)rulerPoints=[];rulerPoints.push(q);rulerHover=null;drawRule()}
   }return
  }
  if(painting){
   if(e.button===0){e.preventDefault();e.stopImmediatePropagation();if(e.isTrusted)c.setPointerCapture(e.pointerId);samplePaint(e,true)}
   return
  }
  if(action){
   e.stopImmediatePropagation();e.preventDefault();
   if(action.kind==='move'&&e.button===0){track(e);if(action.valid!==false)finish(true)}else if(e.button===2)finish();
   return
  }
  if(e.button!==0&&e.button!==2)return;
  if(e.button===0&&e.ctrlKey){
   e.stopImmediatePropagation();e.preventDefault();c.setPointerCapture(e.pointerId);
   press={id:e.pointerId,b:0,x:e.clientX,y:e.clientY,toggle:true};return
  }
  if(e.button===0&&e.shiftKey&&targets[idx]){e.stopImmediatePropagation();begin('drag',e);return}
  if(e.button===0&&['Sketch','Box','Cylinder','Hex','Ring'].includes(items[idx]?.type)&&!handles.hidden){
   const h=picks(e.clientX,e.clientY)[0],s=items[idx];
   if(h?.i===idx&&Math.abs(h.point.z-s.z-s.h)<.005){e.stopImmediatePropagation();begin('height',e);return}
  }
  press={id:e.pointerId,b:e.button,x:e.clientX,y:e.clientY}
 },true);
 c.addEventListener('pointermove',e=>{
  if(measuring){if(rulerPoints.length<2){rulerHover=e.buttons?null:rulerHit(e);drawRule()}return}
  if(painting){if(stroke||!e.buttons)samplePaint(e);else resetGhost();return}
  if(action){track(e);return}
  if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>4)press=null
 },true);
 c.addEventListener('pointerleave',()=>{if(measuring){rulerHover=null;drawRule()}if(painting&&!stroke)resetGhost()});
 c.addEventListener('pointerup',e=>{
  if(painting){if(stroke?.id===e.pointerId)finishPaint();return}
  if(action&&action.pointer===e.pointerId){track(e);finish(true);return}
  const p=press;press=null;
  if(!p||p.id!==e.pointerId||Math.hypot(e.clientX-p.x,e.clientY-p.y)>4)return;
  const hits=picks(e.clientX,e.clientY);
  if(p.b===2)openTools(e.clientX,e.clientY,hits);
  else if(hits.length&&(p.toggle||peers.size||hits[0].i!==idx))selectPart(hits[0].i,{ctrlKey:p.toggle});
  else if(!hits.length&&!p.toggle&&peers.size)showSelection(-1)
 },true);
 c.addEventListener('pointercancel',()=>{stroke=null;resetGhost();press=null;finish()});
 c.addEventListener('lostpointercapture',e=>{if(action?.pointer===e.pointerId)finish()});
 window.addEventListener('pointerdown',e=>{
  if(!menu.contains(e.target))hideMenu();
  if(action&&e.target!==c&&!moveModes.contains(e.target))finish()
 },true);
 window.addEventListener('blur',()=>{press=null;hideMenu();finish()});
 window.addEventListener('resize',hideMenu);
 window.addEventListener('wheel',e=>{if(!menu.contains(e.target))hideMenu()},{passive:true});
}

const pad=el('sketchPad'),pen=el('pen'),ink=pen.getContext('2d');
let points=[],strokes=[],drawing=null,soft=0,original=null,customSize=false;
function extents(ps){
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
 for(const [x,y] of ps){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 return {cx:(x0+x1)/2,cy:(y0+y1)/2,w:x1-x0,d:y1-y0}
}
function outline(ps,amount){
 if(!amount||ps.length<3)return ps;
 // Sample along the closed perimeter so smoothing is independent of pointer speed.
 const spans=[0];
 for(let i=0;i<ps.length;i++){
  let [x,y]=ps[i],[a,b]=ps[(i+1)%ps.length];
  spans.push(spans[i]+Math.hypot(a-x,b-y))
 }
 const length=spans.at(-1);if(!length)return ps;
 const n=Math.min(3000,Math.max(90,Math.ceil(length/.65)));
 const sample=[];
 for(let j=0,k=0;j<n;j++){
  let t=j*length/n;
  while(k<ps.length-1&&spans[k+1]<=t)k++;
  let q=(t-spans[k])/(spans[k+1]-spans[k]||1);
  let [x,y]=ps[k],[a,b]=ps[(k+1)%ps.length];sample.push([x+q*(a-x),y+q*(b-y)])
 }
 const radius=Math.max(2,Math.round(amount*n/220));
 return sample.map((_,i)=>{
  let x=0,y=0;
  for(let j=-radius;j<=radius;j++){
   let [a,b]=sample[(i+j+n)%n],w=radius+1-Math.abs(j);x+=w*a;y+=w*b
  }
  return [x/(radius+1)**2,y/(radius+1)**2]
 })
}
function profile(s){
 const list=outline(s.points,s.smooth||0),b=extents(list);
 if(b.w<.001||b.d<.001)throw Error('Draw a wider, closed outline.');
 return list.map(([x,y])=>[(x-b.cx)*s.w/b.w,(y-b.cy)*s.d/b.d])
}
function paperScale(){return Math.min(pen.clientWidth,pen.clientHeight)/230}
function paint(){
 if(!pad.open)return;
 const w=pen.clientWidth,h=pen.clientHeight,ratio=Math.min(2,devicePixelRatio),scale=paperScale();
 pen.width=Math.round(w*ratio);pen.height=Math.round(h*ratio);
 ink.setTransform(scale*ratio,0,0,-scale*ratio,w*ratio/2,h*ratio/2);
 const rx=w/2/scale,ry=h/2/scale;
 ink.lineWidth=1/scale;
 for(let t=-Math.ceil(Math.max(rx,ry)/10)*10;t<=Math.max(rx,ry);t+=10){
  ink.strokeStyle=t===0?'#617285':'#2d3641';ink.beginPath();ink.moveTo(t,-ry);ink.lineTo(t,ry);ink.moveTo(-rx,t);ink.lineTo(rx,t);ink.stroke()
 }
 ink.strokeStyle='#4b5a69';ink.strokeRect(-110,-110,220,220);
 el('drawPrompt').hidden=!!points.length;
 el('strokeUndo').disabled=!strokes.length;el('strokeClear').disabled=!points.length;
 el('createSketch').disabled=points.length<3;
 if(!points.length)return;
 function path(list,color,fill){
  ink.beginPath();for(const [x,y] of list)ink.lineTo(x,y);
  if(list.length>2)ink.closePath();
  if(fill){ink.fillStyle='#ffa46435';ink.fill('evenodd')}
  ink.strokeStyle=color;ink.lineWidth=(fill?2.1:1.2)/scale;ink.lineJoin='round';ink.stroke()
 }
 if(soft)path(points,'#9eaeba88',false);
 path(outline(points,soft),'#ffb16e',true);
 for(const p of [points[0],points.at(-1)]){ink.fillStyle='#f7f4df';ink.beginPath();ink.arc(...p,3.4/scale,0,2*Math.PI);ink.fill()}
}
function refreshSize(){
 el('padError').textContent='';
 if(!customSize){
  const b=extents(points);
  el('drawX').value=b.w>0?fmt(b.w):'';el('drawY').value=b.d>0?fmt(b.d):''
 }
 paint()
}
function smoothMode(v){
 soft=v;el('smoothBox').hidden=!soft;
 el('exactPen').classList.toggle('selected',!v);el('softPen').classList.toggle('selected',!!v);paint()
}
function openSketch(s=null){
 if(!s&&items.length>=200)return toast('This editor supports 200 features.');
 hideMenu();finish();original=s;customSize=!!s;drawing=null;strokes=[];
 points=s?.points?.slice()||[];
 if(s&&!s.points){
  const poly=s.path.trim().split(/\s+/).map(p=>p.split(',').map(Number));
  if(poly.every(p=>p.length===2&&p.every(validNum))){
   const b=extents(poly),k=Math.min(1,200/Math.max(b.w,b.d));
   points=poly.map(([x,y])=>[(x-b.cx)*k,(y-b.cy)*k])
  }
 }
 el('sketchTitle').textContent=s?'Edit outline':'Draw an outline';
 el('createSketch').textContent=s?'Apply changes':'Create shape';
 el('drawX').value=s&&!s.points&&points.length?fmt(extents(points).w):(s?.w||'');el('drawY').value=s&&!s.points&&points.length?fmt(extents(points).d):(s?.d||'');el('drawZ').value=s?.h||10;
 el('drawRatio').checked=false;el('smoothAmount').value=s?.smooth||3;el('padError').textContent='';
 pad.showModal();smoothMode(s?.smooth||0);refreshSize()
}
function addStroke(e){
 const box=pen.getBoundingClientRect(),k=paperScale(),samples=e.getCoalescedEvents?.()||[];
 for(const t of samples.length?samples:[e]){
  let x=fmt((t.clientX-box.left-box.width/2)/k),y=fmt((box.top+box.height/2-t.clientY)/k);
  if(Math.abs(x)>500||Math.abs(y)>500)continue;
  if(points.length>=12000)break;
  if(points.at(-1)?.[0]!==x||points.at(-1)?.[1]!==y)points.push([x,y])
 }
 refreshSize();
 if(points.length>=12000)el('padError').textContent='Outline limit reached. Undo the last stroke to keep drawing.'
}
pen.onpointerdown=e=>{
 if(e.button||drawing!=null)return;
 drawing=e.pointerId;pen.setPointerCapture(drawing);strokes.push(points.length);addStroke(e)
};
pen.onpointermove=e=>{if(drawing===e.pointerId)addStroke(e)};
pen.onpointerup=e=>{if(drawing===e.pointerId){addStroke(e);drawing=null}};
pen.onlostpointercapture=()=>drawing=null;
new ResizeObserver(paint).observe(pen);
on('strokeUndo',()=>{if(strokes.length)points.length=strokes.pop();refreshSize()});
on('strokeClear',()=>{points=[];strokes=[];customSize=false;refreshSize()});
on('exactPen',()=>smoothMode(0));on('softPen',()=>smoothMode(+el('smoothAmount').value));
el('smoothAmount').oninput=e=>smoothMode(+e.target.value);
for(const [a,b] of [['drawX','drawY'],['drawY','drawX']]){
 el(a).oninput=()=>{
  customSize=true;
  if(el('drawRatio').checked&&points.length>2){
   const d=extents(points),r=d.w/d.d;
   if(isFinite(r)&&r>0)el(b).value=fmt(+el(a).value*(a==='drawX'?1/r:r))
  }
 }
}
pad.onkeydown=e=>{if(e.ctrlKey&&e.key==='z'&&e.target.tagName!=='INPUT'){e.preventDefault();el('strokeUndo').click()}};
on('closePad',()=>pad.close());on('cancelSketch',()=>pad.close());
on('createSketch',()=>{
 for(const id of ['drawX','drawY','drawZ'])if(!el(id).reportValidity())return;
 const s={...(original||newPart('Sketch',{name:'Sketch '+(1+items.filter(t=>t.type==='Sketch').length)})),points:points.slice(),smooth:soft,w:+el('drawX').value,d:+el('drawY').value,h:+el('drawZ').value};
 const trash=[];
 try{
  const test=makeSolid(s,a=>{trash.push(a);return a});
  if(test.isEmpty()||test.status()!=='NoError'||test.volume()<=0)throw Error('Draw a closed outline with space inside it.');
 }catch(err){el('padError').textContent=err.message;return}
 finally{for(let obj of trash.reverse())obj.delete()}
 pad.close();edit(true);
 if(original)change(s);else transact([...items,s],items.length);
 frame()
});


const dims=()=>window.boundPrinter?.size||[220,220,220];
 let bedWalls=[],usableBed=null,restrictedBed=null;
function withBedShape(envelope,apply){
 const temp=[],keep=t=>{temp.push(t);return t};
 try{
  const outline=keep(new CS([envelope.shape],'EvenOdd'));
  const blocked=envelope.blocked.length?keep(new CS([envelope.blocked],'EvenOdd')):null;
  const open=blocked?keep(outline.subtract(blocked)):outline;
  if(open.isEmpty()||open.area()<.1)throw Error('Empty printer bed outline.');
  return apply({outline,blocked,open,keep})
 }finally{for(const t of temp.reverse())t.delete()}
}
function bedOverlays(p,w,h){
 for(const obj of bedWalls)dispose(obj);
 bedWalls=[];usableBed?.delete();usableBed=null;restrictedBed=null;
 if(!p?.envelope)return;
 try{
  withBedShape(p.envelope,({outline,blocked,open,keep})=>{
   const box=keep(CS.square([w,h],true));
   const paint=(part,color)=>{
    if(!part||part.isEmpty()||part.area()<.001)return;
    const g=geometry(keep(part.extrude(.01))),o=new T.Mesh(g,new T.MeshBasicMaterial({color}));
    o.position.z=-.03;scene.add(o);bedWalls.push(o)
   };
   paint(keep(box.subtract(outline)),0x191e28);
   if(blocked)paint(keep(blocked.intersect(outline)),0x8d4249);
   for(const ring of open.toPolygons()){
    const g=new T.BufferGeometry().setFromPoints(ring.map(([x,y])=>new T.Vector3(x,y,-.012)));
    const outline=new T.LineLoop(g,new T.LineBasicMaterial({color:0xa9b8cb}));
    scene.add(outline);bedWalls.push(outline)
   }
   usableBed=open.offset(.0005,'Round',2,12);
  });
 }catch{restrictedBed='Unable to verify this bed outline. Check the full editor.'}
}
function bedConflict(solid,keep){
 if(restrictedBed)return restrictedBed;
 if(!usableBed)return '';
 const footprint=keep(solid.project());
 if(footprint.isEmpty())return 'Unable to verify the printable footprint.';
 const outside=keep(footprint.subtract(usableBed));
 if(!outside.isEmpty()&&Math.abs(outside.area())>.00001)return 'Part extends outside the printable outline or into a red exclusion zone.';
 return ''
}
function fitsBedBox(a,b,x,y,gap=0){
 const [w,h]=dims(),left=a.x+x-gap,right=b.x+x+gap,front=a.y+y-gap,back=b.y+y+gap;
 if(left< -w/2||right>w/2||front< -h/2||back>h/2||restrictedBed)return false;
 if(!usableBed)return true;
 const rect=new CS([[[left,front],[right,front],[right,back],[left,back]]],'EvenOdd');
 try{const other=rect.subtract(usableBed);try{return other.isEmpty()||Math.abs(other.area())<1e-6}finally{other.delete()}}finally{rect.delete()}
}


let bedObjects;
 function adjustBed(){
  if(!bedObjects)return;
  const [w,h]=dims(),[bed,grid,edges,axes,...ticks]=bedObjects;
  bed.scale.set(w/220,h/220,1);edges.scale.copy(bed.scale);grid.scale.set(w/220,1,h/220);
  axes.position.set(-w/2,-h/2,0);
  ticks.forEach(o=>o.visible=w===220&&h===220);
  const p=window.boundPrinter;bedOverlays(p,w,h);
  el('plateLabel').textContent=(p?p.model:'AD5X')+'  /  '+w+' × '+h+' mm'+(p?.envelope?.blocked.length?' · red zone reserved':p&&!p.rect?' · shaped bed':'');
 }
 function setupView(){
 scene=new T.Scene();cam=new T.PerspectiveCamera(35,1,.1,8000);cam.up.set(0,0,1);cam.position.set(142,-219,186);
 renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio));viewport.append(renderer.domElement);
 controls=new OrbitControls(cam,renderer.domElement);controls.maxDistance=10000;controls.minDistance=3;controls.maxPolarAngle=Math.PI*.98;
 controls.addEventListener('change',render);
 const sun=new T.DirectionalLight(0xfff1de,2.25);sun.position.set(-125,-50,210);const rim=new T.DirectionalLight(0xc1d9ff,1.45);rim.position.set(15,150,80);
 scene.add(sun,rim,new T.HemisphereLight(0xf5f8ff,0x5d718a,1.6));
 const bed=new T.Mesh(new T.BoxGeometry(220,220,3),new T.MeshStandardMaterial({color:0x323b47,roughness:.85}));bed.position.z=-1.6;scene.add(bed);
 const grid=new T.GridHelper(220,22,0x84939e,0x535f70);grid.rotation.x=Math.PI/2;grid.position.z=-.05;scene.add(grid);
 const edges=new T.LineSegments(new T.EdgesGeometry(bed.geometry),new T.LineBasicMaterial({color:0x687888}));edges.position.copy(bed.position);scene.add(edges);
 function line(a,b,c){scene.add(new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(...a),new T.Vector3(...b)]),new T.LineBasicMaterial({color:c})))}
 for(let n=-110;n<=110;n+=5){
  line([n,-110,.01],[n,n%10?-109:-108,.01],0x93a3b5);line([-110,n,.01],[n%10?-109:-108,n,.01],0x93a3b5)
 }
 line([-110,-110,.15],[-80,-110,.15],0xfa8e61);line([-110,-110,.15],[-110,-80,.15],0x66e2c4);
 const axisHelper=new T.AxesHelper(21);axisHelper.position.set(-110,-110,0);scene.add(axisHelper);bedObjects=[bed,grid,edges,axisHelper,...scene.children.filter(o=>o.type==="Line")];adjustBed();
 new ResizeObserver(resize).observe(viewport);resize();
 wireEditing();
}
function render(){if(renderer&&view==='design'){renderer.render(scene,cam);drawHandles();drawRule()}}
function resize(){if(!renderer||!viewport.clientWidth)return;renderer.setSize(viewport.clientWidth,viewport.clientHeight,false);cam.aspect=viewport.clientWidth/viewport.clientHeight;cam.updateProjectionMatrix();render()}
function frame(mode='fit'){
 if(!controls)return;
 let center=bounds?bounds.getCenter(new T.Vector3()):new T.Vector3(),w=bounds?bounds.getSize(new T.Vector3()).length():210;
 let dir=mode==='top'?new T.Vector3(0,-.0001,1):mode==='iso'?new T.Vector3(142,-219,186).normalize():cam.position.clone().sub(controls.target).normalize();
 if(mode==='iso'){center.set(0,0,0);w=Math.max(dims()[0],dims()[1])*.76}
 cam.position.copy(center).addScaledVector(dir,Math.max(9,w*1.92/Math.min(cam.aspect,1)));controls.target.copy(center);controls.update();render();
}
function makeSolid(s,keep){
 let a;
 if(drilled(s)){
  const {center,length,low}=bore(s);
  const tool=s.thread?helicalTool(s,length,low,keep):keep(M.cylinder(length,s.w/2,s.w/2,96,true));
  return keep(keep(tool.rotate([0,s.ry,s.rz])).translate(center.toArray()))
 }
 if(s.type==='Box'){
  if(s.r>0){
   if(s.r*2>=Math.min(s.w,s.d))throw Error('Corner radius must be less than half the shortest side.');
   const square=keep(CS.square([s.w-2*s.r,s.d-2*s.r],true)),base=keep(square.offset(s.r,'Round',2,64));a=keep(base.extrude(s.h,0,0,[1,1],true))
  }else a=keep(M.cube([s.w,s.d,s.h],true));
 }else if(s.type==='Sphere')a=keep(keep(M.sphere(.5,64)).scale([s.w,s.d,s.h]));
 else if(s.type==='Sketch'){
  const poly=s.points?profile(s):s.path.trim().split(/\s+/).map(p=>p.split(',').map(Number));
  if(poly.length<3||poly.length>12000||poly.some(pt=>pt.length!==2||pt.some(v=>!validNum(v)||Math.abs(v)>500)))throw Error('Enter a polygon as X,Y pairs separated by spaces.');
  const cross=keep(new CS([poly],'EvenOdd'));a=keep(cross.extrude(s.h,0,0,[1,1],true));
 }else if(s.type==='Mesh'){
  const raw=new Float32Array(decode(s.mesh).buffer);
  if(!raw.length||raw.length%9||raw.some(x=>!Number.isFinite(x)))throw Error('Invalid triangle data.');
  let triVerts=Uint32Array.from({length:raw.length/3},(_,i)=>i);
  const source=new engine.Mesh({numProp:3,vertProperties:raw,triVerts});source.merge();
  a=keep(keep(M.ofMesh(source)).scale([s.w,s.d,s.h]));
 }else{
  a=s.thread&&s.type!=='Ring'?helicalTool(s,s.h,0,keep):keep(M.cylinder(s.h,s.w/2,s.type==='Cone'?0:s.w/2,s.type==='Hex'||hexNut(s)?6:96,true));
  if(s.type==='Ring'){
   if(s.bore>=outerWidth(s)||s.bore<=0)throw Error('Bore must be smaller than the outside width.');
   const inner=s.thread?helicalTool(s,s.h+.2,-.1,keep):keep(M.cylinder(s.h+.2,s.bore/2,s.bore/2,96,true));
   a=keep(a.subtract(inner));
  }
 }
 if(s.thread&&[s.flipx,s.flipy,s.flipz].filter(Boolean).length%2)a=keep(a.mirror([0,1,0]));
 if(s.flipx||s.flipy||s.flipz)a=keep(a.scale([s.flipx?-1:1,s.flipy?-1:1,s.flipz?-1:1]));
 a=keep(a.rotate([s.rx,s.ry,s.rz]));
 const min=a.boundingBox().min;registerPose(s,min[2]);return keep(a.translate([s.x,s.y,s.z-min[2]]));
}
function geometry(a){
 const m=a.getMesh(),g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(m.vertProperties.slice(),3));g.setIndex(new T.BufferAttribute(m.triVerts.slice(),1));
 const out=g.toNonIndexed();g.dispose();out.computeVertexNormals();out.computeBoundingBox();return out;
}
function dispose(o){if(o){scene.remove(o);o.geometry.dispose();o.material.dispose()}}
function drawOutlines(){
 for(const o of outlines)dispose(o);
 outlines=[];highlight=null;if(measuring||painting)return;
 for(const i of selectedIds()){
  if(!targets[i])continue;
  const lines=new T.EdgesGeometry(targets[i].geometry,22);
  const o=new T.LineSegments(lines,new T.LineBasicMaterial({color:items[i].cut?0x7cd7ff:0xffdeaf,transparent:true,opacity:.82,depthTest:false}));
  o.renderOrder=2;scene.add(o);outlines.push(o);
  if(i===idx)highlight=o
 }
}
function build(){
 plateKit.close();
 if(measuring)ruleMode(false);
 if(!ready)return;
 hideMenu();finish();for(const t of targets)dispose(t);targets=[];
 if(model)for(const o of model.children){o.geometry.dispose();o.material.dispose()}
 dispose(model);model=null;bounds=null;error='';meshGood=false;
 const trash=[],keep=o=>{trash.push(o);return o};
 try{
  const adds=[],cuts=[];
  let stock=null;
  solidBox.makeEmpty();
  for(const [i,s] of [...items.entries()].sort((a,b)=>Number(a[1].cut)-Number(b[1].cut))){
   let a=makeSolid(s,keep);if(a.isEmpty()||a.status()!=='NoError')throw Error('Check the geometry of '+s.name);
   (s.cut?cuts:adds).push(a);
   // Use the cut inside the stock for picking and rims, not the extended tool.
   let visible=a;
   if((drilled(s)||s.cut&&s.thread)&&adds.length){
    stock??=adds.length===1?adds[0]:keep(M.union(adds));
    const cut=keep(M.intersection([stock,a]));
    if(!cut.isEmpty()&&cut.status()==='NoError')visible=cut
   }
   const g=geometry(visible);
   let target=new T.Mesh(g,new T.MeshStandardMaterial({flatShading:true,side:T.DoubleSide,transparent:s.cut,opacity:s.cut ? 0.6 : 1,depthWrite:!s.cut}));
   target.userData.i=i;target.userData.top=a.boundingBox().max[2];targets[i]=target;if(!s.cut)solidBox.union(g.boundingBox);
  }
  if(!adds.length)throw Error(items.length?'Add a solid before using cuts.':'Choose a shape or import a closed STL or OBJ.');
  let a=stock??(adds.length===1?adds[0]:keep(M.union(adds)));
  if(cuts.length)a=keep(M.difference([a,...cuts]));
  if(a.isEmpty()||a.status()!=='NoError'||a.volume()<=0)throw Error('No solid remains. Check the cuts.');
  volume=a.volume();let g=geometry(a);bounds=g.boundingBox;
  const l=bounds.min,h=bounds.max;
  const [width,depth,height]=dims();
  meshGood=l.x>=-width/2-.0001&&l.y>=-depth/2-.0001&&l.z>=-.0001&&l.z<.01&&h.x<=width/2+.0001&&h.y<=depth/2+.0001&&h.z<=height+.0001;
  if(!meshGood)error='Place the part inside the '+dims().join(' × ')+' mm build volume.';
  else if(error=bedConflict(a,keep))meshGood=false;
  model=new T.Mesh(g,new T.MeshStandardMaterial({color:meshGood?0xe98745:0xc74c42,roughness:.62,metalness:.18,flatShading:true}));scene.add(model);colorDisplay();
 }catch(e){error=/manifold|mesh|topolog/i.test(e.message)?'The imported mesh must be a closed, watertight solid. '+e.message:e.message}
 finally{for(const obj of trash.reverse())obj.delete()}
 el('measure').textContent=model?bounds.getSize(new T.Vector3()).toArray().map(fmt).join(' × ')+' mm    /    '+fmt(volume/1000)+' cm³':'No printable solid';
 el('modelHint').textContent=error;drawOutlines();drawPanel();render();
}
function drawPanel(){
 if(painting)paintChoices();
 const pick=el('pickChannel');pick.disabled=!items.some((s,i)=>picked(i)&&!s.cut);
 const ch=window.materialPlan.get().colors[items[idx]?.channel||0];
 pick.textContent=pick.disabled?'Part color':'Color '+((items[idx]?.channel||0)+1);
 pick.style.borderLeft='8px solid '+(ch?.color||'#ef8845');
 let s=items[idx];
 el('partCount').textContent=peers.size?(peers.size+1)+' / '+items.length:items.length;
 el('parts').innerHTML=items.map((s,i)=>`<button class="${picked(i)?'selected':''}" aria-pressed="${picked(i)}" data-id="${i}"><i class="opdot ${s.cut?'cut':''}"></i><span class="clip">${esc(s.name)}</span></button>`).join('');
 el('parts').querySelectorAll('button').forEach(b=>{
  b.onclick=e=>selectPart(+b.dataset.id,e);const item=items[+b.dataset.id];if(!item.cut)b.querySelector('i').style.background=window.materialPlan.get().colors[item.channel||0]?.color||'#ef8845'
 });
 el('parts').querySelector('[data-id="'+idx+'"]')?.scrollIntoView({block:'nearest'});
 el('undoD').disabled=!history.length;el('redoD').disabled=!future.length;
 el('duplicate').disabled=el('removePart').disabled=!s;el('sliceLocal').disabled=active||!meshGood;el('saveSTL').disabled=!model;
 if(peers.size)return drawGroup();
 if(!s&&items.length){
  el('props').innerHTML='<h3>Select a part</h3><p>Ctrl-click to select individual parts or Shift-click a range in Parts.</p><button id="allParts">Select all parts</button>';
  on('allParts',selectAllParts);return
 }
 if(!s){el('props').innerHTML='<h3>Create your first part</h3><p>Start with a solid, then use holes to cut it. Open an STL, OBJ or saved design from your computer.</p><button id="example">Load mounting plate</button>';on('example',()=>{withHistory();example();build();frame();saveDraft()});return}
 const dim=(k,l,min=-500,max=500,step=.1,value=s[k])=>`<label>${l}<input type="number" min="${min}" max="${max}" step="${step}" data-field="${k}" value="${value}"></label>`;
 const round=['Cylinder','Cone','Hole','Hex','Ring'].includes(s.type);
 let controls=s.type==='Sketch'&&!s.points?`<label>Outline · X,Y in mm<textarea id="outline" rows="3">${esc(s.path)}</textarea></label>`:hexNut(s)?dim('w','Across flats',.1,500,.1,fmt(outerWidth(s))):round?dim('w',s.type==='Hex'?'Across points':s.thread&&s.type!=='Ring'?'Nominal Ø':'Diameter',.1):dim('w','Width X',.1)+dim('d','Depth Y',.1);
 if(!drilled(s)||s.blind)controls+=dim('h',drilled(s)?'Depth':s.type==='Sketch'?'Extrusion':'Height',.1);
 if(s.type==='Sketch')controls+='<button id="editSketch">Edit sketch</button>';
 if(s.type==='Box')controls+=dim('r','Corner radius',0);
 if(s.type==='Ring')controls+=dim('bore',s.thread?'Nominal Ø':'Bore',.1);
 el('props').innerHTML=`<div class="eyebrow">${hexNut(s)?'Hex nut':esc(s.type)} &nbsp; / &nbsp; ${idx+1}</div><label>Name<input id="itemName" maxlength="48" value="${esc(s.name)}"></label>
 <div class="switch" style="margin:9px 0"><button class="${s.cut?'':'selected'}" id="solid">Solid</button><button class="${s.cut?'selected':''}" id="cut">Cut</button></div>
 ${threadable(s)?'<button id="threadEdit">'+(s.thread?'Edit threads · '+threadLabel(s):'Add threads')+'</button>':''}
 ${s.thread?'<button id="threadMate">'+(female(s)?'Add matching post':'Make a nut')+'</button>':''}
 ${holePart(s)?holePanel(s):''}
 <h3>Size · mm</h3><div class="dimensions">${controls}</div>
 ${s.thread&&(!drilled(s)||s.blind)?'<div id="pitchInfo" title="Height adds or removes turns. Change pitch in Edit threads.">'+threadSpan(s)+'</div>':''}
 ${s.type==='Mesh'?'<label><input type="checkbox" id="linkDims" checked>Lock proportions</label>':''}
 <h3>${drilled(s)?'Pivot · mm':'Position'}</h3><div class="dimensions triple">${dim('x','X')+dim('y','Y')+dim('z',drilled(s)?'Z':'Base Z')}</div>
 <div class="row"><button id="centerPart">Bed center</button><button id="drop">On bed</button></div>
 ${placementPanel()}
 <h3>Rotation · degrees</h3><div class="dimensions triple">${['rx','ry','rz'].map(k=>dim(k,k[1].toUpperCase(),-360,360,1)).join('')}</div>
 <div class="row"><button id="turnX">X +90°</button><button id="turnY">Y +90°</button><button id="turnZ">Z +90°</button></div>
 <p class="muted">Right-click for tools. Drag the top or blue handle for height. Drag corners to stretch. All cuts subtract from the combined solids.</p>`;
 if(!s.cut&&meshGood){
  const b=document.createElement('button');b.id='advancedEdit';b.className='kitEdit';b.textContent='Edit in advanced tools';b.onclick=()=>openWorkshop(null,s);
  if(s.source)el('props').prepend(b);else el('props').append(b)
 }
 if(isKit(s)){
  const b=document.createElement('button');b.id='kitEdit';b.className='kitEdit';b.textContent='Edit Workshop dimensions';b.onclick=()=>plateKit.edit(s);
  el('props').prepend(b);
  if(hasLid(s)){
   const lid=document.createElement('button');lid.id='kitLid';lid.className='kitEdit';lid.textContent='Make fitted lid';lid.onclick=()=>plateKit.lid(s);b.after(lid)
  }
 }
 connectPlacement();
 if(threadable(s))on('threadEdit',openThreads);
 if(el('threadMate'))on('threadMate',()=>addMate());
 if(holePart(s))connectHole(s);
 if(drilled(s)){
  el('turnX').parentElement.hidden=true;
  el('props').querySelector('input[data-field=rx]').parentElement.parentElement.hidden=true;
  el('props').querySelector('input[data-field=rx]').parentElement.parentElement.previousElementSibling.hidden=true;
  el('props').querySelector('p').textContent='The hole rotates around this point. Use Place on face to reset its direction and cut through all intersecting solids.'
 }
 on('solid',solidInstead);on('cut',()=>change(s.type==='Ring'?{cut:true,thread:null}:{cut:true}));
 on('centerPart',()=>change({x:0,y:0}));on('drop',()=>change({z:0}));
 for(let k of ['X','Y','Z'])on('turn'+k,()=>{const a='r'+k.toLowerCase();change({[a]:(s[a]+90)%360})});
 el('itemName').onchange=e=>change({name:e.target.value.trim()||s.type});
 if(el('editSketch'))on('editSketch',()=>openSketch(s));
 if(el('outline'))el('outline').onchange=e=>change({path:e.target.value});
 el('props').querySelectorAll('input[data-field]').forEach(input=>{
  input.onkeydown=e=>{if(e.key==='Enter')input.blur()};
  input.onchange=()=>{
   const k=input.dataset.field,v=+input.value,flats=hexNut(s)&&k==='w';
   if(input.value===''||!validNum(v)||v<+input.min||v>+input.max){toast('Allowed range '+input.min+' to '+input.max);input.value=flats?fmt(outerWidth(s)):s[k];return}
   let next={[k]:v};
   if(s.thread&&k==='h'){
    try{threadLayout(s,drilled(s)?bore({...s,h:v}).length:v+(s.type==='Ring'?.2:0))}
    catch(err){toast(err.message);input.value=s.h;return}
   }
   if(round&&k==='w')next.d=next.w=flats?v/flatRatio:v;
   if(s.type==='Ring'&&(k==='w'||k==='bore')){
    const proposed={...s,...next};
    if(proposed.w<minWidth(proposed)){
     toast('Increase the outside width or reduce the bore.');input.value=flats?fmt(outerWidth(s)):s[k];return
    }
   }
   if(el('linkDims')?.checked&&['w','d','h'].includes(k))for(let dim of ['w','d','h'])next[dim]=fmt(s[dim]*v/s[k]);
   change(next);
  }
 });
}
function edit(b){el('props').hidden=!b;el('sliceFields').hidden=b||!!window.boundPrinter;el('profileStatus').hidden=b||!window.boundPrinter;el('editTab').classList.toggle('selected',b);el('sliceTab').classList.toggle('selected',!b);el('props').parentNode.scrollTop=0;if(ready)drawHandles()}
on('editTab',()=>edit(true));on('sliceTab',()=>edit(false));
el('tools').innerHTML=Object.entries(shapeIcons).map(([k,d])=>`<button data-shape="${k}"><svg viewBox="0 0 32 32"><path d="${d}"/></svg>${k}</button>`).join('');
el('tools').querySelectorAll('button').forEach(b=>b.onclick=()=>{
 if(!ready)return;let k=b.dataset.shape;if(k==='Sketch')return openSketch();
 if(items.length>=200)return toast('This editor supports 200 features.');
 let s=newPart(k,k==='Hole'?{w:8,d:8,z:-1,h:Math.max(12,(bounds?.max.z||0)+2)}:{});
 s.name=k+' '+(items.filter(t=>t.type===k).length+1);edit(true);transact([...items,s],items.length);
 if(items.length===1)frame()
});
el('tools').insertAdjacentHTML('beforeend','<button id="markOpen"><svg viewBox="0 0 32 32"><path d="M4 11V5H28V11M16 5V27M10 27H22"/></svg>Text</button><button id="svgOpen"><svg viewBox="0 0 32 32"><path d="M4 26L16 4L28 26L16 20Z M16 4V20"/></svg>SVG</button>');
on('markOpen',()=>openMark());on('svgOpen',()=>el('svgFile').click());
el('svgFile').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(file)try{await importFile(file)}catch(err){toast(err.message)}};
function stl(bed,source=model.geometry){
 if(!model)throw Error('No model to export.');
 const mesh=new T.Mesh(source);
 if(bed)mesh.position.set(110,110,0);
 mesh.updateMatrixWorld(true);const v=new STLExporter().parse(mesh,{binary:true});
 // Bed translation rounds coordinates to float32. Do not emit triangles
 // if two distinct input vertices collapsed to one exported position.
 const bytes=new Uint8Array(v.buffer);
 const same=(a,b)=>v.getFloat32(a,true)===v.getFloat32(b,true)&&v.getFloat32(a+4,true)===v.getFloat32(b+4,true)&&v.getFloat32(a+8,true)===v.getFloat32(b+8,true);
 let end=84;
 for(let offset=84;offset<bytes.length;offset+=50){
  const a=offset+12,b=a+12,c=b+12;
  if(same(a,b)||same(a,c)||same(b,c))continue;
  if(end!==offset)bytes.copyWithin(end,offset,offset+50);
  end+=50
 }
 v.setUint32(80,(end-84)/50,true);
 return encode(bytes.subarray(0,end));
}
function needsProfile(){return items.some(s=>!s.cut&&(s.channel||s.paint?.length))||Object.keys(window.materialPlan.get().colors[0]?.stocks||{}).length||window.materialPlan.get().colors[0]?.nozzle!=='0.4'||window.materialPlan.get().mode!=='AD5X'}
function slice(){
 if(window.boundPrinter){if(!meshGood||active)return;if(el('runProfile').disabled)return toast('Wait for the profile to load.');el('runProfile').click();return}
 if(needsProfile()){switchTo('library');toast('Use Slice current design for color jobs. Check the printer profile first.');return}
 if(!meshGood||active)return;
 edit(false);
 for(let [k] of settings)if(!el('opt_'+k).reportValidity())return;
 el('resultNote').textContent='Building the plate…';el('sliceLocal').disabled=true;
 try{send('modelSlice',{stl:stl(true),settings:options(),name:el('partName').value});saveDraft()}
 catch(e){el('sliceLocal').disabled=false;toast(e.message)}
}
on('sliceLocal',slice);
on('duplicate',clonePicked);
on('removePart',()=>transact(items.filter((_,i)=>!picked(i)),selectedIds()[0]-1));
on('newPart',()=>{if(!items.length||confirm('Start an empty design? Save a separate copy first if needed.')){backupOld('Before New');transact([],-1);el('partName').value='Untitled part';saveDraft();edit(true);frame('iso')}});
on('loadPart',()=>el('designFile').click());
on('undoD',()=>undo(history,future));on('redoD',()=>undo(future,history));
on('savePart',()=>send('designSave',{design:deckDocument(),name:el('partName').value}));
import {exportMenu} from './model-export.js';
const exportGeometry=exportMenu({get:el,send,encode,decode,readModel:()=>({model,bounds}),stl,section:z=>{
 const tmp=[],keep=o=>{tmp.push(o);return o};
 try{
  const pos=[],neg=[];
  for(const s of items)(s.cut?neg:pos).push(makeSolid(s,keep));
  const solid=keep(M.union(pos));
  const final=neg.length?keep(M.difference([solid,...neg])):solid;
  return keep(final.slice(z)).toPolygons()
 }finally{for(const o of tmp.reverse())o.delete()}
}});
el('partName').onchange=saveDraft;el('sliceFields').onchange=saveDraft;
for(let [id,k] of [['iso','iso'],['fit','fit'],['topView','top']])on(id,()=>frame(k));
window.addEventListener('keydown',e=>{
 if(view!=='design'||document.querySelector('dialog[open]')||el('palette').open||el('modal').open||pad.open||versions.open||threadDialog.open)return;
 if(e.key==='Escape'){if(measuring)ruleMode(false);if(painting)endPainting();hideMenu();finish();return}
 if(action?.kind==='move'&&e.key.toLowerCase()==='z'){e.preventDefault();setMode('z');return}
 if(action||['TEXTAREA','SELECT','INPUT'].includes(e.target.tagName))return;
 if(!menu.hidden&&['Enter',' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
 if(!menu.hidden)hideMenu();
 if(!e.ctrlKey&&e.key==='q'){e.preventDefault();ruleMode(!measuring);return}
  if(e.ctrlKey&&e.key==='a'){e.preventDefault();selectAllParts();return}
 if(e.ctrlKey&&e.key==='v'&&clipboardPart){e.preventDefault();pastePicked();return}
 if(items[idx]){
  if(!e.ctrlKey&&e.key==='m'){e.preventDefault();begin('move',null);return}
  if(e.ctrlKey&&e.key==='d'){e.preventDefault();clonePicked();return}
  if(e.ctrlKey&&e.key==='c'){e.preventDefault();copyPicked();return}
  if(e.key==='F2'&&!peers.size){e.preventDefault();edit(true);el('itemName').select();return}
 }
 if(e.ctrlKey&&['s','z','y'].includes(e.key)){e.preventDefault();el({s:'savePart',z:'undoD',y:'redoD'}[e.key]).click()}
 if(e.key==='Delete'&&idx>=0)el('removePart').click()
});
// Import sanitized triangular geometry. Settings from a foreign project do
// not enter the live printer profile, even if this file also contains G-code.
let importId=0,assemblyIn=null;
async function requestModel(file){
 if(file.size>32*1024*1024)throw Error('Use a model 3MF up to 32 MB. Split larger projects into plates first.');
 const ticket=++importId;
 assemblyIn=null;el('modelName').textContent=file.name.slice(0,120);
 el('modelReport').textContent='Reading the assembly…';el('modelOptions').hidden=true;
 el('modelError').textContent='';el('modelApply').disabled=true;el('modelPick').showModal();
 const data=new Uint8Array(await file.arrayBuffer());
 if(ticket!==importId)return;
 send('readModel',{ticket,data:data.toBase64?data.toBase64():encode(data)})
}
function assemblyReceived(m){
 if(m.ticket!==importId||!el('modelPick').open)return;
 if(m.text){el('modelReport').textContent=m.text;return}
 assemblyIn=m.result;
 const chooser=el('incomingPlate'),ids=[...new Set(m.result.parts.map(p=>p.plate))].sort((a,b)=>(!a)-(!b)||a-b);
 chooser.replaceChildren(...ids.map(id=>new Option((id?'P'+id+' · ':'')+m.result.plates[id],String(id))));
 el('modelWarnings').replaceChildren(...m.result.warnings.map(t=>{const p=document.createElement('p');p.textContent=t;p.className='warn';return p}));
 el('modelOptions').hidden=false;
 el('modelAction').value='replace';el('flatImport').checked=false;
 el('modelAction').options[1].disabled=items.length===0;showIncoming()
}
const incoming=()=>assemblyIn?.parts.filter(s=>s.plate===+el('incomingPlate').value)||[];
function showIncoming(){
 el('incomingList').replaceChildren(...incoming().map(s=>{
  const line=document.createElement('label'),box=document.createElement('input'),dot=document.createElement('i'),name=document.createElement('strong'),text=document.createElement('span');
  box.type='checkbox';box.checked=true;box.onchange=describeImport;
  dot.style.background=s.color||'var(--grey)';name.textContent=(s.cut?'Cut · ':'')+s.name;
  text.textContent=s.high.map((v,k)=>fmt(v-s.low[k])).join(' × ')+' mm';
  line.append(box,dot,name,text);return line
 }));
 describeImport()
}
function importPlan(){
 if(!assemblyIn)throw Error('Choose a 3MF model.');
 const boxes=el('incomingList').querySelectorAll('input'),parts=incoming().filter((p,i)=>boxes[i]?.checked);
 const solids=parts.filter(s=>!s.cut);if(!solids.length)throw Error('Select at least one solid.');
 const adding=el('modelAction').value==='add',flatten=el('flatImport').checked;
 if(parts.length+(adding?items.length:0)>200)throw Error('The workspace can contain up to 200 parts.');
 const low=[0,1,2].map(i=>Math.min(...solids.map(s=>s.low[i]))),high=[0,1,2].map(i=>Math.max(...solids.map(s=>s.high[i])));
 const sizes=high.map((v,i)=>v-low[i]);
 if(sizes.some(v=>v>5000))throw Error('Choose a smaller group of parts.');
 const centerX=(low[0]+high[0])/2,centerY=(low[1]+high[1])/2;
 let shift=0;
 if(adding&&bounds){
  const right=bounds.max.x+sizes[0]/2+4,left=bounds.min.x-sizes[0]/2-4;
  if(right+sizes[0]/2<=dims()[0]/2)shift=right;
  else if(left-sizes[0]/2>=-dims()[0]/2)shift=left;
  else throw Error('No room beside the current model. Move it aside or open this as a new design.')
 }
 const old=materialPlan.get(),palette=adding?old:{mode:'AD5X',colors:[]};
 const occupied=new Set(adding?window.designBridge.used():[]),slots=new Map();
 const choose=s=>{
  if(flatten||s.cut)return 0;
  const color=s.color?.toUpperCase()||'';
  const id=[s.channel>0?s.channel:'',color,s.head,s.nozzle].join('/');
  if(slots.has(id))return slots.get(id);
  let ch=adding&&color?palette.colors.findIndex(c=>c?.color?.toUpperCase()===color):-1;
  if(ch<0&&s.channel>=1&&s.channel<=24&&!occupied.has(s.channel-1))ch=s.channel-1;
  if(ch<0){ch=0;while(occupied.has(ch))ch++}
  if(ch>=24)throw Error('More than 24 materials. Select fewer parts or use one color.');
  if(!occupied.has(ch))palette.colors[ch]={color:color||old.colors[ch]?.color,head:s.head||1,nozzle:s.nozzle||window.boundPrinter?.nozzle||'0.4'};
  occupied.add(ch);slots.set(id,ch);return ch
 };
 const shapes=parts.map(s=>{
  const [w,d,h]=s.high.map((v,k)=>v-s.low[k]);
  const x=(s.low[0]+s.high[0])/2-centerX+shift,y=(s.low[1]+s.high[1])/2-centerY,z=s.low[2]-low[2];
  return newPart('Mesh',{name:s.name,w,d,h,x,y,z,cut:s.cut,channel:choose(s),mesh:s.data})
 });
 if(!adding&&flatten)palette.colors=[{color:old.colors[0]?.color,head:1,nozzle:window.boundPrinter?.nozzle||'0.4'}];
 if(palette.mode==='AD5X'&&(palette.colors.length>4||palette.colors.some(c=>c?.head>1||!['0.25','0.4','0.6','0.8'].includes(c?.nozzle))))palette.mode='Custom';
 return {shapes,adding,palette,sizes,count:parts.reduce((v,p)=>v+p.faces,0),colors:new Set(shapes.filter(s=>!s.cut).map(s=>s.channel)).size}
}
function describeImport(){
 el('modelError').textContent='';el('modelApply').disabled=true;
 try{
  const {shapes,sizes,count,colors}=importPlan();
  el('modelReport').textContent=shapes.length+' parts · '+colors+' colors · '+count.toLocaleString()+' triangles · '+sizes.map(fmt).join(' × ')+' mm';
  el('modelApply').disabled=false;
  if(sizes.some((v,i)=>v>dims()[i]+.001))el('modelError').textContent='Larger than the active bed. Resize or choose another printer before slicing.'
 }catch(e){el('modelReport').textContent=e.message}
}
el('modelPick').onclose=()=>{if(!el('modelPick').open){importId++;assemblyIn=null;el('incomingList').replaceChildren()}};
on('closeModel',()=>el('modelPick').close());
el('incomingPlate').onchange=showIncoming;el('flatImport').onchange=el('modelAction').onchange=describeImport;
on('toggleIncoming',()=>{
 const checks=[...el('incomingList').querySelectorAll('input')],all=checks.every(c=>c.checked);
 for(const c of checks)c.checked=!all;describeImport()
});
on('modelApply',()=>{
 try{
  const {shapes,adding,palette}=importPlan();
  for(const s of shapes){
   const temp=[];try{
    const a=makeSolid(s,o=>{temp.push(o);return o});
    if(a.status()!=='NoError'||a.isEmpty()||a.volume()<=0)throw Error('Open or inverted mesh')
   }catch{throw Error('Check '+s.name+'. A closed printable solid is required. Deselect this part or repair it in Advanced.')}
   finally{for(const o of temp.reverse())o.delete()}
  }
  if(!adding)backupOld('Before opening 3MF');
  if(painting)endPainting();
  withHistory();const offset=adding?items.length:0;
  items=adding?[...items,...shapes]:shapes;
  if(!adding)el('partName').value=el('modelName').textContent.replace(/\.3mf$/i,'').slice(0,48);
  materialPlan.restore(palette);
  setSelection(offset,shapes.slice(1).map((_,i)=>offset+1+i));
  el('modelPick').close();edit(true);build();saveDraft();frame('fit');
  toast('Imported '+shapes.length+' parts at original scale. Check the hardware plan in Manage colors.')
 }catch(e){el('modelError').textContent=e.message}
});

import {mountWorkshop} from './workshop-bridge.js';
import {mountPlateTools,workshopSource,kitScale,isKit,hasLid} from './plate-tools.js';
// Render a temporary, local view of the part without moving the plate camera.
let kitPreview=null,kitScene,kitCam,kitOrbit;
function paintKit(){
 if(!kitPreview)return;
 const src=renderer.domElement,out=el('kitCanvas'),ctx=out.getContext('2d');
 const h=Math.min(src.height,src.width*.75),w=h*4/3;
 if(!h)return;
 const half=1.14*src.height/h;
 kitCam.top=half;kitCam.bottom=-half;kitCam.right=half*src.width/src.height;kitCam.left=-kitCam.right;
 kitCam.updateProjectionMatrix();
 try{
  renderer.render(kitScene,kitCam);
  ctx.clearRect(0,0,out.width,out.height);
  ctx.drawImage(src,(src.width-w)/2,(src.height-h)/2,w,h,0,0,out.width,out.height)
 }finally{render()}
}
function clearPreview(){
 if(kitPreview){
  kitScene.remove(kitPreview);kitPreview.geometry.dispose();kitPreview.material.dispose();kitPreview=null;
  el('kitCanvas').getContext('2d').clearRect(0,0,600,450)
 }
 if(ready)render()
}
function previewPart(solid){
 if(!kitScene){
  kitScene=new T.Scene();
  for(const light of scene.children.filter(o=>o.isLight))kitScene.add(light.clone());
  kitCam=new T.OrthographicCamera(-1,1,1,-1,.01,20);
  kitCam.position.set(3,-5,4);kitCam.up.set(0,0,1);
  kitOrbit=new OrbitControls(kitCam,el('kitCanvas'));
  kitOrbit.enablePan=kitOrbit.enableZoom=false;
  kitOrbit.addEventListener('change',paintKit);kitOrbit.update()
 }
 const g=geometry(solid),size=g.boundingBox.getSize(new T.Vector3());
 g.center();
 kitPreview=new T.Mesh(g,new T.MeshStandardMaterial({color:0x52c8b0,flatShading:true,roughness:.65}));
 kitPreview.scale.setScalar(2/Math.max(.01,Math.hypot(size.x*.75,size.y,size.z)));
 kitScene.add(kitPreview);paintKit()
}
function placeWorkshop(box){
 const [width,depth,height]=dims(),size=box.getSize(new T.Vector3());
 if(size.z>height+.0001||size.x>width+.0001||size.y>depth+.0001)throw Error('Reduce the size to fit the active printer.');
 const obstacles=targets.filter(Boolean).map(t=>t.geometry.boundingBox).filter(Boolean);
 const xs=new Set([0]),ys=new Set([0]),gap=3;
 for(const b of obstacles){
  xs.add(b.min.x-gap-box.max.x);xs.add(b.max.x+gap-box.min.x);
  ys.add(b.min.y-gap-box.max.y);ys.add(b.max.y+gap-box.min.y)
 }
 const candidates=[];
 const possible=(x,y)=>Math.abs(x)<=width&&Math.abs(y)<=depth&&x+box.min.x>=-width/2&&x+box.max.x<=width/2&&y+box.min.y>=-depth/2&&y+box.max.y<=depth/2;
 for(const x of xs)for(const y of ys)if(possible(x,y))candidates.push([x,y]);
 candidates.sort(([x,y],[u,v])=>x*x+y*y-u*u-v*v);
 const fits=([x,y])=>obstacles.every(b=>x+box.min.x>=b.max.x+gap-.0001||x+box.max.x<=b.min.x-gap+.0001||y+box.min.y>=b.max.y+gap-.0001||y+box.max.y<=b.min.y-gap+.0001)&&fitsBedBox(box.min,box.max,x,y);
 for(const point of candidates)if(fits(point))return point;
 if(usableBed)for(let x=-width/2-box.min.x;x<=width/2-box.max.x;x+=Math.max(2,width/35))
  for(let y=-depth/2-box.min.y;y<=depth/2-box.max.y;y+=Math.max(2,depth/35))if(fits([x,y]))return [x,y];
 throw Error('No clear space on this plate. Move a part, reduce the size or add a plate.')
}
function prepareFeature(stages,kit,label,previous){
 const trash=[],keep=o=>{trash.push(o);return o};
 try{
  let body;
  for(const stage of stages){
   const solids=body?[body]:[],tools=[];
   for(const n of stage){
    const {w,d,h,r}=n.params;
    const base=n.kind==='box'?M.cube([w,d,h],true):n.kind==='cylinder'?M.cylinder(h,r,r,96,true):null;
    if(!base)throw Error('Unsupported Workshop shape.');
    const solid=keep(keep(base).translate(n.position));
    (n.role==='hole'?tools:solids).push(solid)
   }
   body=solids.length===1?solids[0]:keep(M.union(solids));
   if(tools.length)body=keep(M.difference([body,...tools]));
   if(body.isEmpty()||body.status()!=='NoError'||body.volume()<=0)throw Error('Check these dimensions.')
  }
  const geo=geometry(body);
  const [w,d,h]=geo.boundingBox.getSize(new T.Vector3()).toArray().map(n=>Math.round(n*10000)/10000);
  geo.center();geo.scale(1/w,1/d,1/h);
  kit.nominal=[w,d,h];
  const [sx,sy,sz]=kitScale(previous);
  const part=newPart('Mesh',{name:label,channel:0,...previous,w:w*sx,d:d*sy,h:h*sz,kit,mesh:encode(new Uint8Array(geo.attributes.position.array.buffer))});
  geo.dispose();
  if(!previous){
   [part.x,part.y]=placeWorkshop(new T.Box3(new T.Vector3(-w/2,-d/2,0),new T.Vector3(w/2,d/2,h)));
  }
  const fitted=makeSolid(part,keep),bb=fitted.boundingBox();
  if(fitted.status()!=='NoError'||fitted.isEmpty()||fitted.volume()<=0)throw Error('The generated shape is not a closed solid.');
  if(bb.min[2]<-.0001||bb.max[2]>dims()[2]+.0001||!fitsBedBox(new T.Vector3(...bb.min),new T.Vector3(...bb.max),0,0))throw Error('Part crosses the printable area. Reduce its size or move it first.');
  if(previous){
   const solids=[],cuts=[];
   for(const item of items)(item.cut?cuts:solids).push(item===previous?fitted:makeSolid(item,keep));
   if(!solids.length)throw Error('Select a solid to edit.');
   let display=keep(M.union(solids));
   if(cuts.length)display=keep(M.difference([display,...cuts]));
   if(display.isEmpty()||display.status()!=='NoError')throw Error('Check the cuts on this part.')
  }
  previewPart(fitted);
  return part
 }finally{for(const o of trash.reverse())o.delete()}
}
function commitWorkshop(parts,previous=null){
 if(active||deckJob||!ready)throw Error('Wait for the active job.');
 if(previous&&!items.includes(previous))throw Error('Select the original part again.');
 const next=previous?items.map(s=>s===previous?parts[0]:s):[...items,...parts];
 if(next.length>200)throw Error('This plate supports 200 parts.');
 const offset=previous?items.indexOf(previous):items.length;
 const doc=deckDocument();doc.items=next;validatedParts(doc);
 if(JSON.stringify(doc).length>120000000)throw Error('The combined project is too large. Save the current project before starting another.');
 if(measuring)ruleMode(false);if(painting)endPainting();
 const before=historyState(),redo=future.slice(),past=history.slice();
 plateKit.close();
 transact(next,offset,parts.slice(1).map((_,i)=>offset+i+1));
 if(!meshGood){
  const reason=error;
  items=before.items;setSelection(before.idx,before.others,before.rangeAnchor);history.splice(0,history.length,...past);future.splice(0,future.length,...redo);
  build();saveDraft();throw Error(reason||'Check the build volume.')
 }
 edit(true);frame('fit');
}
el('plateCheckClose').onclick=()=>el('plateCheck').close();
function checkWorkshopPlate(){
 if(!ready||active||deckJob)return toast('Wait for the current operation to finish.');
 const report=el('plateCheckResult'),trash=[],keep=v=>{trash.push(v);return v};
 report.replaceChildren();
 function row(name,value){
  const line=document.createElement('div'),label=document.createElement('span'),v=document.createElement('strong');
  label.textContent=name;v.textContent=value;line.append(label,v);report.append(line)
 }
 try{
  row('Printable area',dims().join(' × ')+' mm');
  if(!meshGood)throw Error(error||'Add a closed solid on the plate.');
  const adds=[],cuts=[];
  for(const item of items)(item.cut?cuts:adds).push(makeSolid(item,keep));
  const union=keep(M.union(adds)),body=cuts.length?keep(M.difference([union,...cuts])):union;
  if(body.status()!=='NoError'||body.isEmpty())throw Error('Check intersecting faces or cuts.');
  const pieces=body.decompose().map(keep).filter(v=>v.volume()>0);
  const floating=pieces.filter(v=>v.boundingBox().min[2]>.01);
  row('Model size',bounds.getSize(new T.Vector3()).toArray().map(fmt).join(' × ')+' mm');
  row('Solid volume',fmt(volume/1000)+' cm³');
  row('Parts and cuts',adds.length+' solid · '+cuts.length+' cut');
  row('Separate bodies',String(pieces.length));
  row('Build volume','Fits the active plate');
  if(floating.length)throw Error(floating.length+' bodies above the bed. Check placement and supports.');
  row('Bed contact','All bodies reach the bed')
 }catch(e){row('Review',e.message);report.lastChild.className='plateWarning'}
 finally{for(const v of trash.reverse())v.delete()}
 el('plateCheck').showModal()
}
const plateKit=mountPlateTools({
 check:checkWorkshopPlate,
 toast,preview:prepareFeature,clear:clearPreview,selection:()=>!peers.size?items[idx]:null,
 begin(){
  if(!ready||deckJob||active)return false;
  if(measuring)ruleMode(false);if(painting)endPainting();finish();hideMenu();edit(true);return true
 },
 apply:(part,previous)=>commitWorkshop([part],previous),
 advanced:(which,s)=>openWorkshop(which,s)
});
window.addEventListener('studioPage',()=>plateKit.close());
for(const id of ['workshopOpen','openVersions'])el(id).addEventListener('click',()=>plateKit.close(),true);

function workshopPlate({parts,name},here=false,previous=null){
 if(!here&&decks.length>=20)throw Error('This design already has 20 plates.');
 if(!Array.isArray(parts)||!parts.length||parts.length>200)throw Error('Choose 1 to 200 parts.');
 let total=0;
 const box=new T.Box3(), meshes=[],trash=[];
 try{
  for(const part of parts){
   const data=part.buffer;
   if(!(data instanceof ArrayBuffer)||data.byteLength<134||(total+=data.byteLength)>35000000||
     84+50*new DataView(data).getUint32(80,true)!==data.byteLength)throw Error('Invalid or oversized binary STL.');
   const geo=new STLLoader().parse(data);trash.push(geo);
   if(geo.attributes.position.array.some(n=>!Number.isFinite(n)))throw Error('Invalid model coordinates.');
   geo.computeBoundingBox();box.union(geo.boundingBox);
   meshes.push({geo,source:part.source,name:String(part.name||'Part').slice(0,48)})
  }
  const origin=box.getCenter(new T.Vector3());origin.z=box.min.z;
  const solids=meshes.map(({geo,name,source})=>{
   const center=geo.boundingBox.getCenter(new T.Vector3()).sub(origin);
   const {x:w,y:d,z:h}=geo.boundingBox.getSize(new T.Vector3());
   if(Math.min(w,d,h)<.01||Math.max(w,d,h)>5000)throw Error('Check the size of '+name+'.');
   geo.center();geo.scale(1/w,1/d,1/h);
   const s=newPart('Mesh',{name,source,nominal:[w,d,h],w,d,h,x:center.x,y:center.y,z:center.z-h/2,channel:0,
    mesh:encode(new Uint8Array(geo.attributes.position.array.buffer))});
   const temp=[];
   try{
    const body=makeSolid(s,o=>{temp.push(o);return o});
    if(body.status()!=='NoError'||body.isEmpty()||body.volume()<=0)throw Error();
   }catch{throw Error(name+' must be a closed solid. Check holes and intersections in Workshop.')}
   finally{for(const o of temp.reverse())o.delete()}
   return s
  });
  if(previous){
   const s=solids[0];
   if(solids.length!==1||!s.source||!items.includes(previous))throw Error('Select a single part again.');
   const {x,y,z,rx,ry,rz,flipx,flipy,flipz,channel,name}=previous;
   Object.assign(s,{x,y,z,rx,ry,rz,flipx,flipy,flipz,channel,name});
   if(previous.kit?.nominal||previous.source&&previous.nominal)for(const [i,key] of ['w','d','h'].entries())s[key]*=previous[key]/(previous.kit?.nominal||previous.nominal)[i];
   commitWorkshop([s],previous);return
  }
  if(here){
   box.translate(origin.clone().negate());
   const [dx,dy]=placeWorkshop(box);
   for(const s of solids){s.x+=dx;s.y+=dy}
   commitWorkshop(solids);return
  }
  const priorDeck=deckIndex;
  if(measuring)ruleMode(false);if(painting)endPainting();
  collectDecks();
  const doc={...decks[priorDeck].doc,items:solids,name:String(name||'Workshop').slice(0,48)};
  validatedParts(doc);
  if(JSON.stringify(decks.map(d=>d.doc)).length+JSON.stringify(doc).length>120000000)
   throw Error('Save this workspace and start a smaller project first.');
  decks.push({doc});
  try{
   loadDeck(decks.length-1);
   if(!meshGood)throw Error(error||'Check the active build volume.');
   frame('iso');saveDraft()
  }catch(e){decks.pop();loadDeck(priorDeck);throw e}
 }finally{for(const g of trash)g.dispose()}
}
const openWorkshop=mountWorkshop({
 workshopSource,
 ready:copy=>ready&&!active&&!deckJob&&(!copy||meshGood),
 copy(part){
  if(!part)return {name:el('partName').value,buffer:decode(stl(false)).buffer};
  const trash=[];
  let g;
  try{
   const local={...part,x:0,y:0,z:0,rx:0,ry:0,rz:0,flipx:false,flipy:false,flipz:false};
   g=geometry(makeSolid(local,o=>{trash.push(o);return o}));
   return {name:part.name,buffer:decode(stl(false,g)).buffer}
  }finally{g?.dispose();for(const o of trash.reverse())o.delete()}
 },
 receive:workshopPlate,toast
});

async function importFile(file){
 if(!ready||!file)return;
 if(file.name.toLowerCase().endsWith('.svg')){
  if(file.size>524288)throw Error('Choose a filled SVG smaller than 512 KB.');
  return openMark({groups:svgGroups(await file.text()),name:file.name.slice(0,-4).slice(0,48)})
 }
 if(file.name.toLowerCase().endsWith('.3mf'))return requestModel(file);
 if(file.size>(file.name.toLowerCase().endsWith('.brutal')?128000000:64000000))throw Error('Choose a smaller file. Designs support 128 MB, other models 64 MB.');
 if(file.name.toLowerCase().endsWith('.brutal')){
  const obj=JSON.parse(await file.text());
  if((items.length||decks.length>1)&&!confirm('Replace this workspace and its plates with the saved design?'))return;
  backupOld('Before opening');restoreDecks(obj);history.length=future.length=0;build();saveDraft();frame();return;
 }
 let geo;
 if(file.name.toLowerCase().endsWith('.stl'))geo=new STLLoader().parse(await file.arrayBuffer());
 else if(file.name.toLowerCase().endsWith('.obj')){
  let arr=[];const group=new OBJLoader().parse(await file.text());group.updateMatrixWorld(true);group.traverse(o=>{if(o.isMesh){let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry;g.applyMatrix4(o.matrixWorld);for(let n of g.getAttribute('position').array)arr.push(n)}});geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(arr,3));
 }else throw Error('Supported files are .stl, .obj, .3mf and .brutal.');
 if(geo.index)geo=geo.toNonIndexed();
 geo.computeBoundingBox();const size=geo.boundingBox.getSize(new T.Vector3());
 if(size.toArray().some(v=>v<=.01||v>5000)||geo.attributes.position.count>2100000)throw Error('Choose a closed solid smaller than 700,000 triangles.');
 geo.center();geo.scale(1/size.x,1/size.y,1/size.z);
 const name=file.name.replace(/\.[^.]+$/,'');
 const part=newPart('Mesh',{name,w:size.x,d:size.y,h:size.z,mesh:encode(new Uint8Array(geo.attributes.position.array.buffer))});
 geo.dispose();
 let replace=items.length===0||confirm('Replace this design with '+name+'? Choose Cancel to add it as a new solid instead.');
 if(replace)backupOld('Before import');
 edit(true);transact(replace?[part]:[...items,part],replace?0:items.length);
 if(replace)el('partName').value=name.slice(0,48);
 saveDraft();frame()
}
el('designFile').onchange=async e=>{try{await importFile(e.target.files[0])}catch(err){toast(err.message)}finally{e.target.value=''}};
let opened;
async function initWorkbench(){
 try{
  engine=await init({locateFile:()=>new URL('manifold.wasm',location.href).href});engine.setup();M=engine.Manifold;CS=engine.CrossSection;
  setupView();let draft=await loadDraft();
  if(draft){
   if(draft.book)for(let i=0;i<120&&!window.libraryReady;i++)await new Promise(ok=>setTimeout(ok,50));
   try{restoreDecks(draft,true)}catch(e){
    if(draft.book){
     try{const safeCopy=structuredClone(draft);for(const p of [safeCopy,...safeCopy.book.others])p.recipe=null;restoreDecks(safeCopy,true);toast('Check plate profiles. '+e.message)}catch{example();toast('A plate could not be opened. Check your saved design.')}
    }else example()
   }
  }else example();
  ready=true;resize();build();frame();window.cadReady=true;
 }catch(e){el('modelHint').textContent='Workspace unavailable. '+e.message;window.cadError=e.message}
}
window.addEventListener('studioPage',e=>{
 if(view==='preview'&&e.detail!=='preview'){send('unload');ticket++;clearPaths();}
 if(measuring)ruleMode(false);if(painting)endPainting();hideMenu();finish();view=e.detail;
 if(view==='design'){if(!opened)opened=initWorkbench();requestAnimationFrame(resize)}
});
// Read only compact, bounded blocks of extrusion paths from the native viewer.
let ticket=0,plateHash='',layerTimer,scale=1,pan=[0,0],down=null,volumeMode=true,playing=0;
const plot=el('plot'),ctx=plot.getContext('2d'),inks=['#d5dee9','#ffa464','#60d4cc','#a09aff'],roles=[1,1,1,1];
const canvas3=el('paths3d'),help=el('pathHelp'),loading=el('viewLoading'),blockSize=7500000;
let world,camera3,orbit,gpu,part3,fast3,grid3,frameRequest,dragging=false,releaseTimer;
const vsPath=`
attribute vec4 endsXY;
attribute vec4 zData;
uniform vec4 roles;
uniform vec4 coord;
uniform vec3 spool[64];
uniform float shading;
uniform float fromLayer;
varying vec3 tint;
varying vec3 normalV;
varying vec2 roundUV;
void main(){
 float role=mod(zData.w,4.);
 vec4 pick=role<0.5?vec4(1.,0.,0.,0.):role<1.5?vec4(0.,1.,0.,0.):role<2.5?vec4(0.,0.,1.,0.):vec4(0.,0.,0.,1.);
 if(dot(roles,pick)<0.5 || float(gl_InstanceID)<fromLayer){gl_Position=vec4(3.,3.,3.,1.);return;}
 tint=pick.x*vec3(.836,.87,.915)+pick.y*vec3(1.,.643,.392)+pick.z*vec3(.376,.831,.80)+pick.w*vec3(.627,.604,1.);
 vec4 xy=endsXY*coord.z+coord.xyxy;
 float ht=zData.y*.001,wd=zData.z*.001;
 float rate=floor(zData.w/256.)*2.;
 if(shading==1.)tint=spool[int(mod(floor(zData.w/4.),64.))];
 if(shading>=2.){
   float intensity=shading==2.?rate/510.:shading==3.?rate*wd*ht/40.:ht/.6;
   tint=mix(vec3(.12,.65,.88),vec3(1.,.30,.13),clamp(intensity,0.,1.));
 }
 vec3 a=vec3(xy.xy,zData.x*coord.w-ht*.5),b=vec3(xy.zw,a.z);
 vec3 t=b-a;float len=length(t);if(len<.0001){gl_Position=vec4(3.,3.,3.,1.);return;}t/=len;
 vec3 side=vec3(-t.y,t.x,0.);
 vec3 up=vec3(0.,0.,1.);
 vec3 pos;
 #ifdef FAST
 pos=mix(a,b,position.x);
 #elif defined(DENSE)
 vec3 eye=normalize(cameraPosition-.5*(a+b));
 vec3 across=cross(t,eye);
 if(dot(across,across)<.000001)across=up;
 across=normalize(across);
 float radius=.56*length(vec2(wd*dot(across,side),ht*across.z));
 pos=mix(a,b,position.x)+across*radius*position.y+t*(position.x-.5)*wd*.84;
 roundUV=vec2(position.y,0.);
 normalV=normalize(cross(across,t));
 #else
 pos=mix(a,b,position.y+.5)+side*position.x*wd*.5+up*position.z*ht*.5+t*position.y*wd*.45;
 normalV=normalize(side*normal.x+t*normal.y+up*normal.z);
 #endif
 gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
}`;
const fsPath=`
varying vec3 tint;varying vec3 normalV;varying vec2 roundUV;
void main(){
 #ifdef FAST
 gl_FragColor=vec4(tint,1.);
 #else
 vec3 n=normalize(normalV);
 float light=.77+.24*max(0.,dot(n,normalize(vec3(-.45,-.65,1.))))+.09*max(0.,n.x);
 #ifdef DENSE
 light*=1.-.16*roundUV.x*roundUV.x;
 #endif
 gl_FragColor=vec4(tint*light,1.);
 #endif
}`;

// Layer inspection uses small pages of decoded moves from the desktop index.
let inspectionPage,mark3,marks=[],wantedMove=0,moveTimer,swapResult;
const kinds=['Surface / other','Wall','Sparse infill','Support','Prime tower','Custom','Solid infill'];
function dropMarks(){
 marks=[];if(mark3){world.remove(mark3);for(const v of mark3.children){v.material.dispose();v.geometry.dispose()}mark3=null}
}
const pinNames=['Cut','First tint','Clean'],pinColors=['#ff9960','#d6a0ff','#4df2cf'];
let tracePins=null;
function hidePins(){
 tracePins=null;el('traceBar').hidden=true;
 el('traceLinks').replaceChildren()
}
function showPin(i){
 const p=tracePins?.points[i];if(!p||!preview)return;
 tracePins.active=i;
 const links=el('traceLinks').children;
 for(let n=0;n<links.length;n++)links[n].setAttribute('aria-pressed',String(n===i));
 el('traceLabel').textContent='Simulated change '+(tracePins.index+1)+' · '+pinNames[i]+' · '+Math.round(p.fraction*100)+'% of line '+p.line;
 el('traceXY').textContent=p.x==null?'No position available for this arc.':'X '+fmt(p.x)+' · Y '+fmt(p.y)+' · layer '+p.layer;
 el('traceZoom').disabled=p.x==null;
 el('inspection').open=true;el('soloPath').checked=true;wantedMove=p.move;manual(p.layer);
 el('inspection').scrollIntoView({block:'nearest'})
}
function showTrace(m,i){
 const state=['timingLead','timingBlend','timingPad','timingUse','timingFilter'].map(k=>el(k).value);
 tracePins={index:m.index,points:m.points,state,example:timingExample,page:timingPage,internal:el('timingInternal').checked};
 el('traceBar').hidden=false;
 el('traceLinks').replaceChildren(...m.points.map((p,n)=>{
  const b=timingText('button',pinNames[n]);b.disabled=!p;b.style.setProperty('--pin',pinColors[n]);b.onclick=()=>showPin(n);return b
 }));
 timingBox.close();showPin(i)
}
on('traceZoom',()=>{
 const p=tracePins?.points[tracePins.active];if(!p||p.x==null||!preview?.ready)return;
 if(preview.n!==p.layer)showPin(tracePins.active);
 changeView(true);if(!volumeMode||!camera3||!orbit)return;
 const unit=camera3.position.clone().sub(orbit.target).normalize(),z=preview.levels[p.layer-1];
 orbit.target.set(p.x,p.y,z);camera3.position.copy(orbit.target).addScaledVector(unit,24);orbit.update();drawVolume()
});
on('traceOff',()=>{hidePins();drawMarks()});
on('traceReturn',()=>{
 if(!tracePins||!preview?.ready)return;
 const {state,index,page,example}=tracePins;
 showTiming();
 ['timingLead','timingBlend','timingPad','timingUse','timingFilter'].forEach((k,n)=>el(k).value=state[n]);
 el('timingInternal').checked=tracePins.internal;timingWindows();
 timingSelection={index};timingPage=page;timingExample=example;timingRun()
});


function inspectRequest(){
 clearTimeout(moveTimer);
 if(!preview?.ready||!el('inspection').open)return;
 const offset=Math.floor(wantedMove/16384)*16384;
 send('motion',{ticket,hash:plateHash,layer:preview.n,offset})
}
function chooseMove(n){
 wantedMove=Math.max(0,Math.floor(n)||0);
 if(inspectionPage&&inspectionPage.layer===preview?.n){
  wantedMove=Math.min(wantedMove,Math.max(0,inspectionPage.size-1));
  if(Math.floor(wantedMove/16384)*16384===inspectionPage.offset)return drawMarks()
 }
 inspectRequest()
}
function drawMarks(){
 dropMarks();
 const q=inspectionPage;if(!q||!preview?.ready||q.layer!==preview.n||!el('inspection').open)return repaint();
 const d=q.d,z=preview.levels[q.layer-1]+.08;
 const travel=[],retract=[],seam=[],focus=[],ends=[];
 const t=el('showTravel').checked,r=el('showRetract').checked,s=el('showSeams').checked;
 wantedMove=Math.max(0,Math.min(wantedMove,q.size-1));
 el('moveN').max=el('moveSeek').max=Math.max(1,q.size);el('moveN').value=el('moveSeek').value=wantedMove+1;
 el('moveStats').textContent=q.size?'Reading…':'No recorded moves on this layer.';
 for(let k=0;k<d.byteLength;k+=36){
  const flags=d.getUint8(k+35),f=at=>d.getFloat32(k+at,true),x=f(0),y=f(4),a=f(8),b=f(12);
  if(t&&flags&16)travel.push(x,y,z,a,b,z);
  if(r&&flags&8)retract.push(x,y,z);
  if(s&&flags&128)seam.push(x,y,z);
  if(q.offset+k/36===wantedMove){
   focus.push(x,y,z,a,b,z);ends.push(a,b,z);
   const feature=flags&8?'Retract':flags&16?'Travel':x===a&&y===b&&!(flags&32)?'Feed':kinds[flags&7];
   el('moveStats').textContent='Line '+d.getInt32(k+28,true)+' · T'+d.getUint8(k+34)+' · '+feature+(flags&32?' (arc)':'')+'\nX '+fmt(x)+' → '+fmt(a)+'   Y '+fmt(y)+' → '+fmt(b)+'\nΔE '+f(16).toFixed(4)+' mm · '+fmt(f(20))+' mm/s\nMove '+(wantedMove+1)+' of '+q.size+(q.size>16384?' · overlays for this block of 16,384 moves':'')
  }
 }
 marks=[[travel,'#55d6ff',0],[retract,'#ff626c',6],[seam,'#5cffb0',5],[focus,'#ffff46',0],[ends,'#ffff46',9]];
 if(tracePins)for(const [i,p] of tracePins.points.entries()){
  if(!p||p.x==null||p.layer!==q.layer)continue;
  const v=[p.x,p.y,z+.04],size=tracePins.active===i?17:11;
  marks.push([v,'#12141b',size+4],[v,pinColors[i],size],[v,'#12141b',4])
 }
 if(world){
  mark3=new T.Group();world.add(mark3);
  for(const [v,color,size] of marks)if(v.length){
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));
   const opt={color,depthTest:false,depthWrite:false,transparent:true};
   const m=size?new T.Points(g,new T.PointsMaterial({...opt,size,sizeAttenuation:false})):new T.LineSegments(g,new T.LineBasicMaterial(opt));
   m.renderOrder=100+mark3.children.length;mark3.add(m)
  }
 }
 repaint()
}
function overlay2D(s){
 for(const [v,color,size] of marks){
  ctx.fillStyle=ctx.strokeStyle=color;ctx.lineWidth=1.5/s;ctx.beginPath();
  for(let i=0;i<v.length;i+=size?3:6){
   ctx.moveTo(v[i],v[i+1]);if(size)ctx.arc(v[i],v[i+1],size/(2*s),0,Math.PI*2);else ctx.lineTo(v[i+3],v[i+4])
  }
  if(size)ctx.fill();else ctx.stroke()
 }
}
el('inspection').ontoggle=()=>{if(el('inspection').open)inspectRequest();else{dropMarks();repaint()}};
for(const k of ['showTravel','showRetract','showSeams'])el(k).onchange=drawMarks;
on('movePrev',()=>chooseMove(wantedMove-1));on('moveNext',()=>chooseMove(wantedMove+1));
el('moveSeek').oninput=el('moveN').onchange=e=>chooseMove(+e.target.value-1);
function detailsAtLayer(){
 el('moveStats').textContent='';dropMarks();inspectionPage=null;clearTimeout(moveTimer);
 if(el('inspection').open)moveTimer=setTimeout(inspectRequest,90)
}
// Inspect the actual sequence in the indexed plate, without modifying G-code.
let direction,pageNumber=0,pairTicket=0,pairTimer;
function chip(n){
 const span=document.createElement('span');span.className='toolChip';
 const dot=document.createElement('i');dot.style.background=spoolColors[n]||'#999';
 span.append(dot,document.createTextNode('T'+n));return span
}
// Read-only timing workbench. Inputs never enter the slice or printer APIs.
const timingBox=el('timingBox'),timingFilter=el('timingFilter'),timingUse=el('timingUse');
let timingData=[],timingSet=[],timingPage=0,timingSelection,timingRequest=0,timingTimer,timingExample=false;
const timingState={fit:'Fits',missing:'No data',space:'Short on infill',feed:'Short on feed',overlap:'Too close',uncertain:'Check lead'};
const volumeText=v=>(Math.abs(v)>0&&Math.abs(v)<.01?'<0.01':fmt(Math.abs(v)))+' mm³';
function timingText(tag,value){const x=document.createElement(tag);x.textContent=value;return x}
function timingDetail(s){
 timingSelection=s;timingRequest++;
 for(const row of el('timingRows').children)row.setAttribute('aria-pressed',String(+row.dataset.n===s.index));
 el('timingDetail').hidden=false;
 el('timingPair').replaceChildren(chip(s.from),document.createTextNode('→'),chip(s.to));
 el('timingIndex').textContent='Change '+(s.index+1)+' · Layer '+s.layer;
 el('timingTail').textContent=volumeText(s.tail)+' before';
 el('timingHead').textContent=volumeText(s.head)+' after';
 const fit=s.status==='fit',band=el('timingBand'),mix=el('timingMixed'),safe=el('timingSafe');
 const left=Math.max(.01,s.tail,fit?s.pad-s.tint:0),right=Math.max(.01,s.head,fit?s.clean+s.pad:0),unit=90/(left+right),zero=5+unit*left;
 const place=(elem,a,b)=>{elem.style.left=(zero+a*unit)+'%';elem.style.width=Math.max(0,(b-a)*unit)+'%'};
 place(safe,-s.tail,s.head);el('timingCenter').style.left=zero+'%';mix.hidden=!fit;
 band.title='Tinted area = contiguous sparse infill. White line = original switch. Gradient = possible blend including error.';
 const points=el('timingPoints');points.replaceChildren();
 const origin=s.saved?'Saved pair':timingExample?'Example only':'Test values';
 let why='',more='';
 if(fit){
  why='Cut '+fmt(s.back)+' mm of filament before this switch · '+origin.toLowerCase();
  more='The gradient fits in the shaded infill around the white switch mark. '+(s.tint<-.0001?'First tint starts '+volumeText(s.tint)+' early.':s.tint>.0001?'First tint starts '+volumeText(s.tint)+' late.':'First tint aligns with the switch.')+' Timing slack '+volumeText(s.slack)+'.';
  place(mix,s.tint-s.pad,s.clean+s.pad);
  mix.style.background='linear-gradient(90deg,'+(spoolColors[s.from]||'#aaa')+','+(spoolColors[s.to]||'#888')+')';
  send('earlyTrace',{ticket,hash:plateHash,index:s.index,request:String(timingRequest),dense:el('timingInternal').checked,offsets:[s.cut,s.tint,s.clean]});
 }else if(s.status==='missing'){
  why='No measurement for this direction.';
  more='Use Color pairs to save this direction, enter temporary values above or try the example. Reverse colors can have different blend lengths.'
 }else if(s.status==='space'){
  why='Needs '+volumeText(s.deficit)+' more infill.';
  more='The blend with error needs '+volumeText(s.blend+2*s.pad)+'. Only '+volumeText(s.head+s.tail)+' touches this switch. A visible feature could receive mixed color.'
 }else if(s.status==='uncertain'){
  why='Uncertainty exceeds the measured lead.';more='Check the measurement and units.'
 }else if(s.status==='overlap'){
  why='The previous color would still be changing.';more='Needs another '+volumeText(s.needed)+' of feed before this cut. A fallback resets the next calculation.'
 }else{
  why='The old color run is too short by '+volumeText(s.needed)+'.';more='This run contains '+fmt(s.run/s.area)+' mm of filament. The cut would have to start before that run.'
 }
 if(s.status!=='missing')more+=' '+origin+' · '+fmt(s.feed)+' mm lead · '+volumeText(s.blend)+' blend.';
 el('timingDecision').textContent=why;el('timingExplain').textContent=more
}
function timingPoints(m){
 if(!timingBox.open||m.request!==String(timingRequest)||m.index!==timingSelection?.index)return;
 const box=el('timingPoints');box.replaceChildren();
 m.points.forEach((p,i)=>{
  const title=['Cut','First tint','Clean'][i],b=timingText('button',title);
  if(!p){b.disabled=true;b.append(timingText('span','No exact move recorded'))}
  else{
   b.append(timingText('span','Layer '+p.layer+' · Line '+p.line+' · '+Math.round(p.fraction*100)+'%'+(p.x==null?' · Arc':' · X '+fmt(p.x)+'  Y '+fmt(p.y))));
   b.title='Inspect '+kinds[p.feature]+' at the nominal position';
   b.onclick=()=>showTrace(m,i)
  }
  box.append(b)
 })
}
function timingRows(){
 const which=timingFilter.value,filtered=timingSet.filter(s=>which==='all'||s.status===which||which==='void'&&s.tail+s.head<=1e-8||which==='advance'&&s.status==='fit'&&s.advance>.0001);
 const per=7,total=filtered.length;
 timingPage=Math.min(Math.max(0,Math.ceil(total/per)-1),Math.max(0,timingPage));
 const begin=timingPage*per,visible=filtered.slice(begin,begin+per);
 el('timingPrev').disabled=!timingPage;el('timingNext').disabled=begin+per>=total;
 el('timingRange').textContent=total?(begin+1)+'–'+(begin+visible.length)+' of '+total:'No matching changes';
 const list=el('timingRows');list.replaceChildren();el('timingDetail').hidden=!total;timingRequest++;
 for(const s of visible){
  const row=timingText('button','');row.dataset.n=s.index;
  const pair=timingText('span','');
  for(const n of [s.from,s.to]){
   const c=timingText('i','');c.style.backgroundColor=spoolColors[n]||'#999';
   pair.append(c,document.createTextNode('T'+n+(n===s.from?' → ':'')))
  }
  const title=timingText('span',timingState[s.status]);if(s.status==='fit')title.className='fits';
  row.append(timingText('span','#'+(s.index+1)),pair,title);row.onclick=()=>timingDetail(s);list.append(row)
 }
 if(total)timingDetail(visible.find(s=>s.index===timingSelection?.index)||visible[0])
}
const chuteBox=el('chuteBox'),chuteMass=el('chuteMass'),chuteBase=el('chuteBase'),chuteUnit=el('chuteUnit');
let chutePlate,chuteChanges,chuteSamples=[],chuteRestore,chuteAvg;
const chuteKey=()=>window.desk.chuteKey(+chuteUnit.value,chutePlate.nozzle);
function estimateChute(){
 const mass=chuteMass.valueAsNumber,base=chuteBase.valueAsNumber;
 const g=mass-base,each=g/chuteChanges;
 const ok=chuteUnit.value!==''&&chuteMass.checkValidity()&&chuteBase.checkValidity()&&each>=0&&each<=100;
 el('chuteRecord').disabled=!ok;
 el('chuteEstimate').textContent=ok?g.toFixed(2)+' g ÷ '+chuteChanges+' switches = '+each.toFixed(4)+' g per change':!chuteMass.value?'Enter a reading for this plate.':'Check the amounts. The subtraction must not exceed the weight.';
 return ok?g:null
}
function chuteHistory(){
 const list=el('chuteRecords');list.replaceChildren();let sum=0,n=0;
 for(const [i,s] of chuteSamples.entries()){
  const row=document.createElement('div'),name=timingText('b',s.name);name.title=s.name;
  const remove=timingText('button','Remove');
  remove.onclick=()=>{
   const updated=chuteSamples.filter((_,j)=>j!==i);
   if(saveChute(updated)){chuteRestore={s,i};chuteHistory()}
  };
  row.append(name,timingText('span',s.changes+' switches'),timingText('span',s.g.toFixed(2)+' g'),timingText('span',(s.g/s.changes).toFixed(4)+' g/change'),remove);
  list.append(row);sum+=s.g;n+=s.changes
 }
 chuteAvg=n?sum/n:null;
 el('chuteUse').disabled=!n;el('chuteUndo').hidden=!chuteRestore;
 el('chuteAverage').textContent=n?chuteAvg.toFixed(4)+' g per change · '+n+' switches':'No readings saved for this printer and nozzle';
 el('chuteEffect').textContent=n?'This plate would use about '+(chuteAvg*chuteChanges).toFixed(2)+' g extra, for '+(+chutePlate.weight+chuteAvg*chuteChanges).toFixed(2)+' g total.':'You can use a completed multicolor print or a Color changes test plate.';
 el('chuteNote').textContent='Use average updates the shared allowance for comparisons and Queue. Print review uses this printer’s saved average when available.'
}
function saveChute(list){
 try{localStorage.setItem(chuteKey(),JSON.stringify(list));chuteSamples=list;return true}
 catch{el('chuteEstimate').textContent='Unable to save this reading locally.';return false}
}
function chuteSelect(){
 chuteRestore=null;chuteMass.value='';chuteBase.value=0;
 chuteSamples=window.desk.chuteReadings(+chuteUnit.value,chutePlate.nozzle);
 chuteHistory();estimateChute()
}
function openChute(){
 const p=plates().find(p=>p.hash===plateHash);
 if(!p?.direct||!preview?.metrics.changes)return;
 stopPlay();el('pairBoard').close();chutePlate=p;chuteChanges=preview.metrics.changes;
 el('chutePlate').textContent=p.name+' · '+p.nozzle+' mm · '+chuteChanges+' switches';
 chuteUnit.replaceChildren(...window.desk.firmwareList().map((d,i)=>new Option(d.name,String(i))));
 if(!chuteUnit.options.length)return toast('Choose an AD5X printer first.');
 chuteSelect();chuteBox.showModal()
}
on('chuteOpen',openChute);on('chuteClose',()=>chuteBox.close());
chuteMass.oninput=chuteBase.oninput=estimateChute;chuteUnit.onchange=chuteSelect;
on('chuteRecord',()=>{
 const g=estimateChute();if(g===null)return;
 if(chuteSamples.length>=100){el('chuteEstimate').textContent='Remove an older reading before adding more.';return}
 if(saveChute([{name:chutePlate.name.slice(0,90),changes:chuteChanges,g},...chuteSamples])){
  chuteMass.value='';chuteBase.value=0;chuteRestore=null;chuteHistory();estimateChute();
  el('chuteEstimate').textContent='Reading saved for '+chuteUnit.selectedOptions[0].text+'.'
 }
});
on('chuteUndo',()=>{
 if(!chuteRestore)return;
 const copy=chuteSamples.slice();copy.splice(chuteRestore.i,0,chuteRestore.s);
 if(saveChute(copy)){chuteRestore=null;chuteHistory()}
});
on('chuteUse',()=>{
 if(chuteAvg===null)return;
 try{
  const q=chuteAvg.toFixed(5);
  localStorage.setItem('profiles4.extraIFS',JSON.stringify(q));
  el('chuteNote').textContent='Planning allowance set to '+q+' g per change. You can edit this in Queue.'
 }catch{el('chuteNote').textContent='Unable to save the planning allowance.'}
});

function timingRun(){
 clearTimeout(timingTimer);timingSet=[];timingRequest++;
 const metrics=preview?.metrics;if(!metrics||!timingBox.open)return;
 const lead=el('timingLead'),blend=el('timingBlend'),pad=el('timingPad'),only=timingUse.value==='only';
 const counts=el('timingCounts'),info=el('timingInfo');
 counts.replaceChildren();lead.disabled=blend.disabled=only;
 try{
  if(metrics.timing.problem)throw Error(metrics.timing.problem);
  if(!only&&(!lead.validity.valid||!blend.validity.valid||!!lead.value!==!!blend.value))throw Error('Enter both a positive lead and a positive blend, or leave both blank.');
  const pairs=new Map();
  for(const p of metrics.pairs){
   let data;
   if(timingUse.value!=='test')try{
    const val=JSON.parse(localStorage.getItem(pairID(p)));
    if(Array.isArray(val)&&val.length===2&&val.every(v=>Number.isFinite(v)&&v>0&&v<=5000))data=[...val,true]
   }catch{}
   if(!data&&!only&&lead.value&&blend.value)data=[+lead.value,+blend.value,false];
   if(data)pairs.set(p.from+'-'+p.to,data)
  }
  timingSet=planTransitions(timingData,pairs,pad.valueAsNumber);
  const missing=timingSet.filter(s=>s.status==='missing').length,fit=timingSet.filter(s=>s.status==='fit').length;
  const saved=timingSet.filter(s=>s.saved).length,early=timingSet.filter(s=>s.status==='fit'&&s.advance>.0001).length;
  const fallback=timingSet.length-missing-fit;
  for(const [v,name] of [[fit,'Fits in infill'],[early,'Uses earlier infill'],[fallback,'Needs fallback'],[missing,'No data']]){
   const stat=timingText('div','');stat.append(timingText('strong',v),document.createTextNode(name));counts.append(stat)
  }
  info.textContent=(timingExample?'Illustrative inputs only. ':'')+saved+' saved · '+(timingSet.length-missing-saved)+' temporary · '+(metrics.tools.some(t=>t.tower>0)?'Tower excluded. Check the towerless slice too. ':'')+'Fallback assumes a clean restart.'
 }catch(e){info.textContent=e.message}
 timingRows()
}
function describeRoom(){
 const panel=el('timingRoom'),n=timingData.length;
 panel.hidden=!n;panel.open=false;
 if(!n)return;
 const sum=e=>e.head+e.tail,positive=timingData.filter(e=>sum(e)>1e-8);
 const neither=n-positive.length,kind=el('timingInternal').checked?'selected':'sparse';
 el('roomHeadline').textContent=neither?
  neither+' of '+n+' switches have no adjoining '+kind+' infill':'All '+n+' switches touch '+kind+' infill. Check timing and blend size.';
 const old=positive.filter(e=>e.tail>0&&e.head===0).length,fresh=positive.filter(e=>e.head>0&&e.tail===0).length;
 el('roomSplit').textContent=old+' before only · '+fresh+' after only · '+(positive.length-old-fresh)+' on both sides. The bars count space without assuming a cutter lead. Real timing can only reduce the number that fit.';
 const grid=el('roomChart');grid.replaceChildren();
 for(const v of [1,2,5,10,20,40,80,160]){
  const k=positive.filter(e=>sum(e)>=v).length;
  const line=timingText('div',''),bar=document.createElement('meter');bar.value=0;bar.max=n;bar.value=k;
  bar.title=k+' changes with at least '+v+' mm³ adjacent';
  line.append(timingText('span',v+' mm³'),bar,timingText('b',k+' / '+n));
  grid.append(line)
 }
 el('roomTooSmall').hidden=neither===0;
 el('roomLargest').hidden=!positive.length;
 if(positive.length){
  const best=positive.reduce((a,b)=>sum(b)>sum(a)?b:a);
  el('roomLargest').textContent='Largest window · '+volumeText(sum(best));
  el('roomLargest').onclick=()=>{
   const index=timingData.indexOf(best);
   timingFilter.value='all';timingPage=Math.floor(index/7);timingSelection={index};panel.open=false;timingRun()
  }
 }
}
on('roomTooSmall',()=>{timingFilter.value='void';timingPage=0;el('timingRoom').open=false;timingRun()});


function timingWindows(){
 const timing=preview.metrics.timing;
 timingData=timing.data?decodeTransitions(timing.data):[];
 if(el('timingInternal').checked)timingData=includeInternal(timingData,timing.dense);
 timingSelection=null;timingPage=0;describeRoom()
}
el('timingInternal').onchange=()=>{timingWindows();timingRun()};
function showTiming(){
 if(!preview?.ready||!plates().find(p=>p.hash===plateHash)?.direct||!preview.metrics.count)return;
 stopPlay();el('pairBoard').close();
 el('internalOpt').hidden=!preview.metrics.timing.dense;
 el('timingInternal').checked=false;timingExample=false;timingFilter.value='all';timingUse.value='saved';
 el('timingLead').value='';el('timingBlend').value='';el('timingPad').value=0;
 timingWindows();timingBox.showModal();timingRun();timingBox.querySelector('.timingBody').scrollTop=0
}
on('timingOpen',showTiming);on('timingDirect',showTiming);
on('timingClose',()=>timingBox.close());on('timingPairs',()=>{hidePins();drawMarks();timingBox.close();showPairs()});
timingBox.onclose=()=>{clearTimeout(timingTimer);timingData=[];timingSet=[];timingSelection=null;timingRequest++};
on('timingPrev',()=>{timingPage--;timingRows()});on('timingNext',()=>{timingPage++;timingRows()});
timingFilter.onchange=()=>{timingPage=0;timingRows()};
timingUse.onchange=()=>{timingPage=0;timingRun()};
for(const id of ['timingLead','timingBlend','timingPad'])el(id).oninput=()=>{
 clearTimeout(timingTimer);timingRequest++;
 if(id!=='timingPad')timingExample=false;
 timingTimer=setTimeout(timingRun,130)
};
on('timingExample',()=>{
 timingExample=true;timingPage=0;timingUse.value='test';timingFilter.value='all';
 el('timingLead').value=10;el('timingBlend').value=15;el('timingPad').value=.5;timingRun()
});
on('timingInspect',()=>{
 const s=timingSelection;if(!s)return;
 hidePins();timingBox.close();el('waste').open=true;swapResult=null;
 el('leadMM').value=s.feed??'';el('mixVol').value=s.blend??'';
 el('soloPath').checked=true;manual(s.layer);pinnedPair=s.index;swapRequest(s.index+1);
 el('waste').scrollIntoView({block:'nearest'})
});


function pairRead(){
 const manual=el('pairTune').hidden?0:+el('pairBlend').value;
 if(!el('pairBoard').open||!direction)return;
 if(manual<0||manual>5000||!el('pairBlend').validity.valid){
  el('pairSummary').textContent='Enter a blend volume between 0 and 5000 mm³.';return
 }
 const f=el('pairFilter');
 for(const opt of [...f.options].slice(2))opt.disabled=!manual;
 if(!manual&&+f.value>1)f.value='0';
 send('pairPage',{ticket,hash:plateHash,request:String(++pairTicket),from:direction.from,to:direction.to,page:pageNumber,blend:manual,filter:+f.value})
}
function pickDirection(pair){
 direction=pair;pageNumber=0;
 for(const b of el('pairGrid').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.which===pair.from+'-'+pair.to));
 el('pairDirection').replaceChildren(chip(pair.from),document.createTextNode(' → '),chip(pair.to));
 el('pairRange').textContent='Layers '+pair.first+'–'+pair.last;
 let saved;try{saved=JSON.parse(localStorage.getItem(pairID(pair))||'null')}catch{}
 el('pairLead').value=saved?.[0]??'';el('pairBlend').value=saved?.[1]??'';
 el('pairSave').textContent=saved?'Saved':'Save pair';el('pairFilter').value='0';pairRead()
}
function showPairs(){
 if(tracePins){hidePins();drawMarks()}
 const p=plates().find(p=>p.hash===plateHash),m=preview?.metrics;
 if(!p||!preview?.ready||!m?.pairs?.length)return;
 stopPlay();
 const sorted=[...m.pairs].sort((a,b)=>b.count-a.count);
 const ids=[...new Set(sorted.flatMap(s=>[s.from,s.to]))].sort((a,b)=>a-b);
 const total=m.tools.reduce((n,s)=>n+s.tower*s.rho*s.area/1000,0);
 const number=(n,label)=>{
  const item=document.createElement('div'),b=document.createElement('strong'),title=document.createElement('span');
  b.textContent=n;title.textContent=label;item.append(b,title);return item
 };
 el('pairMachine').textContent=p.machine+' · '+p.nozzle+' mm';
 el('pairNumbers').replaceChildren(number(m.changes.toLocaleString(),'Tool changes'),number(total.toFixed(2)+' g','Tower paths'),number(sorted.reduce((sum,s)=>sum+s.inside,0).toLocaleString(),'Infill first'),number((+p.weight).toFixed(2)+' g','Sliced weight'));
 el('chuteOpen').hidden=el('timingOpen').hidden=el('pairTune').hidden=!p.direct;el('pairLimits').textContent=(p.direct?'Estimates only. A saved measurement applies to this ordered color pair and nozzle profile. IFS can still purge. ':'Tool numbers refer to the sliced plate. ')+(m.count<m.changes?'The table covers the first 100,000 changes. ':'')+'Infill capacity counts contiguous sparse infill before the next part feature. Tower and custom moves are excluded.';
 const grid=el('pairGrid');grid.replaceChildren();grid.style.gridTemplateColumns='56px repeat('+ids.length+', minmax(51px,1fr))';
 grid.append(document.createElement('div'));
 for(const n of ids)grid.append(chip(n));
 for(const a of ids){
  grid.append(chip(a));
  for(const b of ids){
   const s=sorted.find(p=>p.from===a&&p.to===b);
   if(!s){const t=document.createElement('span');t.className='pairEmpty';t.textContent=a===b?'—':'0';grid.append(t);continue}
   const cell=document.createElement('button');cell.dataset.which=a+'-'+b;cell.textContent=s.count;
   cell.style.setProperty('--strength',Math.round(7+20*s.count/sorted[0].count)+'%');
   cell.title='T'+a+' → T'+b+' · '+s.count+' changes';cell.setAttribute('aria-label',cell.title);cell.onclick=()=>pickDirection(s);grid.append(cell)
  }
 }
 el('toolBreakdown').replaceChildren(...p.tools.map(t=>{
  const row=document.createElement('div');row.className='toolBreak';
  const header=document.createElement('div');header.className='stat';
  const name=document.createElement('b');name.textContent=t.preset?.split(' @')[0]||t.type;name.title=t.preset||t.type;
  const grams=document.createElement('b');grams.textContent=t.grams.toFixed(2)+' g';
  header.append(chip(t.id),name,grams);row.append(header);
  const sub=document.createElement('div');sub.className='muted';
  const metrics=m.tools.find(s=>s.id===t.id);
  sub.textContent=[metrics?metrics.loads+' switches in':'',t.temperature?t.temperature+' °C':'',t.flow?t.flow+'× flow':'',t.speed?t.speed+' mm³/s':''].filter(Boolean).join(' · ');
  row.append(sub);return row
 }));
 el('pairBoard').showModal();pickDirection(sorted.find(s=>s.from===swapResult?.from&&s.to===swapResult?.to)||sorted[0])
}
function listPair(m){
 if(!el('pairBoard').open||m.request!==String(pairTicket))return;
 el('pairSummary').textContent=m.blend?m.fitted+' of '+m.total+' changes have room for this blend. At most '+fmt(m.volume)+' mm³ fits across the pair.':m.total+' switches · '+direction.inside+' start with sparse infill ('+fmt(direction.volume)+' mm³ combined).';
 el('pairNum').textContent=m.shown?(m.page+1)+' / '+Math.ceil(m.shown/40):'0 matches';
 el('pairBack').disabled=m.page===0;el('pairForward').disabled=(m.page+1)*40>=m.shown;
 el('pairRows').replaceChildren(...m.rows.map(item=>{
  const r=document.createElement('tr');
  const add=x=>{const td=document.createElement('td');td.textContent=x;r.append(td);return td};
  add(item.n+1);add(item.layer);add(fmt(item.feed)+' mm');
  const space=add(fmt(item.space)+' mm³');
  if(m.blend>0)space.style.color=item.space>=m.blend?'var(--good)':'var(--danger)';
  const go=document.createElement('button');go.textContent='Inspect';go.title='Jump to switch on line '+item.line;
  go.onclick=()=>{
   if(!el('pairLead').checkValidity()||!el('pairBlend').checkValidity()){el('pairSummary').textContent='Check both measurement fields.';return}
   el('pairBoard').close();el('waste').open=true;swapResult=null;
   el('leadMM').value=el('pairLead').value;el('mixVol').value=el('pairBlend').value;
   el('soloPath').checked=true;manual(item.layer);pinnedPair=item.n;swapRequest(item.n+1);
   el('waste').scrollIntoView({block:'nearest'})
  };
  add('').append(go);return r
 }));
 el('pairRows').closest('div').scrollTop=0
}
let pinnedPair=-1;
on('openPairs',showPairs);on('closePairs',()=>el('pairBoard').close());
on('pairBack',()=>{pageNumber=Math.max(0,pageNumber-1);pairRead()});
on('pairForward',()=>{pageNumber++;pairRead()});
el('pairFilter').onchange=()=>{pageNumber=0;pairRead()};
el('pairLead').oninput=el('pairBlend').oninput=()=>{el('pairSave').textContent='Save pair';clearTimeout(pairTimer);pageNumber=0;pairTimer=setTimeout(pairRead,120)};
on('pairSave',()=>{
 const lead=+el('pairLead').value,blend=+el('pairBlend').value;
 if(!(lead>0&&lead<=5000&&blend>0&&blend<=5000)){el('pairSummary').textContent='Enter both measured values to save this direction.';return}
 localStorage.setItem(pairID(direction),JSON.stringify([lead,blend]));el('pairSave').textContent='Saved';pairRead()
});
on('pairReset',()=>{localStorage.removeItem(pairID(direction));pickDirection(direction)});


function auditInit(){
 const m=preview.metrics,card=el('waste');
 if(m.count&&plates().find(p=>p.hash===plateHash)?.direct){
  try{localStorage.setItem('loads5.'+plateHash,JSON.stringify(Object.fromEntries(m.tools.map(t=>[t.id,t.loads]))))}catch{}
 }
 el('timingDirect').hidden=!m.count||!plates().find(p=>p.hash===plateHash)?.direct;el('openPairs').hidden=!m.count;pinnedPair=-1;card.hidden=!m.count;el('swapN').value=1;el('swapN').max=m.count;swapResult=null;
 if(!m.count)return;
 const tower=m.tools.reduce((n,a)=>n+a.tower*a.area*a.rho/1000,0);
 el('wasteTotals').textContent=m.changes+' switches · '+tower.toFixed(2)+' g tower paths\n'+m.retractions+' retractions · '+m.travels+' travels'+(m.clipped?' · move detail limited to first 10M commands':'')+(m.changes>m.count?' · first 100k switches shown':'')+(m.defaultsUsed?' · nominal filament values':'');
 el('flowTable').textContent='Sliced XY paths · excludes internal purge\n'+m.tools.map(a=>'T'+a.id+'   '+(a.model*a.area*a.rho/1000).toFixed(2)+' g part/support · '+(a.infill*a.area*a.rho/1000).toFixed(2)+' g sparse').join('\n');
 el('residual').hidden=!plates().find(p=>p.hash===plateHash)?.direct;
 if(card.open)swapRequest()
}
function swapRequest(n=+el('swapN').value){
 if(!preview?.metrics.count)return;
 n=Math.max(1,Math.min(preview.metrics.count,Math.round(n)||1));el('swapN').value=n;
 const distance=+el('leadMM').value;
 if(+el('mixVol').value<0||+el('mixVol').value>5000){el('swapMath').textContent='Enter between 0 and 5000 mm³.';el('showLead').hidden=true;return}
 if(distance<0||distance>5000){el('swapMath').textContent='Enter between 0 and 5000 mm.';el('showLead').hidden=true;return}
 send('transition',{ticket,hash:plateHash,index:n-1,distance,blend:+el('mixVol').value})
}
function pairID(s){
 const p=plates().find(p=>p.hash===plateHash);const key=i=>{const t=p.tools.find(t=>t.id===i);return [t?.type,t?.color]};
 return 'transition5.'+JSON.stringify([p.machine,p.nozzle,key(s.from),key(s.to)])
}
on('storePair',()=>{
 if(!swapResult)return;
 const lead=+el('leadMM').value,vol=+el('mixVol').value;
 if(!(lead>0&&lead<=5000&&vol>0&&vol<=5000))return toast('Enter both measured values first.');
 localStorage.setItem(pairID(swapResult),JSON.stringify([lead,vol]));toast('Saved for this nozzle and color direction.')
});
on('clearPair',()=>{if(swapResult)localStorage.removeItem(pairID(swapResult));el('leadMM').value=el('mixVol').value='';swapRequest()});
function swapInfo(s){
 if(s.index+1!==+el('swapN').value||s.distance!==+el('leadMM').value||s.blend!==+el('mixVol').value)return;
 const changed=swapResult?.index!==s.index&&pinnedPair!==s.index;pinnedPair=-1;
 const had=!!swapResult;swapResult=s;
 if(changed){
  const saved=JSON.parse(localStorage.getItem(pairID(s))||'null');
  if(saved||had){el('leadMM').value=saved?.[0]??'';el('mixVol').value=saved?.[1]??'';if(+el('leadMM').value!==s.distance||+el('mixVol').value!==s.blend)return swapRequest()}
 }
 el('swapPrev').disabled=s.index===0;el('swapNext').disabled=s.index+1===preview.metrics.count;
 el('swapStats').textContent='T'+s.from+' → T'+s.to+' · layer '+s.layer+' · line '+s.line+'\n'+fmt(s.amount)+' mm outgoing model feed\n'+fmt(s.hidden*s.nextArea)+' mm³ of sparse infill first';
 el('showLead').hidden=!s.back;
 const blend=+el('mixVol').value;
 const back=s.back?'Layer '+s.back.layer+' · line '+s.back.line+'\n'+kinds[s.back.feature]+' · '+Math.round(100*s.back.fraction)+'% into move':s.distance?'Lead exceeds this run or its recorded moves.':'Enter a measured lead to trace backward.';
 el('swapMath').textContent=(s.distance?fmt(s.distance*s.area)+' mm³ before first color shift\n':'')+back+(blend>0&&blend<=5000?'\n'+fmt(Math.min(s.hidden*s.nextArea,blend))+' mm³ could fit in leading infill. '+fmt(Math.max(0,blend-s.hidden*s.nextArea))+' mm³ left.\nFor this pair, '+s.fit+' of '+s.pairs+' switches have enough leading sparse infill. Up to '+fmt(s.capacity)+' mm³ could fit in total.':'')
}
el('waste').ontoggle=()=>{if(el('waste').open)swapRequest()};
on('swapPrev',()=>swapRequest(+el('swapN').value-1));on('swapNext',()=>swapRequest(+el('swapN').value+1));
for(const k of ['leadMM','mixVol','swapN'])el(k).oninput=()=>swapRequest();
on('showSwap',()=>{if(swapResult)manual(swapResult.layer)});
on('showLead',()=>{const b=swapResult?.back;if(!b)return;el('inspection').open=true;el('soloPath').checked=true;manual(b.layer);wantedMove=b.move;el('inspection').scrollIntoView({block:'nearest'})});


function drawVolume(){
 if(!gpu||!volumeMode||view!=='preview'||!preview?.ready||frameRequest)return;
 frameRequest=requestAnimationFrame(()=>{
  frameRequest=0;
  if(!volumeMode||view!=='preview'||!preview?.ready||!part3)return;
  const p=preview,first=(el('soloPath').checked?p.ends[p.n-2]||0:p.base)-p.base,last=p.ends[p.n-1]-p.base;
  let quick=!!fast3&&(dragging||playing)&&!el('soloPath').checked;
  part3.visible=!quick;if(fast3)fast3.visible=!!quick;
  let o=quick?fast3:part3;
  o.geometry.instanceCount=Math.max(0,Math.floor(last/o.userData.skip));
  o.material.uniforms.fromLayer.value=Math.max(0,first);
  o.material.uniforms.roles.value.fromArray(roles);
  o.material.uniforms.shading.value=+el('viewMode').value;
  gpu.render(world,camera3)
 })
}
function interact(){
 dragging=true;clearTimeout(releaseTimer);releaseTimer=setTimeout(()=>{dragging=false;drawVolume()},160)
}
function sizeVolume(){
 if(!gpu||!canvas3.clientWidth||!canvas3.clientHeight)return;
 gpu.setSize(canvas3.clientWidth,canvas3.clientHeight,false);camera3.aspect=canvas3.clientWidth/canvas3.clientHeight;
 camera3.updateProjectionMatrix();drawVolume()
}
let bedOutline;
function updatePlate(p){
 if(!world)return;
 for(const obj of [grid3,bedOutline])if(obj){world.remove(obj);obj.geometry.dispose();obj.material.dispose()}
 const [x,y,w,h]=p.dim;
 grid3=new T.GridHelper(1,Math.max(4,Math.min(100,Math.round(Math.max(w,h)/10))),0x70859a,0x3e4b5b);
 grid3.scale.set(w,1,h);grid3.rotation.x=Math.PI/2;grid3.position.set(x,y,-.16);world.add(grid3);
 bedOutline=new T.LineLoop(new T.BufferGeometry().setFromPoints(p.area.map(([a,b])=>new T.Vector3(a,b,-.14))),new T.LineBasicMaterial({color:0x8f9ba8}));world.add(bedOutline)
}
function makeScene(){
 if(gpu)return;
 gpu=new T.WebGLRenderer({canvas:canvas3,alpha:true,antialias:true,preserveDrawingBuffer:true});
 gpu.setPixelRatio(Math.min(devicePixelRatio,1.6));
 world=new T.Scene();camera3=new T.PerspectiveCamera(33,1,.1,24000);camera3.up.set(0,0,1);
 orbit=new OrbitControls(camera3,canvas3);orbit.minDistance=2;orbit.maxDistance=16000;
 orbit.addEventListener('change',drawVolume);orbit.addEventListener('start',interact);orbit.addEventListener('end',interact);
 canvas3.addEventListener('pointermove',e=>{if(e.buttons)interact()});
 grid3=new T.GridHelper(220,22,0x70859a,0x3e4b5b);grid3.rotation.x=Math.PI/2;grid3.position.set(110,110,-.16);world.add(grid3);
 const frame=new T.LineLoop(new T.BufferGeometry().setFromPoints([[0,0],[0,220],[220,220],[220,0]].map(([x,y])=>new T.Vector3(x,y,-.14))),new T.LineBasicMaterial({color:0x8f9ba8}));
 world.add(frame);bedOutline=frame;const axes=new T.AxesHelper(16);world.add(axes);
 new ResizeObserver(sizeVolume).observe(canvas3);sizeVolume()
}
function pathMesh(p,fast=false){
 const dense=p.data.length/8>350000;
 const source=new T.InstancedBufferGeometry();
 if(fast||dense){
  source.setAttribute('position',new T.Float32BufferAttribute(fast?[0,0,0,1,0,0]:[0,-1,0,1,-1,0,1,1,0,0,1,0],3));
  if(!fast)source.setIndex([0,1,2,0,2,3])
 }else{
  const c=new T.CylinderGeometry(1,1,1,8);
  source.setAttribute('position',c.attributes.position);source.setAttribute('normal',c.attributes.normal);source.setIndex(c.index);c.dispose()
 }
 let skip=fast?Math.max(1,Math.ceil(p.data.length/8/500000)):1;
 let buffer=fast&&skip>1?new Uint16Array(Math.floor(p.data.length/(8*skip))*8):p.data;
 if(buffer!==p.data)for(let k=0;k<buffer.length;k+=8)for(let j=0;j<8;j++)buffer[k+j]=p.data[k*skip+j];
 const attrs=new T.InstancedInterleavedBuffer(buffer,8,1);
 source.setAttribute('endsXY',new T.InterleavedBufferAttribute(attrs,4,0));
 source.setAttribute('zData',new T.InterleavedBufferAttribute(attrs,4,4));
 const mat=new T.ShaderMaterial({uniforms:{spool:{value:spoolColors.map(c=>new T.Vector3(...[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255)))},shading:{value:0},coord:{value:new T.Vector4(p.ox,p.oy,p.step,p.zStep)},roles:{value:new T.Vector4(1,1,1,1)},fromLayer:{value:0}},defines:fast?{FAST:1}:dense?{DENSE:1}:{},vertexShader:vsPath,fragmentShader:fsPath,side:T.DoubleSide});
 const obj=fast?new T.LineSegments(source,mat):new T.Mesh(source,mat);
 obj.frustumCulled=false;obj.userData.skip=skip;world.add(obj);return obj
}
function clearVolume(){
 dropMarks();clearTimeout(moveTimer);inspectionPage=null;
 for(let o of [part3,fast3])if(o){world.remove(o);o.geometry.dispose();o.material.dispose()}
 part3=fast3=null;
}
function fitPaths(dir){
 if(!camera3||!preview?.ready)return;
 const b=preview.box,center=new T.Vector3((b[0]+b[3])/2,(b[1]+b[4])/2,(b[2]+b[5])/2);
 const vector=dir?new T.Vector3(...dir).normalize():camera3.position.clone().sub(orbit.target).normalize();
 const side=new T.Vector3().crossVectors(axis,vector).normalize(),up=new T.Vector3().crossVectors(vector,side).normalize();
 let distance=5;
 const tangent=Math.tan(camera3.fov*Math.PI/360);
 for(const x of [b[0],b[3]])for(const y of [b[1],b[4]])for(const z of [b[2],b[5]]){
  const v=new T.Vector3(x,y,z).sub(center);
  distance=Math.max(distance,v.dot(vector)+Math.max(Math.abs(v.dot(side))/camera3.aspect,Math.abs(v.dot(up)))/tangent*1.30)
 }
 orbit.target.copy(center);camera3.position.copy(center).addScaledVector(vector,distance);orbit.update();drawVolume()
}
const homeView=[.72,-1.36,.95];
on('pathIso',()=>fitPaths(homeView));on('pathTop',()=>fitPaths([0,-.00001,1]));on('pathFront',()=>fitPaths([0,-1,0]));on('pathRight',()=>fitPaths([1,0,0]));on('pathFit',()=>fitPaths());
function changeView(volume){
 volumeMode=volume;
 canvas3.hidden=!volume;plot.hidden=volume;el('pathViews').hidden=!volume;el('fit2D').hidden=volume;
 el('volMode').classList.toggle('lit',volume);el('flatMode').classList.toggle('lit',!volume);
 el('soloPath').parentElement.hidden=!volume;
 help.textContent=volume?'Drag to orbit · Right-drag to pan · Wheel to zoom':'Single layer · Drag to pan · Wheel to zoom';
 if(volume){
  try{
   makeScene();sizeVolume();
   if(preview?.ready&&!part3){
    updatePlate(preview);part3=pathMesh(preview);if(preview.data.length/8>220000)fast3=pathMesh(preview,true);
    fitPaths(homeView)
   }
   drawVolume()
  }catch(err){changeView(false);toast('3D preview unavailable. '+err.message)}
 }else if(preview?.ready)fit2D()
}
on('volMode',()=>changeView(true));on('flatMode',()=>changeView(false));
function repaint(){if(volumeMode)drawVolume();else drawLayer()}
el('soloPath').onchange=repaint;
for(const button of el('types').children)button.onclick=()=>{
 const role=+button.dataset.role;roles[role]=1-roles[role];button.setAttribute('aria-pressed',!!roles[role]);repaint()
};
let spoolColors=[];
 function shadingLegend(){
  const mode=+el('viewMode').value;
  const p=plates().find(p=>p.hash===plateHash);
  el('colorKey').innerHTML=mode===1?p.tools.map(t=>'<span><i style="background:'+spoolColors[t.id]+'"></i> T'+t.id+' · '+Number(t.grams).toFixed(1)+' g'+(t.extruder>0?' · E'+t.extruder+' / group '+(t.group+1):'')+'</span>').join(''):mode>1?'<div class="ramp"></div><div class="stat"><span>0</span><span>'+['','','510+ mm/s','40+ mm³/s','0.60+ mm'][mode]+'</span></div>':'';
  if(mode===2||mode===3)el('colorKey').innerHTML+='<small>Commanded speed rounded to 2 mm/s. Flow uses width × height × speed.</small>';
 }
 el('viewMode').onchange=()=>{shadingLegend();repaint()};
 function drawLayer(){
 if(!plot.clientWidth||!preview?.ready)return;
 const dpr=Math.min(2,devicePixelRatio),w=plot.clientWidth,h=plot.clientHeight;plot.width=w*dpr;plot.height=h*dpr;
 const [cx,cy,bw,bh]=preview.dim,s=Math.min(w/(bw+24),h/(bh+24))*scale;ctx.setTransform(s*dpr,0,0,-s*dpr,(w/2+pan[0])*dpr,(h/2+pan[1])*dpr);
 ctx.translate(-cx,-cy);ctx.fillStyle='#171e28';ctx.beginPath();for(const [x,y] of preview.area)ctx.lineTo(x,y);ctx.closePath();ctx.fill();ctx.save();ctx.clip();
 ctx.lineWidth=.65/s;ctx.strokeStyle='#384554';ctx.beginPath();for(let v=0;v<=Math.max(bw,bh);v+=10){ctx.moveTo(cx-bw/2+v,cy-bh/2);ctx.lineTo(cx-bw/2+v,cy+bh/2);ctx.moveTo(cx-bw/2,cy-bh/2+v);ctx.lineTo(cx+bw/2,cy-bh/2+v)}ctx.stroke();ctx.restore();
 const a=preview.pts;
 ctx.lineCap='round';
 for(let role of [0,2,3,1])if(roles[role]){
  let width=0;ctx.strokeStyle=inks[role];ctx.beginPath();
  for(let i=0;i<a.length;i+=8)if((a[i+7]&3)===role){
   const mode=+el('viewMode').value;
   if(mode){
    const rate=(a[i+7]>>8)*2,amount=Math.min(1,mode===2?rate/510:mode===3?rate*a[i+6]*a[i+5]/40000000:a[i+5]/600);
    const tint=mode===1?spoolColors[(a[i+7]>>2)&63]:'rgb('+[31+224*amount,166-90*amount,224-191*amount].map(Math.round).join(',')+')';
    if(tint!==ctx.strokeStyle){ctx.stroke();ctx.beginPath();ctx.strokeStyle=tint}
   }
   if(width!==a[i+6]){ctx.stroke();ctx.beginPath();width=a[i+6];ctx.lineWidth=Math.max(.93/s,width/1000)}
   ctx.moveTo(a[i]*preview.step+preview.ox,a[i+1]*preview.step+preview.oy);ctx.lineTo(a[i+2]*preview.step+preview.ox,a[i+3]*preview.step+preview.oy)
  }ctx.stroke()
 }
 overlay2D(s)
}
function fit2D(){
 if(!preview?.ready||!plot.clientWidth)return;
 const b=preview.box,w=plot.clientWidth,h=plot.clientHeight,[cx,cy,bw,bh]=preview.dim,base=Math.min(w/(bw+24),h/(bh+24));
 scale=Math.max(.6,Math.min(40,.8*Math.min(w/Math.max(1,b[3]-b[0]),h/Math.max(1,b[4]-b[1]))/base));
 pan=[(cx-(b[0]+b[3])/2)*base*scale,((b[1]+b[4])/2-cy)*base*scale];drawLayer()
}

plot.onwheel=e=>{e.preventDefault();let old=scale;scale=Math.min(45,Math.max(.5,scale*Math.exp(-e.deltaY*.001)));let pos=[e.offsetX-plot.clientWidth/2,e.offsetY-plot.clientHeight/2];pan=pan.map((n,i)=>pos[i]+(n-pos[i])*scale/old);drawLayer()};
plot.onpointerdown=e=>{down=[e.clientX-pan[0],e.clientY-pan[1]];plot.setPointerCapture(e.pointerId)};
plot.onpointermove=e=>{if(down){pan=[e.clientX-down[0],e.clientY-down[1]];drawLayer()}};
plot.onpointerup=plot.onpointercancel=()=>down=null;
new ResizeObserver(drawLayer).observe(plot);
on('fit2D',fit2D);
function stopPlay(){
 clearInterval(playing);playing=0;el('layerPlay').textContent='Play';drawVolume()
}
function clearPaths(){
 hidePins();stopPlay();clearVolume();clearTimeout(layerTimer);preview=null;down=null;
 if(gpu)gpu.clear();
 if(frameRequest){cancelAnimationFrame(frameRequest);frameRequest=0}
}
function status3d(msg=''){loading.hidden=!msg;loading.textContent=msg}
function requestBlock(n){
 const p=preview;
 if(!p)return;
 clearVolume();p.ready=false;p.n=n;
 let from=n-1,to=n-1;
 const startOf=i=>i>0?p.ends[i-1]:0;
 while(from>0&&p.ends[to]-startOf(from-1)<=blockSize)from--;
 while(to<p.count-1&&p.ends[to+1]-startOf(from)<=blockSize)to++;
 p.base=startOf(from);p.limit=p.ends[to];p.offset=p.base;p.from=from+1;p.to=to+1;
 if(p.limit-p.base>blockSize){status3d('Layer too large for preview. Choose another layer.');return}
 p.data=new Uint16Array((p.limit-p.base)*8);
 requestChunk()
}
function requestChunk(){
 const p=preview;
 if(p.offset<p.limit){
  status3d('Building preview · '+Math.floor(100*(p.offset-p.base)/(p.limit-p.base))+'%');
  send('moves',{hash:plateHash,ticket,offset:p.offset,limit:p.limit});return
 }
 p.ready=true;status3d();
 jump(p.n);changeView(volumeMode)
}
function jump(v){
 const p=preview;if(!p)return;
 const n=Math.min(p.count,Math.max(1,Math.round(v)||1));
 el('range').value=el('layerN').value=n;
 if(n<p.from||n>p.to){
  stopPlay();clearTimeout(layerTimer);
  layerTimer=setTimeout(()=>requestBlock(n),90);return
 }
 clearTimeout(layerTimer);p.n=n;if(!p.ready)return;
 const start=p.ends[n-2]||0,end=p.ends[n-1];
 p.pts=p.data.subarray((start-p.base)*8,(end-p.base)*8);
 detailsAtLayer();el('layerLabel').textContent='Layer '+n+' / '+p.count;
 el('layerInfo').textContent='Z '+(+p.levels[n-1].toFixed(3))+' mm · '+(end-start).toLocaleString()+' paths';
 const partial=p.from>1||p.to<p.count;
 el('arcNote').textContent=(partial?'Large plate · loaded layers '+p.from+'–'+p.to+'. ':'')+'Widths are approximate. Open Inspect layer moves to see travels.'+(p.approxArc?' Unsupported arcs shown as chords.':'');
 repaint()
}
let labIndex=0,labPeak=0,labTotals=[],labLine='',labMax=0;
const labChart=el('labChart'),labUnit=['g','g','g','mm','mm/s','mm³/s','','','mm³'];
const labNumber=n=>Number(n.toFixed(3)).toLocaleString('en-US',{maximumFractionDigits:3});
function plotLab(){
 const stats=preview.layerStats,k=+el('labMode').value,n=stats.length;
 labPeak=0;labMax=0;labTotals=[0];
 let data=new Float64Array(Math.min(n,810));
 for(let i=0;i<n;i++){
  const v=stats[i][k];
  if(v>labMax){labMax=v;labPeak=i}
  const x=Math.floor(i*data.length/n);
  data[x]=Math.max(data[x],v);
  labTotals.push(labTotals.at(-1)+stats[i][0])
 }
 const h=v=>211-v*178/(labMax||1);
 let html='';
 for(let i=0;i<=4;i++){
  const y=h((labMax||1)*i/4);html+='<path d="M77 '+y+'H888" stroke="currentColor" opacity=".16"/><text x="69" y="'+(y+4)+'" text-anchor="end">'+labNumber(labMax*i/4)+'</text>'
 }
 const points=Array.from(data,(v,i)=>(77+(i+.5)*811/data.length)+','+h(v));
 html+='<polygon points="77,211 '+points.join(' ')+' 888,211" fill="var(--a)" opacity=".19"/><polyline points="'+points.join(' ')+'" fill="none" stroke="var(--a)" stroke-width="1.7"/>';
 html+='<text x="77" y="232">1</text><text x="482" y="232" text-anchor="middle">Layer</text><text x="887" y="232" text-anchor="end">'+n+'</text>';
 labLine=html;el('labPeak').disabled=labMax===0;
 el('labTop').textContent='Peak '+labNumber(labMax)+' '+labUnit[k]+(labMax?' · layer '+(labPeak+1):'')+(n>810?' · grouped peaks':'');
 showLab(labIndex)
}
function showLab(i,typed=null){
 const p=preview,n=p.layerStats.length,k=+el('labMode').value;
 labIndex=i=Math.max(0,Math.min(Math.round(i)||0,n-1));
 const a=p.layerStats[i],z=p.levels[i],x=77+(i+.5)*811/n,y=211-a[k]*178/(labMax||1);
 labChart.innerHTML=labLine+'<path d="M'+x+' 15V211" stroke="currentColor" stroke-dasharray="4 3"/><circle cx="'+x+'" cy="'+y+'" r="5" stroke="currentColor" fill="var(--a)"/>';
 el('labLayer').value=i+1;const unit=+el('labUnits').value;
 if(typed===null)el('labZ').value=Number((z/unit).toFixed(unit===1?4:6));
 el('labPick').textContent='Layer '+(i+1)+'  ·  Z '+labNumber(z)+' mm  ·  '+labNumber(a[k])+' '+labUnit[k];
 const metrics=[['Deposited',labNumber(a[0])+' g'],['Support',labNumber(a[1])+' g'],['Tower',labNumber(a[2])+' g'],['Travel',labNumber(a[3])+' mm'],['Peak speed',labNumber(a[4])+' mm/s'],['Peak flow',labNumber(a[5])+' mm³/s'],['Retractions',a[6]],['Changes',a[7]]];
 el('labMetrics').innerHTML=metrics.map(([t,v])=>'<div>'+t+'<strong>'+v+'</strong></div>').join('');
 el('labTotals').textContent='Through this layer  '+labNumber(labTotals[i+1])+' g   ·   Above it  '+labNumber(labTotals[n]-labTotals[i+1])+' g   ·   Layer thickness  '+labNumber(z-(p.levels[i-1]||0))+' mm';
 el('labMsg').textContent=typed===null?'Click a peak or enter a height to inspect the nearest layer. This does not resume a print.':'Nearest Z is '+labNumber(z)+' mm. Difference '+labNumber(z-typed)+' mm.';
 el('labAbove').disabled=i===n-1
}
function seekLab(e){
 const r=labChart.getBoundingClientRect(),v=((e.clientX-r.left)/r.width*900-77)/811;
 showLab(Math.floor(v*preview.layerStats.length))
}
labChart.onpointerdown=e=>{if(e.isTrusted)labChart.setPointerCapture(e.pointerId);seekLab(e)};
labChart.onpointermove=e=>{if(labChart.hasPointerCapture(e.pointerId))seekLab(e)};
el('labMode').onchange=plotLab;el('labUnits').onchange=()=>showLab(labIndex);
el('labLayer').onchange=()=>showLab(+el('labLayer').value-1);
el('labZ').oninput=()=>{
 const target=el('labZ').valueAsNumber*(+el('labUnits').value);if(!Number.isFinite(target))return;
 const z=preview.levels;let i=0;
 for(let j=1;j<z.length;j++)if(Math.abs(z[j]-target)<Math.abs(z[i]-target))i=j;
 showLab(i,target)
};
on('labPeak',()=>showLab(labPeak));on('labClose',()=>el('layerLab').close());
function goLab(delta){el('layerLab').close();el('soloPath').checked=true;manual(labIndex+1+delta)}
on('labInspect',()=>goLab(0));on('labAbove',()=>goLab(1));
on('labOpen',()=>{
 if(!preview?.ready||!preview.layerStats?.length)return toast('Wait for the preview to load.');
 stopPlay();labIndex=(preview.n||1)-1;el('labLayer').max=preview.layerStats.length;plotLab();el('layerLab').showModal()
});


function manual(n){stopPlay();jump(n)}
on('upLayer',()=>manual(+el('layerN').value+1));on('downLayer',()=>manual(+el('layerN').value-1));
el('range').oninput=e=>manual(+e.target.value);el('layerN').onchange=e=>manual(+e.target.value);
on('firstPath',()=>manual(1));
on('allPaths',()=>{el('soloPath').checked=false;manual(preview?.count);changeView(true)});
on('layerPlay',()=>{
 if(playing)return stopPlay();
 if(!preview?.ready)return;
 if(preview.n===preview.to)jump(preview.from);
 el('layerPlay').textContent='Pause';
 playing=setInterval(()=>{if(!preview?.ready||preview.n>=preview.to)stopPlay();else jump(preview.n+1)},115)
});
window.addEventListener('keydown',e=>{
 if(view!=='preview'||document.querySelector('dialog[open]')||el('modal').open||['INPUT','SELECT','TEXTAREA','BUTTON'].includes(e.target.tagName)||!preview?.ready)return;
 if(['ArrowDown','ArrowUp','Home','End',' '].includes(e.key)){
  e.preventDefault();if(e.key===' ')el('layerPlay').click();
  else manual(e.key==='Home'?1:e.key==='End'?preview.count:preview.n+(e.key==='ArrowUp'?1:-1))
 }
});
on('rawSave',()=>send('gcodeExport',{hash:plateHash}));
 on('sendToEditor',()=>{const p=plates().find(p=>p.hash===plateHash);if(p)send('openEditor',{target:p.machine.startsWith('Bambu Lab ')?'bambu':p.machine.toLowerCase().startsWith('flashforge ')?'flash':'orca',hash:plateHash})});
 on('toPrinter',()=>{stopPlay();let n=plates().findIndex(p=>p.hash===plateHash);if(n>=0)review(n)});
on('usbSave',()=>send('exportPlate',{hash:plateHash}));
window.viewPlate=hash=>{
 const p=plates().find(p=>p.hash===hash);if(!p)return;
 clearPaths();el('leadMM').value=el('mixVol').value='';wantedMove=0;el('timingDirect').hidden=el('openPairs').hidden=true;el('waste').hidden=true;el('inspection').open=false;ticket++;plateHash=hash;switchTo('preview');
 spoolColors=Array(64).fill('#a8adbc');for(const t of p.tools)if(/^#[a-f0-9]{6}$/i.test(t.color))spoolColors[t.id]=t.color;
 el('viewMode').value=p.tools.length>1?'1':'0';shadingLegend();
 roles.fill(1);for(const b of el('types').children)b.setAttribute('aria-pressed','true');
 el('soloPath').checked=false;el('range').max=el('range').value=el('layerN').value=1;
 changeView(true);status3d('Reading G-code…');
 el('toPrinter').hidden=!p.direct;el('viewTitle').textContent=p.name;el('layerLabel').textContent='Reading G-code…';el('layerInfo').textContent='';el('arcNote').textContent='';ctx.clearRect(-1e5,-1e5,2e5,2e5);
 el('viewStats').innerHTML=[['Printer',p.machine],['Filament',p.tools.map(t=>t.type).join(', ')],['Weight',(+p.weight).toFixed(2)+' g'],['Time',window.desk.duration(p.time)],['Material cost','$'+window.desk.materialCost(p).toFixed(2)],['Nozzle',p.nozzle+' mm']].map(([k,v])=>'<div class="stat"><span>'+k+'</span><b>'+esc(v)+'</b></div>').join('')+p.warnings.map(w=>'<div class="warn">'+esc(w==='bed temperature too high than filament'?'Check bed temperature against the filament profile.':w)+'</div>').join('');
 el('footReview').hidden=true;el('footReview').open=false;
 send('layers',{hash,ticket});
};
function showBases(report){
 const box=el('footReview'),c=el('footMap'),key=el('footKey');
 box.hidden=!report;if(!report)return;
 const {limited,gap,brim,x,y,lines}=report;
 el('footLabel').textContent='Support bases · '+(limited?'Check manually':gap==null?'Over 2 mm':gap<=0?'Possible contact':gap.toFixed(2)+' mm');
 box.open=gap!=null&&gap<.15;
 c.hidden=!lines.length;c.style.display=lines.length?'block':'none';
 key.textContent=lines.length?'Blue part · Green support · Gray brim or skirt':'';
 el('footNote').textContent=limited?'Large first layer. Inspect paths manually.':
  'First layer · estimated edge gap using sliced line widths. '+(brim==null?'':brim<=0?'Base touches brim or skirt. ':'Brim or skirt gap '+brim.toFixed(2)+' mm. ')+
  (lines.length?'8 mm detail at X '+x.toFixed(1)+' Y '+y.toFixed(1)+'.':'');
 if(!lines.length)return;
 const g=c.getContext('2d');g.fillStyle='#101b23';g.fillRect(0,0,c.width,c.height);g.lineCap='round';
 for(const [ax,ay,bx,by,w,k] of lines){
  g.strokeStyle=['','#79bbff','#788592','#5ed7aa'][k];g.lineWidth=w*60;
  g.beginPath();g.moveTo(240+(ax-x)*60,180-(ay-y)*60);g.lineTo(240+(bx-x)*60,180-(by-y)*60);g.stroke()
 }
 g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.arc(240,180,11,0,Math.PI*2);g.stroke()
}
window.chrome.webview.addEventListener('message',e=>{
 const m=e.data;
 if(m.type==='letterPaths')return markReply(m);
 if(view==='preview'&&m.ticket===ticket&&m.hash===plateHash){
  if(m.type==='readProgress')status3d('Reading G-code · '+m.percent+'%');
  if(m.type==='stack'){
   showBases(m.clearance);
   const [x,y]=[0,1].map(i=>m.area.map(v=>v[i])),w=Math.max(...x)-Math.min(...x),h=Math.max(...y)-Math.min(...y);
   pan=[0,0];scale=1;preview={...m,dim:[Math.min(...x)+w/2,Math.min(...y)+h/2,w,h],count:m.ends.length,ready:false,pts:new Uint16Array()};
   el('range').max=el('layerN').max=preview.count;
   el('range').value=el('layerN').value=preview.count;
   auditInit();requestBlock(preview.count)
  }
  if(m.type==='pairPage'&&preview)listPair(m);
  if(m.type==='earlyPoints'&&preview)timingPoints(m);
  if(m.type==='transition'&&preview)swapInfo(m);
  if(m.type==='motion'&&preview?.n===m.layer&&el('inspection').open){
   if(m.offset!==Math.min(Math.floor(wantedMove/16384)*16384,m.size))return;
   if(m.size>0&&m.offset===m.size){wantedMove=m.size-1;inspectRequest();return}
   const b=decode(m.bytes);inspectionPage={...m,d:new DataView(b.buffer,b.byteOffset,b.byteLength)};drawMarks()
  }
  if(m.type==='moves'&&preview&&m.offset===preview.offset&&preview.offset<preview.limit){
   const bytes=new Uint8Array(preview.data.buffer),where=(m.offset-preview.base)*16;
   if(Uint8Array.fromBase64){const arr=Uint8Array.fromBase64(m.bytes);bytes.set(arr,where);preview.offset+=arr.length/16}
   else{const s=atob(m.bytes);for(let i=0;i<s.length;i++)bytes[where+i]=s.charCodeAt(i);preview.offset+=s.length/16}
   requestChunk()
  }
 }

 if(m.type==='slicing'){active=m.active;el('sliceLocal').disabled=active||!meshGood;el('sliceLocal').textContent=active?'Slicing…':'Slice plate';el('resultNote').textContent=active?'Running the local Orca engine':'Local processing • no automatic start'}
 if(m.type==='importMesh')assemblyReceived(m);
 const handled=deckEvent(m);
 if(m.type==='sliced'&&!handled){window.viewPlate(m.hash)}
 if(m.type==='designError'){el('resultNote').textContent=m.text;toast(m.text);el('sliceLocal').disabled=!meshGood}
 if(m.type==='error'&&view==='preview'&&!preview?.ready){status3d(m.text);el('layerLabel').textContent='Preview unavailable'}
});
window.studioTest={exportGeometry,checkBeds:async()=>{
 const beds=await fetch('beds.json').then(r=>r.json()),failed=[];
 for(const [k,b] of Object.entries(beds))try{withBedShape(b,({open,keep})=>{const disk=keep(open.extrude(.1));if(disk.isEmpty()||disk.status()!=='NoError')throw Error(k)})}catch{failed.push(k)}
 return [Object.keys(beds).length,failed]
},project:deckDocument,screen(x,y,z){const r=renderer.domElement.getBoundingClientRect(),p=project(new T.Vector3(x,y,z));return [r.left+p.x,r.top+p.y]},get solid(){return meshGood},get volume(){return volume},get paths(){return preview?.ready?preview.pts.length:0},get ready3(){return !!part3&&preview?.ready},get orbit(){return camera3?.position.toArray()},get shown(){return part3?.geometry.instanceCount},get layer(){return preview?.n},slice,frame,importFile,stl,snapshot};


// Preserve one shared coordinate system when partitioning a finished solid.
function partitions(mapper=(channel,v)=>({channel,g:geometry(v)})){
 const temp=[],keep=o=>{temp.push(o);return o};
 try{
  const groups=new Map(),cuts=items.filter(s=>s.cut).map(s=>makeSolid(s,keep));
  let occupied=null;
  for(const s of [...items].reverse()){
   if(s.cut)continue;
   const material=s.channel||0,solid=makeSolid(s,keep);
   let visible=occupied?keep(solid.subtract(occupied)):solid;
   if(cuts.length)visible=keep(M.difference([visible,...cuts]));
   if(visible.status()!=='NoError')throw Error('Check intersecting parts and colors.');
   const add=(key,v)=>{
    if(v.status()!=='NoError')throw Error('Unable to resolve this paint stroke. Undo and try a different size.');
    if(!v.isEmpty()&&v.volume()>1e-7)groups.set(key,groups.has(key)?keep(M.union([groups.get(key),v])):v)
   };
   for(const b of [...(s.paint||[])].reverse()){
    if(visible.isEmpty())break;
    const mask=maskFor(s,b,keep);
    add(b.mode==='erase'?material:b.channel,keep(M.intersection([visible,mask])));
    visible=keep(visible.subtract(mask))
   }
   add(material,visible);
   occupied=occupied?keep(M.union([occupied,solid])):solid
  }
  if(Math.abs([...groups.values()].reduce((v,s)=>v+s.volume(),0)-volume)>Math.max(.001,volume*1e-5))throw Error('Color volumes do not match. Check the design.');
  return [...groups].sort(([a],[b])=>a-b).map(([channel,v])=>mapper(channel,v,keep))
 }finally{for(const o of temp.reverse())o.delete()}
}
function colorDisplay(){
 const colors=materialPlan.get().colors;
 const solidChannels=new Set(items.filter(s=>!s.cut).map(s=>s.channel||0));
 if(solidChannels.size===1&&!items.some(s=>!s.cut&&s.paint?.length)){if(meshGood)model.material.color.set(colors[[...solidChannels][0]]?.color||'#e98745');return}
 for(const {g,channel} of partitions()){
  model.add(new T.Mesh(g,new T.MeshStandardMaterial({color:colors[channel]?.color||'#e98745',flatShading:true,roughness:.65})))
 }
 model.material.visible=false
}
window.designBridge={
 timing:{decodeTransitions,planTransitions},
 persist(){if(ready)saveDraft()},
 designColors:()=>[...new Set(items.filter(s=>!s.cut).flatMap(s=>[s.channel||0,...(s.paint||[]).filter(b=>b.mode!=='erase').map(b=>b.channel)]))].sort((a,b)=>a-b),
 reassign(mapping){
  if(!meshGood||active||deckJob)throw Error('Wait for the current design to be ready.');
  const count=materialPlan.get().colors.length;
  if(!mapping.size||[...mapping].some(([a,b])=>![a,b].every(n=>Number.isInteger(n)&&n>=0&&n<count)))throw Error('Select two different colors.');
  const channel=n=>mapping.get(n)??n;
  const changed=items.map(s=>s.cut?s:{...s,channel:channel(s.channel||0),paint:s.paint?.map(b=>b.mode==='erase'?b:{...b,channel:channel(b.channel)})});
  const previous=items,old=volume;
  // Resolve overlapping geometry and paint before committing a single undo step.
  try{
   items=changed;
   const volumes=partitions((n,v)=>v.volume());
   if(!volumes.length||Math.abs(volumes.reduce((a,b)=>a+b,0)-old)>Math.max(.0001,old*1e-5))throw Error('The new assignment would change model volume.')
  }finally{items=previous}
  transact(changed,idx,[...peers])
 },
 rememberPalette(){if(ready)withHistory()},
 use(p){
  window.boundPrinter=p;
  if(p){
   el('activeMachine').textContent=p.name;
   el('activeProcess').textContent=el('processType').selectedOptions[0]?.textContent;
   el('activeStock').textContent=el('stock').selectedOptions[0]?.textContent;
  }
  el('profileLink').textContent=p?'Change profile':'Printer profiles';
  adjustBed();if(ready){build();edit(!p);frame('iso')}
 },
 used:()=>items.flatMap(s=>[...new Set([s.channel||0,...(s.paint||[]).filter(b=>b.mode!=="erase").map(b=>b.channel)])]),
 assign(channel){
  if(!items.some((s,i)=>picked(i)&&!s.cut))throw Error('Select a solid first.');
  transact(items.map((s,i)=>!s.cut&&picked(i)?{...s,channel}:s),idx,[...peers])
 },
 redraw(){if(ready){build();saveDraft()}},
 data(parts=true){
  if(!model||!ready||!bounds)throw Error('Open Design & slice first and prepare a solid.');
  const name=el('partName').value,all={name,stl:stl(false)};
  if(!parts)return all;
  const cut=partitions();
  try{
   const colors=materialPlan.get().colors;
   const bodies=cut.map(({channel,g})=>{
    const c=colors[channel];if(!c)throw Error('Assign an available material to each part.');
    return {color:c.color,nozzle:c.nozzle,head:c.head,number:channel+1,stl:stl(false,g)}
   });
   if(!bodies.length||!items.some(s=>s.paint?.length)&&bodies.length!==new Set(items.filter(s=>!s.cut).map(s=>s.channel||0)).size)throw Error('A color has no visible volume. Check parts and holes.');
   return {...all,bodies}
  }finally{for(const {g} of cut)g.dispose()}
 }
};


// Local navigation only. Search never starts slicing, uploads, or printer commands.
const finder=el('finder'),findText=el('findText'),findResults=el('findResults');
let foundIndex=0;
function openFinder(){
 if(document.querySelector('dialog[open]'))return;
 hideMenu();finish();finder.showModal();findText.value='';findMatches();findText.focus()
}
function focusFound(n){
 const rows=findResults.querySelectorAll('button');if(!rows.length)return;
 rows[foundIndex]?.classList.remove('selected');foundIndex=(n+rows.length)%rows.length;
 rows[foundIndex].classList.add('selected');rows[foundIndex].scrollIntoView({block:'nearest'})
}
function findMatches(){
 const term=findText.value.toLowerCase().trim().replaceAll('_',' '),words=term.split(/\s+/),results=[];
 function add(name,hint,extra,run){
  const base=name.toLowerCase(),text=[base,hint,extra].join(' ').toLowerCase().replaceAll('_',' ');
  if(!words.every(w=>text.includes(w)))return;
  results.push({name,hint,run,rank:!term?0:base===term||hint.toLowerCase().replaceAll("_"," ").endsWith("  /  "+term)?-2:text.includes(" / "+term+" ")||extra.replaceAll("_"," ").startsWith(term)?-1:base.startsWith(term)?1:base.includes(term)?2:words.every(w=>base.includes(w))?3:4})
 }
 function design(name,hint,extra,run){
  add(name,'Design  /  '+hint,extra,async()=>{
   if(view!=='design')switchTo('design');await opened;
   if(!ready)return toast('The design engine is still loading.');
   if(painting)endPainting();if(measuring)ruleMode(false);edit(true);
   run()
  })
 }
 design('Workshop CAD','Full editor and shape library','gear torus wedge roof pyramid connectors octagon star sketch revolve',()=>{plateKit.close();openWorkshop(null)});
 for(const [group,actions] of plateKit.catalog){
  for(const [id,title,hint] of actions)design(title,group+' / '+hint,'workshop '+group,()=>plateKit.launch(id))
 }
 design('Measure distance','Two points in mm and inches · Q','ruler length angle',()=>ruleMode(true));
 design('Cut design','Keep a side or both pieces','recovery 50 mm height slice plane split',chooseCut);
 design('Test plate','Color, thread and clearance samples','calibration tolerances first layer sample bridge pin dimensions',()=>el('testOpen').click());
 design('Build plates','Organize and slice multiple plates','duplicate project batch plate manager',showDecks);
 design('One plate per color','AD5X · print separately and assemble','no purge zero switches inserts color split glue',openSolo);
 design('Repeat pattern','Grid, ring, line and arrange','clone circular layout holes spacing array nesting',()=>openPattern());
 design('Lettering','Raise, engrave or inlay text','font emboss letters',()=>openMark());
 design('Add or edit threads','Select a hole, ring or cylinder first','pitch screw bolt threaded',()=>items[idx]&&threadable(items[idx])?openThreads():toast('Select a cylinder, hole or ring in Design first.'));
 design('Make a nut','Select an external thread first','pitch screw matching bolt clearance',()=>items[idx]?.thread&&!female(items[idx])?addMate():toast('Select a threaded post first.'));
 design('Manage colors','Assign a material channel','multi material filament spool palette IFS heads AMS',()=>el('openPalette').click());
 design('Paint','Brush, erase or fill','color plane band',()=>el('paintToggle').click());
 design('Sketch','Freehand drawing and smoothing','shape custom',()=>openSketch());
 design('Move','Move a selected component · M','translate vertical horizontal',()=>targets[idx]?begin('move',null):toast('Select a part first.'));
 design('Open or import','STL, OBJ, 3MF, SVG and .brutal','load mesh logo',()=>el('loadPart').click());
 design('Recovery','Return to a saved draft','checkpoint backup restore',showBackups);
 function profileLink(name,text,extra,id){
  add(name,'Profiles  /  '+text,extra,()=>{
   switchTo('library');const field=el(id);
   if(!field.getClientRects().length)return toast('Choose an applicable printer and nozzle in Profiles.');
   field.scrollIntoView({block:'center'});field.focus()
  })
 }
 profileLink('Printer and nozzle','Search the profile library','Bambu Flashforge Orca printers nozzle size diameter','modelSearch');
 profileLink('Filament by color','Change one color’s PLA settings','volumetric spool flow fan temperature stock','editChannelStock');
 profileLink('Compare presets','Compare, import and export settings','copy process differences','compareRecipes');
 profileLink('Z-Mod preparation','Optional AD5X archive · PC only','firmware guide github zmod purge chute','openMod');
 profileLink('Share color changes','AD5X · print multiple copies on one plate','batch waste tower repeat group','shareCopies');
 profileLink('Find fewer color changes','AD5X · slice six faces','switches purge waste orientation rotation multicolor','compareFaces');
 profileLink('Compare prime towers','AD5X · with and without a tower','purge infill first early cut waste multicolor','compareTower');
 add('Plan a batch','Queue  /  Check grams and cost per spool','inventory quantity remaining stock price',()=>{switchTo('plates');el('batchOpen').disabled?toast('Add a sliced plate to the queue first.'):el('batchOpen').click()});
 add('Layer analysis','Preview  /  Height lookup and peaks','height mm inches chart nearest speed flow retractions',()=>view==='preview'?el('labOpen').click():(switchTo('plates'),toast('Preview a sliced plate, then choose Layer analysis.')));
 add('Themes','Appearance  /  Fonts, colors, buttons and backgrounds','wallpaper style photo preferences',()=>document.querySelector('[data-do=options]').click());
 if(term)for(const [k,d] of Object.entries(window.plateProfiles?.controls()||{})){
  const extra=k+(k==='machine_max_speed_e'?' extruder speed filament drive motor E axis maximum limit':'')+(k==='filament_max_volumetric_speed'?' extruder speed flow rate extrusion':'');
  add(d.label,'Profiles  /  '+d.group+'  /  '+k,extra,()=>{
   switchTo('library');
   if(el('recipe').hidden)return toast('Choose a locally supported printer first.');
   el('settingSearch').value=k;el('settingSearch').dispatchEvent(new Event('input'));
   const input=el('controlRows').querySelector('[data-key="'+k+'"]');
   if(input){
    input.parentElement.classList.add('foundSetting');input.scrollIntoView({block:'center'});input.focus({preventScroll:true});
    setTimeout(()=>input.parentElement?.classList.remove('foundSetting'),2000)
   }
  })
 }
 results.sort((a,b)=>a.rank-b.rank);
 el('findCount').textContent=results.length>70?'First 70 of '+results.length:results.length+' results';
 findResults.replaceChildren();foundIndex=0;
 if(!results.length)findResults.innerHTML='<p>No matches. Try a shorter name or a setting key.</p>';
 for(const r of results.slice(0,70)){
  const b=document.createElement('button');b.innerHTML='<strong>'+esc(r.name)+'</strong><small>'+esc(r.hint)+'</small>';
  b.onclick=async()=>{finder.close();try{await r.run()}catch(e){toast(e.message)}};
  findResults.append(b)
 }
 findResults.scrollTop=0;focusFound(0)
}
on('finderOpen',openFinder);on('findClose',()=>finder.close());findText.oninput=findMatches;
findText.onkeydown=e=>{
 if(['ArrowUp','ArrowDown','Enter'].includes(e.key))e.preventDefault();
 if(e.key==='Enter')findResults.querySelector('button.selected')?.click();
 if(e.key==='ArrowUp'||e.key==='ArrowDown')focusFound(foundIndex+(e.key==='ArrowUp'?-1:1))
};
window.addEventListener('keydown',e=>{
 if(e.ctrlKey&&e.key.toLowerCase()==='k'&&!e.altKey){e.preventDefault();openFinder()}
});

