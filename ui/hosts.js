'use strict';
(()=>{
 let hosts=[],data={};
 const {send,esc}=window.desk;
 const poll=()=>{if(!document.hidden)hosts.forEach(h=>send('hostPoll',{id:h.id}))};
 function show(){
  $('otherHosts').innerHTML=hosts.map(h=>{
   const d=data[h.id]||{},pct=d.pct==null?'':Math.round(d.pct*10)/10+'%';
   return '<div class="observed"><div class="stat"><b>'+esc(h.name)+'</b><span class="mono">'+esc(h.driver)+'</span></div><div class="stat"><span>'+esc(d.state||'Checking…')+'</span><span>'+esc(pct)+'</span></div><div class="clip">'+esc(d.job)+'</div><div class="stat"><small>'+esc([d.nozzle!=null?'Nozzle '+Math.round(d.nozzle)+' °C':'',d.bed!=null?'Bed '+Math.round(d.bed)+' °C':''].filter(Boolean).join(' · ')||h.ip)+'</small><button class="sub" data-forget="'+esc(h.id)+'">Forget</button></div></div>'
  }).join('');
  $('otherHosts').querySelectorAll('[data-forget]').forEach(b=>b.onclick=()=>{if(confirm('Forget this read-only host on this PC?'))send('hostForget',{id:b.dataset.forget})});
 }
 $('hostAdd').onclick=()=>{
  dialog('Monitor another printer',`<p>Read-only status over your local network. Select a host you administer. Keep API keys private. HTTP sends information in plain text. Use only a trusted network.</p>
   <label>Connection<select id="hostType"><option>Flashforge</option><option>Moonraker</option><option>OctoPrint</option></select></label>
   <label>Display name<input id="hostName" maxlength="48" placeholder="Workshop"></label>
   <div class="row"><label>Private IPv4<input id="hostIp" placeholder="192.168.1.20"></label><label>Port<input id="hostPort" type="number" min="1" max="65535"></label></div>
   <label id="serialWrap">Printer serial<input id="hostSerial" autocomplete="off"></label>
   <label><span id="keyLabel"></span><input id="hostKey" type="password" autocomplete="off"></label>
   <label id="tlsWrap"><input type="checkbox" id="hostTls"> Use HTTPS with a valid certificate</label>
   <p id="hostTip"></p><button id="testHost" class="primary">Test & save</button>`);
  $('hostType').onchange=()=>{
   let f=$('hostType').value==='Flashforge';$('hostPort').disabled=f;$('serialWrap').hidden=!f;$('tlsWrap').hidden=f;
   $('hostPort').value=f?8898:$('hostType').value==='Moonraker'?7125:80;
   $('hostTip').textContent=f?'For compatible LAN-only printers including Adventurer 5M, 5M Pro and AD5X. Enter the printer’s local ID.':'Use the port and credentials from the print server. This app never sends a print through this connection.';
   $('hostKey').value='';$('hostTls').checked=false;$('keyLabel').textContent=f?'LAN Printer ID':'API key if required'
  };$('hostType').onchange();
  $('testHost').onclick=()=>{const t=$('testHost');t.disabled=true;$('issue').textContent='Checking the host…';send('hostNew',{driver:$('hostType').value,name:$('hostName').value,ip:$('hostIp').value,port:$('hostPort').value,key:$('hostKey').value,serial:$('hostSerial').value,tls:$('hostTls').checked})}
 };
 chrome.webview.addEventListener('message',e=>{
  const m=e.data;
  if(m.type==='hosts'){hosts=m.list;show();poll()}
  if(m.type==='hostAdded'&&$('testHost'))$('modal').close();
  if(m.type==='error'&&$('testHost'))$('testHost').disabled=false;
  if(m.type==='hostStatus'){data[m.id]=m;show()}
 });
 setInterval(poll,12000);
})();
