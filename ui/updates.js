'use strict';
(()=>{
 const get=id=>document.getElementById(id), send=window.desk.send;
 get('updatesOpen').onclick=()=>{send('appUpdateStatus');get('updates').showModal()};
 get('updatesClose').onclick=()=>get('updates').close();
 get('noUpdates').onchange=e=>send('appUpdatePreference',{enable:!e.target.checked});
 get('checkApp').onclick=()=>send('appUpdateCheck');
 window.chrome.webview.addEventListener('message',({data:m})=>{
  if(m.type==='openWorkshop'){
   let attempts=0;
   const timer=setInterval(()=>{
    if(++attempts>150||window.cadError){clearInterval(timer);return}
    if(window.studioTest){clearInterval(timer);window.desk.switchTo('design')}
   },120);return
  }
  if(m.type!=='appUpdate')return;
  get('noUpdates').checked=!m.enabled;
  get('updateState').textContent=m.message;
  get('checkApp').disabled=m.busy;
  get('updatesOpen').textContent=m.staged?'Update ready · installs on exit':'Brutal Slicer 0.8.1 · Updates';
 });
})();
