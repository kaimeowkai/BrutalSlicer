(() => {
 const listeners=new EventTarget(),pending=[];
 let channel,engine;
 function send(x){
  const msg=JSON.stringify(x);
  if(channel)channel.postMessage(msg);else pending.push(msg)
 }
 window.chrome=window.chrome||{};
 window.chrome.webview={postMessage:send,addEventListener:(...a)=>listeners.addEventListener(...a),removeEventListener:(...a)=>listeners.removeEventListener(...a)};
 window.addEventListener('message',e=>{
  if(e.data!=='brutal-port'||!e.ports.length||e.origin!==''&&e.origin!=='null'||channel)return;
  channel=e.ports[0];channel.onmessage=({data})=>{
   const msg=JSON.parse(data);
   if(msg.type==='endEngine'){engine?.terminate();engine=null;return}
   if(msg.type==='runEngine'){
    const reply=part=>send({action:'engine',id:msg.id,...part});
    engine=new Worker('engine.js');
    engine.onerror=err=>reply({error:err.message||'Android could not start the slicer.'});
    engine.onmessage=({data})=>{
     if(!data.bytes)return reply(data);
     for(let i=0;i<data.bytes.length;i+=196608){
      const b=data.bytes.subarray(i,i+196608);
      let raw='';for(let k=0;k<b.length;k+=8192)raw+=String.fromCharCode(...b.subarray(k,k+8192));
      reply({index:data.index,chunk:btoa(raw)})
     }
    };
    engine.postMessage(msg);return
   }
   listeners.dispatchEvent(new MessageEvent('message',{data:msg}));
  };
  pending.splice(0).forEach(x=>channel.postMessage(x))
 });
 window.mobileBack=()=>{
  const modal=[...document.querySelectorAll('dialog[open]')].at(-1);
  if(modal){modal.close();return}
  if(!document.getElementById('preview').hidden)desk.switchTo('plates');
  else if(document.getElementById('monitor').hidden)desk.switchTo('monitor');
  else send({action:'background'})
 }
})();
window.addEventListener('DOMContentLoaded',()=>{
 const steps=[
 ['Meet Brutal Slicer','Turn a model into a printable plate right on your phone. You can design, slice and preview offline.','For direct printing, start with an idle <b>Flashforge AD5X</b> and your home Wi-Fi.'],
 ['Go local on the printer','Connect your phone and AD5X to the same home network. Avoid a guest Wi-Fi that isolates devices.','On the printer, tap <b>Settings → Network → Network Mode → LAN Only</b>. Cloud access pauses while this is on. Leave the Printer ID on screen.'],
 ['Pair your AD5X','In <b>Printers</b>, tap <b>Find printers</b>, then <b>Pair printer</b>. Choose the matching printer from the list.','For manual entry, copy the IP from Wi-Fi or Ethernet and the serial from printer information. Enter the separate <b>Printer ID</b> from LAN Only, keeping capitals and leading zeros.'],
 ['Check the connection','Tap <b>Test &amp; save</b>. Look for a live status and temperatures. <b>Ready</b> means the printer is idle.','No reply? Recheck LAN Only, the current IP and Printer ID. Pair each printer separately. You can skip pairing and save files instead.'],
 ['Open your model','Tap <b>Open file</b> for an STL, OBJ, 3MF or STEP. Unsliced models open in Design. A sliced 3MF goes to your queue.','In <b>Profiles</b>, match the printer, nozzle and actual filament. The quick preset is AD5X with a 0.4 mm nozzle and PLA.'],
 ['Slice and inspect','Enable supports for overhangs. Easy-release hollow trees start on the build plate. Check gaps and support coverage for your material.','Tap <b>Slice plate</b>, then use the layer slider in Preview. Check the first layer, front purge line and tool changes before printing.'],
 ['Send when ready','Clear the bed. In <b>Queue</b>, choose the plate and printer, match the actual spools to the colors, and confirm the job.','Opening a model never starts a print. Tap <b>?</b> in the header to replay this guide.']
 ];
 const btn=document.createElement('button');btn.id='guideOpen';btn.textContent='?';btn.ariaLabel='Setup guide';
 document.querySelector('header>.row').prepend(btn);
 const d=document.createElement('dialog');d.id='guide';document.body.append(d);
 let page=0;
 function show(n){
  page=n;
  d.innerHTML='<div class="intro"><div class="stat"><span>SETUP &nbsp; '+(n+1)+' / '+steps.length+'</span><button id="gSkip">Skip</button></div><img src="printer.png" alt="Flashforge AD5X"></div><div class="copy"><div class="steps">'+steps.map((x,i)=>'<i class="'+(i<=n?'done':'')+'"></i>').join('')+'</div><h2>'+steps[n][0]+'</h2><p>'+steps[n][1]+'</p><p>'+steps[n][2]+'</p><div class="row">'+(n?'<button id="gBack">Back</button>':'')+'<button class="primary" id="gNext">'+(n===6?'Go to printers':n?'Next':'Get started')+'</button></div></div>';
  d.querySelector('#gSkip').onclick=()=>finish();
  if(n)d.querySelector('#gBack').onclick=()=>show(n-1);
  d.querySelector('#gNext').onclick=()=>n===6?finish(true):show(n+1);
  if(n===0){
   const legal=document.createElement('details');legal.id='guideCredits';
   legal.innerHTML='<summary>Version &amp; licenses</summary>Brutal Slicer Android 0.1.0 · Preview<br>OrcaWasm 2.4.2 patch 24 · AGPLv3<br>Workshop CAD · OrryZA1 / jwapps-app<br>Open CASCADE · occt-import-js · LGPL 2.1<br>Three.js · Manifold · fflate<br>Source · github.com/kaimeowkai/BrutalSlicer<pre></pre>';
   legal.ontoggle=async()=>{if(legal.open&&!legal.querySelector('pre').textContent)legal.querySelector('pre').textContent=(await Promise.all(['OrcaSlicer-LICENSE.txt','Workshop-NOTICE.md','Workshop-packages.txt','Three.js-LICENSE.txt','Manifold-LICENSE.txt','fflate-LICENSE.txt','license.occt-import-js.txt','license.occt.txt'].map(n=>fetch(n).then(r=>r.text())))).join('\n\n')};
   d.querySelector('.copy').append(legal)
  }
  if(!d.open)d.showModal();d.scrollTop=0
 }
 function finish(go){localStorage.setItem('android.guide.1','done');d.close();if(go)desk.switchTo('monitor')}
 btn.onclick=()=>show(0);
 if(!localStorage.getItem('android.guide.1'))show(0);
 const design=document.querySelector('nav [data-page="design"]');design.textContent='Design';
 const label=document.createElement('button');label.className='primary';label.textContent='Open file';label.id='mobileOpen';
 label.onclick=()=>document.getElementById('designFile').click();
 document.querySelector('#monitor .title .row [data-do=add]').replaceWith(label);
});
