'use strict';
const $=id=>document.getElementById(id), q=(s,p=document)=>p.querySelector(s);
const send=(action,data={})=>window.chrome.webview.postMessage({action,...data});
let units=[],statusData=[null,null],seen=[],found=[],busy=[],watch=[],files=[],style={},active=-1,preview=-1,latest=[],timer,price=20,selection,scanning=false;
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const paths={grid:'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v6l4 2',gear:'M4 7h8m4 0h5M4 17h3m4 0h10M16 7a2 2 0 1 0-4 0 2 2 0 1 0 4 0M11 17a2 2 0 1 0-4 0 2 2 0 1 0 4 0',wifi:'M2 8Q12-1 22 8M5.5 12Q12 6 18.5 12M9 16Q12 13 15 16M12 20h.1',open:'M12 4H4v16h16v-8M14 3h7v7M21 3 11 13',plus:'M5 12h14M12 5v14',camera:'M2 5h13v14H2zM15 10l7-4v12l-7-4',lamp:'M9 18h6M10 21h4M9 15c0-3-4-3-4-7a7 7 0 0 1 14 0c0 4-4 4-4 7z',expand:'M3 9V3h6M15 3h6v6M3 15v6h6M15 21h6v-6',tune:'M14 3l7 7-11 11H3v-7zM10 7l7 7'};
const icon=k=>`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon)));
const btn=(op,text,cl='',disabled=false,k='')=>`<button data-do="${op}" class="${cl}" ${disabled?'disabled':''}>${k?icon(k):''}${text}</button>`;
const switchTo=id=>{window.dispatchEvent(new CustomEvent("studioPage",{detail:id}));document.querySelectorAll('section').forEach(s=>s.hidden=s.id!=id);document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page==id));window.scrollTo(0,0)};
function toast(t){$('toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',6500)}
function dialog(title,html,i=-1,wide=false){
 active=i;$('caption').textContent=title;$('issue').textContent='';$('body').innerHTML=html;$('modal').classList.toggle('wide',wide);if(!$('modal').open)$('modal').showModal()
}
$('modal').onclose=()=>{if($('modal').open)return;active=-1;preview=-1;appearance.close(style);$('body').replaceChildren()};
const mins=v=>{if(!Number(v))return '—';let m=Math.ceil(v/60);return [m>=1440?Math.floor(m/1440)+'d':'',m%1440>=60?Math.floor(m%1440/60)+'h':'',m%60?m%60+'m':''].filter(Boolean).join(' ')};
const color=s=>/^#[0-9a-f]{6}$/i.test(s)?s:'#414751';
const swatch=s=>`<i class="swatch" style="background:${color(s)}"></i>`;
const temp=(v,t)=>v!==''&&v!=null?Math.round(v)+'°'+(+t?' / '+Math.round(t)+'°':''):'—';
function label(i){
 let u=units[i],reported=statusData[i]?.label||found.find(f=>f.serial===u.serial)?.label;
 return reported&&/^Printer [12]$/.test(u.name)?reported:u.name;
}
const lastFrame=[];
function cameraAge(i){
 if(!watch[i])return;
 const age=lastFrame[i]?Math.floor((Date.now()-lastFrame[i])/1000):null;
 for(const node of [$('fresh'+i),preview===i?$('expandedAge'):null])if(node){
  node.classList.toggle('delayed',age===null||age>=6);
  node.textContent=age===null?'Waiting for camera':age>=6?'Last frame '+age+'s ago':'Live'
 }
}
setInterval(()=>units.forEach((_,i)=>cameraAge(i)),1000);
function equipment(i){return JSON.parse(localStorage.getItem('hardware4.'+units[i].serial)||'{"camera":true,"light":true}')}
function card(i){
 const u=units[i],d=statusData[i],paired=u.paired,connect=d!=null,video=watch[i],locked=busy[i]||!connect;
 const state=d?.state||(!paired?(found.some(f=>f.serial==u.serial)?'Discovered':'Pairing needed'):'Offline');
 const run=state=='printing',pause=['pause','paused'].includes(state);
 let p=Math.max(0,Math.min(100,Math.round(Number(d?.progress||0)*1000)/10));
 let el=$('card'+i);
 if(!el){el=document.createElement('article');el.className='card';el.dataset.i=i;el.id='card'+i;el.innerHTML='<div class="top"></div><div class="camera"></div><div class="controls"></div><div class="values"></div>';$('cards').append(el)}
 q('.top',el).innerHTML=`<div class="title head"><div class="row clip"><span class="index">0${i+1}</span><div class="clip"><h2 class="clip">${esc(label(i))}</h2><div class="mono">AD5X &nbsp;·&nbsp; ${u.serial?'••'+esc(u.serial.slice(-4)):'Unassigned'}</div></div></div><div class="row"><span class="pill ${connect?'green':''}">${esc(busy[i]?'Working…':state[0].toUpperCase()+state.slice(1))}</span><button data-do="pair" title="Printer settings" class="sub">${icon('gear')}</button></div></div>`;
 let box=q('.camera',el);el.classList.toggle('online',!!connect);el.classList.toggle('viewing',!!video);
 if(video){
  if(!$('feed'+i))box.innerHTML=`<img class="feed" id="feed${i}" alt=""><span class="frameAge delayed" id="fresh${i}">Waiting for camera</span><div style="position:absolute" id="loading${i}">Connecting camera…</div><div class="float">${btn('expand','Expand','small',false,'expand')}</div>`;
 }else box.innerHTML=`<div class="setup"><img src="printer.png" alt="AD5X"><div><h3>${connect?(run?'Printing':pause?'Print paused':'Camera standby'):paired?'Waiting for printer':'Connect over Wi-Fi'}</h3><p>${connect?(run||pause?esc(d?.job||'Live camera available'):'Live view available'):paired?'Check that LAN Only is enabled and both devices are on the same network.':u.ip?'Use the Printer ID on the touchscreen to unlock local controls.':'Find printers or enter the local address and Printer ID.'}</p>${connect?btn('watch','Watch camera','primary',locked,'camera'):btn('pair',paired?'Check connection':'Pair printer','primary',busy[i],'wifi')}</div></div>`;
 q('.controls',el).innerHTML=`<div class="toolbar"><div class="row">${btn(video?'stop':'watch',video?'Hide':'Camera','',!video&&locked,'camera')}${btn(d?.light=='open'?'off':'on',d?.light=='open'?'Light off':'Light on',d?.light=='open'?'lit':'',locked,'lamp')}</div><div class="row">${btn(pause?'continue':'pause',pause?'Resume':'Pause','',locked||!(run||pause))}${btn('cancel','Cancel','danger',locked||!(run||pause||state=='heating'))}${btn('tune',icon('gear'),'sub',locked).replace('<button','<button title="Camera, temperature, speed and fan"')}</div></div>`;
 const err=d?.error&&!['0','00000000'].includes(d.error);
 const hw=equipment(i);
 if(connect&&!hw.camera&&!video)box.innerHTML='<div class="setup"><img src="printer.png" alt=""><div><h3>Camera not fitted</h3><p>Enable it in Controls when installed.</p></div></div>';
 for(const button of el.querySelectorAll('button[data-do]')){
  if(['watch','stop'].includes(button.dataset.do)&&!video&&!hw.camera)button.hidden=true;
  if(['on','off'].includes(button.dataset.do)&&!hw.light)button.hidden=true;
 }
 q('.values',el).innerHTML=`<div class="reading"><div class="stat"><div class="job" title="${esc(d?.job)}">${esc(err?'Printer error '+d.error:d?.job||(connect?(run?'Printing':pause?'Paused':'No active job'):!paired?'Awaiting pairing':'Waiting for status'))}</div><b>${d?p+'%':'—'}</b></div><div class="track"><div style="width:${p}%"></div></div><div class="metrics">${[['Nozzle',temp(d?.nozzle,d?.hot)],['Bed',temp(d?.bed,d?.platform)],['Layer',d?.layers>0?d.layer+' / '+d.layers:'—'],['Remaining',mins(d?.eta)]].map(([k,v])=>`<div><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}</div></div>${run&&+d.eta>0?'<div class="finishLine">Estimated finish <strong>'+esc(new Date(Date.now()+1000*+d.eta).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit'}))+'</strong></div>':''}${ifsCard(d,paired)}`;
 $('summary').textContent=statusData.filter(Boolean).length+' / 2 connected   •   '+found.length+' discovered on Wi-Fi';
}
function pair(i){
 const u=units[i];
 dialog('Connect '+label(i),`<p>When this printer is idle, open <b>Settings → Network → Network Mode</b> and enable <b>LAN Only</b>. Cloud access will stop for this printer while enabled.</p>
 <label>Discovered on Wi-Fi<select id="found"><option value="">Manual entry</option>${found.map(f=>`<option value="${esc(f.serial)}" ${f.serial===u.serial?'selected':''}>${esc(f.label||'AD5X')} • ${esc(f.serial.slice(-4))} &nbsp; / &nbsp; ${esc(f.ip)}</option>`).join('')}</select></label>
 <div class="row"><label style="flex:2">Panel name<input maxlength="36" id="name" value="${esc(label(i))}"></label>${btn('name','Save name')}</div>
 <div class="row"><label>Wi-Fi address<input id="ip" value="${esc(u.ip)}"></label><label>Serial number<input id="sn" value="${esc(u.serial)}"></label></div>
 <label for="pin">Printer ID from the LAN Only screen</label><div class="row"><input id="pin" style="font-family:Consolas;letter-spacing:2px;margin:0" type="password" autocomplete="off" maxlength="32" autocapitalize="off" spellcheck="false" placeholder="${u.paired?'Saved':'LAN ID'}"><button style="flex:0" type="button" id="reveal">Show</button></div><div class="stat muted" style="margin:7px 0"><span id="help">Match upper and lower case and any leading zeros.</span><span id="length"></span></div>
 <p class="muted">The LAN ID differs from the serial number above. Windows protects it on this PC.</p>
 ${btn('connect','Test & save','primary')}${u.paired?btn('forget','Forget saved ID','sub danger'):''}`,i);
 $('found').onchange=()=>{let f=found.find(v=>v.serial==$('found').value);if(f){$('ip').value=f.ip;$('sn').value=f.serial;$('pin').value=''}};
 const lock=()=>{let picked=found.find(f=>f.serial===$('found').value);$('sn').readOnly=$('ip').readOnly=!!picked;if(picked){$('ip').value=picked.ip;$('sn').value=picked.serial}};
 lock();$('found').addEventListener('change',()=>{lock();$('pin').value='';$('length').textContent='';$('issue').textContent=''});
 const mask=()=>{$('pin').type='password';$('reveal').textContent='Show'};
 $('reveal').onclick=()=>{if($('pin').type==='text')mask();else{$('pin').type='text';$('reveal').textContent='Hide'}};
 $('pin').oninput=()=>{$('length').textContent=$('pin').value.trim().length+' typed';$('issue').textContent=''};
 $('pin').onkeydown=e=>{if(e.key==='Enter')q('[data-do=connect]').click();else $('help').textContent=e.getModifierState('CapsLock')?'Caps Lock is on.':'Match upper and lower case and any leading zeros.'};
 if(u.ip)$('pin').focus();
}
// Queue estimates stay separate from device commands. Plate identities are content hashes.
let visibleBatch=[],batchEntries=[],batchText='',batchChannels=[];
const useRates=()=>localStorage.getItem('priceBasis6')==='preset';
const costRate=t=>useRates()&&Number.isFinite(t.kg)&&t.kg>=0?t.kg:price;
function materialCost(f){
 const total=f.tools.reduce((sum,t)=>sum+t.grams,0);
 const weighted=total>0?f.tools.reduce((sum,t)=>sum+costRate(t)*t.grams,0)/total:price;
 return Number(f.weight||total)*weighted/1000
}
const stockID=t=>'supply6.'+JSON.stringify([t.type.toUpperCase(),t.color.toUpperCase(),t.preset||'']);
function chuteKey(i,nozzle){
 const serial=units[i]?.serial;
 return 'chute7.'+JSON.stringify([serial||'local-slot-'+i,nozzle])
}
function chuteReadings(i,nozzle){
 let entries;
 try{entries=JSON.parse(localStorage.getItem(chuteKey(i,nozzle))||'[]')}catch{return []}
 if(!Array.isArray(entries))return [];
 return entries.filter(s=>typeof s?.name==='string'&&Number.isSafeInteger(s.changes)&&s.changes>0&&s.changes<=1e7&&Number.isFinite(s.g)&&s.g>=0&&s.g<=Math.min(10000,s.changes*100)).slice(0,100)
}
function chuteRate(i,nozzle){
 const records=chuteReadings(i,nozzle);
 return records.length?records.reduce((a,b)=>a+b.g,0)/records.reduce((a,b)=>a+b.changes,0):null
}
function boundedInput(field,lo,hi){
 const amount=field.valueAsNumber;
 return Number.isFinite(amount)&&amount>=lo&&amount<=hi?amount:null
}
function batchInputs(){
 const extra=boundedInput($('batchExtra'),0,100),margin=boundedInput($('batchMargin'),0,100);
 if(margin===null||extra===null&&$('batchExtra').value!=='')return null;
 return {extra,margin}
}
function updateBatch(){
 const settings=batchInputs(),groups=new Map();
 let jobs=0,grams=0,seconds=0,cost=0,untracked=0,changes=0,overage=0;
 const format=n=>Number(n).toFixed(2),names=[];
 const invalid=()=>{$('batchMetrics').replaceChildren();$('batchNeeds').replaceChildren();$('batchNote').textContent='Enter whole quantities from 0 to 999 and allowances from 0 to 100.';$('batchCopy').disabled=true};
 if(!settings)return invalid();
 const {extra,margin}=settings;
 localStorage.setItem('batchReserve6',String(margin));localStorage.setItem('profiles4.extraIFS',JSON.stringify(extra===null?'':String(extra)));
 for(const {f,input} of batchEntries){
  const n=boundedInput(input,0,999);
  if(!Number.isInteger(n))return invalid();
  input.closest('.batchJob').classList.toggle('off',!n);
  localStorage.setItem('quantity6.'+f.hash,n);
  if(!n)continue;
  names.push(n+' × '+f.name+' · '+f.machine);jobs+=n;seconds+=Number(f.time)*n;
  const multicolor=f.direct&&f.tools.length>1,loads=multicolor&&JSON.parse(localStorage.getItem('loads5.'+f.hash)||'null');
  const counted=loads&&f.tools.every(t=>Number.isInteger(loads[t.id])&&loads[t.id]>=0);
  if(multicolor&&(!counted||extra===null))untracked+=n;
  const declared=f.tools.reduce((sum,t)=>sum+t.grams,0),correction=Math.max(1,+f.weight/declared||1);
  for(const t of f.tools){
   const key=stockID(t),rate=costRate(t),delta=counted?loads[t.id]*n:0;
   const added=delta*(extra||0),g=t.grams*correction*n+added;
   if(!groups.has(key))groups.set(key,{key,t,grams:0,cost:0});
   const entry=groups.get(key);
   entry.grams+=g;entry.cost+=g*rate/1000;cost+=g*rate/1000;grams+=g;changes+=delta;overage+=added
  }
 }
 batchChannels=Array.from(groups.values()).sort((a,b)=>b.grams-a.grams);
 const metrics=[[jobs+' prints',mins(seconds)],['Filament incl. allowance',format(grams)+' g'],['Have ready (+'+margin+'%)',format(grams*(1+margin/100))+' g'],['Estimated material cost','$'+format(cost)]];
 $('batchMetrics').innerHTML=metrics.map(([k,v])=>'<div>'+esc(k)+'<strong>'+esc(v)+'</strong></div>').join('');
 $('batchNeeds').innerHTML=batchChannels.map(({key,t,grams,cost},i)=>'<div class="batchNeed">'+swatch(t.color)+'<div><b>'+esc(t.type)+' · '+esc(t.color)+'</b><span class="muted">'+esc(t.preset||'Shared material')+'</span></div><div><b>'+Math.ceil(grams*(1+margin/100))+' g ready</b><span class="muted">'+format(grams)+' g · $'+format(cost)+'</span></div><input type="number" min="0" max="100000" step=".1" placeholder="On hand (g)" aria-label="On hand for color '+(i+1)+' in grams" value="'+esc(localStorage.getItem(key)||'')+'"><span class="batchBalance"></span></div>').join('');
 const notes=[];
 if(changes&&extra>0)notes.push(format(overage)+' g added for '+changes+' measured AD5X switches.');
 if(untracked)notes.push(untracked+' prints exclude internal IFS waste. Preview each and set grams per change.');
 if(!jobs)notes.push('Set at least one quantity.');
 function balances(){
  let short=0,unknown=0;const entries=[];
  [...$('batchNeeds').children].forEach((row,i)=>{
   const {t,grams}=batchChannels[i],v=boundedInput(q('input',row),0,100000),need=Math.ceil(grams*(1+margin/100));
   const message=v===null?'Unknown':v<need?Math.ceil(need-v)+' g short':Math.floor(v-need)+' g spare';
   if(v===null)unknown++;else if(v<need)short++;
   row.classList.toggle('short',v!==null&&v<need);q('.batchBalance',row).textContent=message;
   entries.push(t.type+' '+t.color+' '+(t.preset||'')+' · '+need+' g ready · '+message)
  });
  const status=[...(short?[short+' short']:[]),...(unknown?[unknown+' unknown']:[]),...notes];
  $('batchNote').textContent=status.join('   ·   ')||(jobs?'All entered amounts cover this batch.':'');
  batchText=['Brutal Slicer  /  Material list',...names,'',...metrics.map(([k,v])=>k+'   '+v),'',...entries,'',...notes].join('\n');
  $('batchCopy').disabled=!jobs
 }
 [...$('batchNeeds').children].forEach((row,i)=>{
  const f=q('input',row);
  f.oninput=()=>{const v=boundedInput(f,0,100000);if(v===null)localStorage.removeItem(batchChannels[i].key);else localStorage.setItem(batchChannels[i].key,String(v));balances()}
 });
 balances()
}
function showBatch(){
 if(!visibleBatch.length)return toast('Choose queued plates first.');
 $('batchMargin').value=localStorage.getItem('batchReserve6')??'5';
 $('batchRates').value=useRates()?'preset':'manual';
 $('batchExtra').value=JSON.parse(localStorage.getItem('profiles4.extraIFS')||'""');
 $('batchJobs').innerHTML=visibleBatch.map(({f})=>'<div class="batchJob"><img src="'+f.image+'" alt=""><div><b>'+esc(f.name)+'</b><span class="muted">'+esc(f.machine)+' · '+f.tools.length+' colors'+(f.warnings.length?' · Review warnings':'')+'</span></div><div>'+mins(f.time)+'</div><div>'+Number(f.weight).toFixed(1)+' g</div><input type="number" aria-label="Copies of '+esc(f.name)+'" min="0" max="999" step="1" value="'+esc(localStorage.getItem('quantity6.'+f.hash)??'1')+'"></div>').join('');
 batchEntries=visibleBatch.map(({f},i)=>({f,input:q('input',$('batchJobs').children[i])}));
 $('batchHardware').hidden=true;updateBatch();$('batchBox').showModal()
}
function showSpools(){
 const panel=$('batchHardware');
 panel.hidden=!panel.hidden;if(panel.hidden)return;
 panel.innerHTML='<p class="muted">Manual grams per slot are shared with Review & send. Match colors by eye. These amounts stay separate from your batch supply above.</p>';
 units.forEach((unit,i)=>{
  if(!unit.serial)return;
  const d=statusData[i],key='spools4.'+unit.serial,stored=JSON.parse(localStorage.getItem(key)||'{}');
  const card=document.createElement('div');card.className='batchUnit';card.innerHTML='<b>'+esc(label(i))+'</b>';
  for(let n=1;n<=4;n++){
   const slot=d?.slots?.find(s=>+s.id===n),l=document.createElement('label');
   l.innerHTML='Slot '+n+' '+(slot?.loaded?swatch(slot.color)+esc(slot.material):slot?'Empty':'Offline')+'<input type="number" min="0" max="5000" placeholder="Unknown" value="'+esc(stored[n]??'')+'">';
   const input=q('input',l);
   input.oninput=()=>{stored[n]=boundedInput(input,0,5000)??'';localStorage.setItem(key,JSON.stringify(stored))};
   card.append(l)
  }
  panel.append(card)
 });
 if(panel.children.length===1)panel.textContent='No AD5X printer is configured.'
}
$('batchFromPrinter').onclick=showSpools;$('batchOpen').onclick=showBatch;$('batchClose').onclick=()=>$('batchBox').close();
$('batchJobs').oninput=$('batchMargin').oninput=$('batchExtra').oninput=updateBatch;
$('batchRates').onchange=()=>{localStorage.setItem('priceBasis6',$('batchRates').value);queue();updateBatch()};
$('batchAll').onclick=$('batchNone').onclick=e=>{for(const {input} of batchEntries)input.value=e.currentTarget.id==='batchAll'?1:0;updateBatch()};
$('batchCopy').onclick=async()=>{try{await navigator.clipboard.writeText(batchText);$('batchNote').textContent='Material list copied to the clipboard.'}catch{$('batchNote').textContent='Clipboard unavailable. Select and copy the amounts manually.'}};


function queue(){
 renderSent();
 $('count').textContent=files.length;
 const rows=files.map((f,n)=>`<div class="plate" data-index="${n}">${plateStar(f.hash)}<img src="${f.image}" alt="Plate"><div class="grow clip"><b class="clip" title="${esc(f.name)}">${esc(f.name)}</b><div class="muted">${esc(f.machine)+" · "+esc(f.tools.map(t=>t.type).join(' / '))} &nbsp;·&nbsp; ${esc(f.nozzle)} mm &nbsp;·&nbsp; ${mins(f.time)} &nbsp;·&nbsp; ${Math.ceil(+f.weight)} g &nbsp;·&nbsp; $${materialCost(f).toFixed(2)}</div>${f.warnings.length?'<span style="color:var(--a);font-size:12px">Review slicer warnings</span>':''}</div>${btn('layers','Preview')}${f.direct?btn('review','Review & send'):btn('saveJob','Export 3MF')}${btn('remove','✕','sub')}</div>`);
 const term=$('queueSearch').value.trim().toLowerCase(),sort=$('queueSort').value;
 const picked=files.map((f,n)=>({f,n})).filter(({f})=>(!$('starOnly').checked||keepSet.has(f.hash))&&(!$('warnOnly').checked||f.warnings.length)&&[f.name,f.machine,...f.tools.flatMap(t=>[t.type,t.color,t.preset]),...f.warnings].join(' ').toLowerCase().includes(term));
 picked.sort((a,b)=>sort==='name'?a.f.name.localeCompare(b.f.name,undefined,{numeric:true}):sort==='time'?+a.f.time-b.f.time:sort==='weight'?+a.f.weight-b.f.weight:sort==='old'?a.n-b.n:b.n-a.n);
 visibleBatch=picked;$('batchOpen').disabled=!picked.length;
 const grams=picked.reduce((v,{f})=>v+Number(f.weight||0),0),seconds=picked.reduce((v,{f})=>v+Number(f.time||0),0);
 $('queueTotals').textContent=picked.length+' of '+files.length+' plates   ·   '+mins(seconds)+' total   ·   '+grams.toFixed(1)+' g   ·   $'+picked.reduce((sum,{f})=>sum+materialCost(f),0).toFixed(2)+' material';
 $('list').innerHTML=picked.map(({n})=>rows[n]).join('')||(files.length?'<div class="empty">No plates match these filters.</div>':'<div class="empty">Queue empty. Add a sliced plate or restore one from Sent.</div>');
 $('short').innerHTML=rows.at(-1)||`<div class="empty">No plates in the queue. ${btn('edit','Open with advanced editor','sub',false,'open')}</div>`;
}
$('queueSearch').oninput=$('warnOnly').onchange=$('starOnly').onchange=$('queueSort').onchange=queue;
let historyRows=[];
function filterEvents(){
 const term=$('eventSearch').value.trim().toLowerCase();
 $('events').innerHTML=historyRows.filter(e=>(e.time+' '+e.text).toLowerCase().includes(term)).map(e=>'<div class="entry"><span class="mono">'+esc(e.time)+'</span>'+esc(e.text)+'</div>').join('')||'<div class="empty">'+(term?'No matching activity.':'No local activity yet.')+'</div>'
}
$('eventSearch').oninput=filterEvents;
const canSend=d=>d?.state==='ready'&&(!d.error||d.error==='0'||d.error==='00000000');
function refreshDestination(){
 if(!$('modal').open||!$('target')||!$('map'))return;
 const dest=$('target'),chosen=dest.value;
 units.forEach((u,i)=>{
  const d=statusData[i],opt=dest.options[i];
  opt.disabled=!canSend(d);
  opt.textContent=label(i)+' • '+u.serial.slice(-4)+' • '+(d?.state==='ready'&&!canSend(d)?'Fault':d?.state||'Offline')
 });
 // Never redirect a reviewed job to a different printer on a status refresh.
 dest.value=chosen;
 const d=chosen!==''?statusData[+chosen]:null;
 if(chosen!==''&&!canSend(d)){
  dest.selectedIndex=-1;active=-1;map();
  $('issue').textContent='Printer state changed. Select a ready printer and review the transfer again.'
 }else if(chosen!==''&&d.signature!==$('map').dataset.sig){
  map();$('issue').textContent='The filament slots changed. Check the mapping again.'
 }
}
function review(n){
 selection=files[n];const f=selection;if(!f?.direct)return toast('Use Export 3MF for this machine.');
 dialog('Review & send',`<h3>${esc(f.name)}</h3><p>${esc(f.nozzle)} mm nozzle &nbsp; · &nbsp; ${mins(f.time)} &nbsp; · &nbsp; ${esc(f.weight)} g</p>${f.warnings.map(w=>`<div class="warn">Slicer warning — ${esc(w==='bed temperature too high than filament'?'Check bed temperature against the filament profile.':w)}</div>`).join('')}
 ${plateStar(f.hash,true)}<label>Destination<select id="target">${units.map((u,i)=>`<option value="${i}" ${canSend(statusData[i])?'':'disabled'}>${esc(label(i))} • ${esc(u.serial.slice(-4))} • ${esc(statusData[i]?.state||'Offline')}</option>`).join('')}</select></label><div id="map"></div>`);
 $('target').onchange=()=>{$('issue').textContent='';map()};map();
}
function map(){
 let v=$('target').value;let d=statusData[+v];let f=selection;
 if(v===''||!canSend(d)){$('map').innerHTML='<p>Connect an idle printer that reports Ready to send this plate.</p>';return}
 active=+v;
 $('map').innerHTML=f.tools.map(t=>`<label>${swatch(t.color)} Tool ${t.id+1} · ${esc(t.type)} · ${Math.ceil(t.grams)} g<select class="slotPick"><option value="">Choose IFS slot</option>${d.slots.map(s=>`<option value="${+s.id}" ${s.loaded&&s.material.toUpperCase()==t.type.toUpperCase()?'':'disabled'}>${esc(s.id)} — ${s.loaded?esc(s.material+' '+s.color):'Empty'}</option>`).join('')}</select></label>`).join('')+`<label>After transfer<select id="mode"><option value="save">Upload only</option><option value="start">Start printing immediately</option></select></label><label><input type="checkbox" id="level" checked>Level before printing</label><label><input type="checkbox" id="tl">Record time-lapse if supported</label>
 <label><input type="checkbox" id="checked">I reviewed the file, nozzle, warnings and filament. The bed is clear if starting now.</label>
 ${btn('upload','Confirm upload','primary')}`;
 $('map').dataset.sig=d.signature;
 const rows=document.createElement('div');rows.className='remaining';
 const picks=[...document.querySelectorAll('.slotPick')];
 const key='spools4.'+units[active].serial;
 const loads=JSON.parse(localStorage.getItem('loads5.'+f.hash)||'null');
 const observed=f.direct?chuteRate(active,f.nozzle):null;
 const extra=observed??Number(JSON.parse(localStorage.getItem('profiles4.extraIFS')||'0'));
 const match=document.createElement('div');
 match.innerHTML='<button id="matchSlots">Match material & color</button><div class="muted" id="matches"></div>';
 $('map').prepend(match);
 const rgb=s=>/^#?[a-f0-9]{6}$/i.test(s)?s.replace('#','').toUpperCase():'';
 $('matchSlots').onclick=()=>{
  const occupied=new Set(picks.filter(p=>p.value).map(p=>p.value));let count=0;
  picks.forEach((pick,i)=>{
   if(pick.value)return;
   const tool=f.tools[i],matches=d.slots.filter(slot=>slot.loaded&&!occupied.has(String(slot.id))&&slot.material.toUpperCase()===tool.type.toUpperCase()&&rgb(tool.color)&&rgb(tool.color)===rgb(slot.color));
   if(matches.length===1){pick.value=String(matches[0].id);occupied.add(pick.value);count++}
  });
  $('matches').textContent=count+' exact matches added. Check each slot. Duplicate or unmatched colors need a manual choice.';
  stockCheck()
 };
 let stored=JSON.parse(localStorage.getItem(key)||'{}');
 rows.innerHTML='<p>PLA / material left in grams · optional manual estimates</p><div class="row">'+[1,2,3,4].map(n=>'<label>Slot '+n+'<input type="number" min="0" max="5000" placeholder="Unknown" value="'+esc(stored[n]??'')+'"></label>').join('')+'</div><p class="refillHint"></p><p class="balance"></p>';
 $('map').insertBefore(rows,$('mode').parentElement);
 function stockCheck(){
  const required={};let issues=[];
  picks.forEach((el,n)=>{const slot=el.value;if(slot)required[slot]=(required[slot]||0)+Number(f.tools[n].grams)+(loads&&extra>0?extra*Number(loads[f.tools[n].id]||0):0)});
  if(Object.keys(required).length<picks.filter(s=>s.value).length)issues.push('Multiple colors are mapped to the same spool.');
  for(const [n,grams] of Object.entries(required))if(stored[n]!=null&&stored[n]!==''&&+stored[n]<grams)issues.push('Slot '+n+' needs '+Math.ceil(grams)+' g. Load enough material before starting.');
  const balances=Object.entries(required).map(([slot,need])=>'Slot '+slot+' · '+need.toFixed(1)+' g needed'+(stored[slot]!=null&&stored[slot]!==''?' · '+(+stored[slot]-need).toFixed(1)+' g left':''));
  q('.refillHint',rows).textContent=refillHint(d,Object.keys(required));
  q('.balance',rows).textContent=[...balances,issues.join(' ')||'Check remaining filament before printing.',...(f.tools.length>1?[loads&&extra>0?'Includes '+Number(extra.toFixed(5))+' g extra per incoming switch'+(observed!==null?' from this printer’s readings.':'.'):'Internal IFS purge may be extra. Open Preview and add a measured allowance in Compare.']:[])].join('  /  ');
  q('.balance',rows).classList.toggle('warn',issues.length>0);$('checked').checked=false;
 }
 rows.querySelectorAll('input').forEach((e,i)=>e.oninput=()=>{stored[i+1]=e.value;localStorage.setItem(key,JSON.stringify(stored));stockCheck()});
 picks.forEach(e=>e.onchange=stockCheck);stockCheck();
 $('mode').onchange=()=>{$('checked').checked=false;q('[data-do=upload]').textContent=$('mode').value=='start'?'Confirm & start print':'Confirm upload'};
 $('tl').onchange=$('level').onchange=()=>{$('checked').checked=false};
}
function tune(i){
 const d=statusData[i];if(!d)return;
 dialog(label(i)+' • '+units[i].serial.slice(-4)+' controls',`<div class="mono">AD5X &nbsp; / &nbsp; ${esc(d.firmware)} &nbsp; / &nbsp; ${esc(d.state)}</div>
 <div class="row"><label><input id="hasCamera" type="checkbox" ${equipment(i).camera?'checked':''}> Camera fitted</label><label><input id="hasLight" type="checkbox" ${equipment(i).light?'checked':''}> Light fitted</label></div><p>Camera requires a compatible camera attached to the printer. Hiding the view ends this app’s connection only.</p>${btn('enableCamera','Enable printer camera','','','camera')}
 <p>Adjustments are available during printing. Temperature limits below are for PLA. Confirm settings against the spool.</p>${[['speed','Speed %',50,125,d.speed||100],['fan','Fan %',0,100,Math.round(d.fan/2.55)],['nozzle','Nozzle °C',180,230,d.hot],['bed','Bed °C',40,70,d.platform]].map(([op,l,min,max,v])=>`<div class="row"><label>${l} (${min}–${max})<input type="number" id="v${op}" min="${min}" max="${max}" value="${Number(v)}"></label>${btn(op,'Set '+l.split(' ')[0].toLowerCase(),'',d.state!='printing')}</div>`).join('')}`,i)
}
document.addEventListener('change',e=>{
 if(active<0||!['hasCamera','hasLight'].includes(e.target.id))return;
 const hw={camera:$('hasCamera').checked,light:$('hasLight').checked};
 localStorage.setItem('hardware4.'+units[active].serial,JSON.stringify(hw));
 if(!hw.camera&&watch[active]){watch[active]=false;send('stop',{i:active})}card(active)
});
function apply(){appearance.apply(style);price=Number(style.price??20);queue()}
function options(){appearance.open(style)}
async function save(){
 const next=await appearance.read();
 if(!next)return;
 style=next;apply();send('style',{prefs:style});$('modal').close()
}
function problem(t){if($('modal').open){$('issue').textContent=t;$('issue').scrollIntoView({block:'nearest'})}else toast(t)}
function click(b){
 let op=b.dataset.do,i=b.closest('article')?+b.closest('article').dataset.i:active,n=+b.closest('.plate')?.dataset.index,d=statusData[i],m=$('modal');
 if(b.dataset.page){switchTo(b.dataset.page);return}
 const close=()=>m.close();
 switch(op){
  case 'options':return options();
  case 'save':return save().catch(()=>problem('Could not save preferences. Check the selected background and available storage.'));
  case 'close':return close();
  case 'slice':return dialog('Quick slice',`<p>Select a trusted Orca 3MF project with embedded printer and filament settings. A new sliced copy goes into your queue for review. For STL or OBJ use Design & slice. For STEP use Advanced.</p><label>Plate number<input id="plateNo" type="number" min="1" max="36" value="1"></label><label><input id="useAccel" type="checkbox" checked>Use custom acceleration defaults for AD5X only</label><label><input id="quickTrees" type="checkbox" checked>Use easy-release hollow trees</label><p class="muted">For AD5X projects with supports enabled, a 0.4 mm nozzle and PLA. Build plate only, critical areas, 0.24 mm contact gap and 0.2 mm base clearance. Check overhangs and brims in Preview. Uncheck to keep project support settings.</p>${btn('run','Choose 3MF & slice','primary')}`);
  case 'run':if(!$('plateNo').value||!$('plateNo').checkValidity())return problem('Choose plate 1–36.');send('slice',{plate:+$('plateNo').value,defaults:$('useAccel').checked,contour:$('quickTrees').checked});return close();
  case 'scan':$('scan').disabled=true;return send('discover');
  case 'pair':return pair(i);
  case 'name':if(!$('name').value.trim())return problem('Enter a name first.');send('name',{i,name:$('name').value});return close();
  case 'connect':$('pin').type='password';$('reveal').textContent='Show';b.disabled=true;$('issue').textContent='Testing local connection…';return send('pair',{i,ip:$('ip').value.trim(),serial:$('sn').value.trim(),name:$('name').value,code:$('pin').value});
  case 'forget':if(!confirm('Forget the saved LAN ID for '+label(i)+' on this computer?'))return;send('forget',{i});statusData[i]=null;return close();
  case 'watch':lastFrame[i]=null;watch[i]=true;card(i);return send('watch',{i});
  case 'stop':watch[i]=false;card(i);return send('stop',{i});
  case 'expand':preview=i;dialog(label(i)+' • '+units[i].serial.slice(-4)+' • Camera','<div class="expandedFeed"><img id="full" alt="Waiting for next frame"><span class="frameAge" id="expandedAge"></span></div>',i,true);if($('feed'+i)?.getAttribute('src'))$('full').src=$('feed'+i).src;cameraAge(i);return;
  case 'tune':return tune(i);
  case 'star':return send('starPlate',{hash:b.dataset.hash,keep:!keepSet.has(b.dataset.hash)});
  case 'restoreSent':return send('restorePlate',{hash:b.dataset.hash});
  case 'remove':if(confirm('Remove '+files[n].name+' from the queue? The file stays on your computer.'))send('remove',{hash:files[n].hash});return;
  case 'saveJob':return send('exportPlate',{hash:files[n].hash});case 'layers':return window.viewPlate(files[n].hash);case 'review':return review(n);
  case 'upload':{
   const slots=[...document.querySelectorAll('.slotPick')].map(s=>+s.value);
   if(slots.includes(0)||!$('checked').checked)return problem('Choose the IFS slots and confirm the checks.');
   if(!canSend(d)||d.signature!=$('map').dataset.sig)return problem('Printer or IFS state changed. Review again.');
   const start=$('mode').value=='start';
   if(start&&q('.remaining .warn'))return problem('Resolve the spool warnings before starting.');
   if(start&&!confirm('Start printing '+selection.name+' on '+label(i)+' • '+units[i].serial.slice(-4)+' now?'))return;
   b.disabled=true;send('upload',{i,hash:selection.hash,slots,start,level:$('level').checked,timelapse:$('tl').checked,confirmed:true,slotSignature:d.signature});close();switchTo('monitor');toast('Sending to '+label(i)+' • '+units[i].serial.slice(-4)+'…');return;
  }
  case 'nozzle':case 'bed':case 'speed':case 'fan':case 'cancel':case 'pause':case 'continue':{
   if(!d)return problem('Check the connection first.');
   const field=$('v'+op);if(field&&(!field.value||!field.checkValidity()))return problem('Choose a value within the displayed range.');
   const value=field?.value??'';
   let verb=op==='continue'?'resume':op;
   if(confirm(label(i)+' • '+units[i].serial.slice(-4)+' • '+d.job+'\n'+(field?'Set '+op+' to '+value+'?':verb.toUpperCase()+' this job?'))){
    send(op,{i,job:d.job,state:d.state,value});if(m.open)close();
   }return;
  }
  case 'enableCamera':close();return send(op,{i});
  default:if(op)send(op,{i:i>=0?i:0});
 }
}
document.addEventListener('click',e=>{let b=e.target.closest('button');if(b&&!b.disabled)click(b)});
const receive=m=>{
 let i=m.i;
 switch(m.type){
  case 'devices':
   m.units.forEach((u,n)=>{if(units[n]&&(units[n].serial!==u.serial||(units[n].paired&&!u.paired)))statusData[n]=null});
   units=m.units;style=JSON.parse(m.style||'{}');apply();units.forEach((_,i)=>card(i));break;
  case 'found':found=m.items;units.forEach((_,i)=>card(i));break;
  case 'scanEnd':$('scan').disabled=false;break;
  case 'history':historyRows=m.events;filterEvents();break;
  case 'note':toast(m.text);break;
  case 'queue':receiveQueue(m);break;
  case 'busy':busy[i]=m.value;card(i);if(!m.value&&q('[data-do=connect]'))q('[data-do=connect]').disabled=false;break;
  case 'error':problem(m.text);if(q('[data-do=connect]'))q('[data-do=connect]').disabled=false;$('scan').disabled=false;break;
  case 'paired':if($('modal').open&&active===i)$('modal').close();
  case 'detail':statusData[i]=m.data;seen[i]=Date.now();card(i);refreshDestination();break;
  case 'offline':statusData[i]=null;card(i);refreshDestination();q('.job',$('card'+i)).textContent=m.text;break;
  case 'stopped':watch[i]=false;card(i);break;
  case 'frame':if(watch[i]&&$('feed'+i)){lastFrame[i]=Date.now();cameraAge(i);$('loading'+i).hidden=true;$('feed'+i).src='data:image/jpeg;base64,'+m.image;if(preview==i&&$('full'))$('full').src=$('feed'+i).src}break;
  case 'videoError':lastFrame[i]=null;cameraAge(i);if($('loading'+i)){$('feed'+i).removeAttribute('src');$('loading'+i).hidden=false;$('loading'+i).textContent='Camera unavailable • retrying in 5s';if(preview==i&&$('full'))$('full').removeAttribute('src')}break;
  case 'slicing':$('process').textContent=m.active?'Slicing locally…':'';q('[data-do=slice]').disabled=m.active;break;
 }
};
window.desk={chuteKey,chuteReadings,firmwareList:()=>units.map((u,i)=>({name:label(i),firmware:statusData[i]?.firmware})),duration:mins,materialCost,rate:()=>price,send,esc,switchTo,toast,plates:()=>files,review};window.chrome.webview.addEventListener('message',e=>receive(e.data));
window.addEventListener('error',e=>problem(e.message));
setInterval(()=>units.forEach((u,i)=>{if(u.paired&&!busy[i])send('refresh',{i})}),3500);
setInterval(()=>{if(units.some((u,i)=>u.paired&&!statusData[i])&&!$('modal').open)send('redetect')},60000);
send('init');


(()=>{
 let id='',start=0,tick;
 const clock=()=>{const n=Math.floor((Date.now()-start)/1000);$('localClock').textContent=Math.floor(n/60)+'m '+String(n%60).padStart(2,'0')+'s'};
 $('cancelLocal').onclick=()=>{
  if(!id)return;
  $('localStage').textContent='Stopping local slice…';$('cancelLocal').disabled=true;send('cancelLocal',{id})
 };
 chrome.webview.addEventListener('message',({data:m})=>{
  if(m.type==='slicing'&&m.active){
   id=m.id;start=Date.now();$('localJob').hidden=false;$('cancelLocal').disabled=false;$('localStage').textContent='Preparing slice';
   $('jobBar').removeAttribute('value');clearInterval(tick);clock();tick=setInterval(clock,1000)
  }else if(m.type==='sliceStage'&&m.id===id&&!$('cancelLocal').disabled){
   $('localStage').textContent=(m.count>1?m.step+' / '+m.count+' · ':'')+m.text;
   if(m.count>1){$('jobBar').max=m.count;$('jobBar').value=m.step-1}
  }else if(m.type==='slicing'&&!m.active&&m.id===id){
   clearInterval(tick);id='';$('localJob').hidden=true;if(m.stopped)toast('Local slice stopped. No new plates were added.')
  }
 })
})();
