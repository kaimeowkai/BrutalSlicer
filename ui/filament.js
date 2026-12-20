'use strict';

// IFS presence, selection, and the toolhead sensor describe different things.
function ifsSlots(d) {
 const feed=d?.feed??{};
 return [1,2,3,4].map(id=>{
  const matches=feed.connected===false?[]:(d?.slots??[]).filter(s=>+s.id===id);
  const s=matches.length===1?matches[0]:null;
  const known=s&&!feed.unknown?.includes(String(id));
  const present=!!(known&&s.loaded);
  const material=present?s.material?.trim()||'':'';
  const hex=present&&/^#?[\da-f]{6}$/i.test(s.color)?'#'+s.color.replace('#','').toUpperCase():'';
  const key=hex&&material&&!/^(unknown|none|n\/?a|[-?]+)$/i.test(material)?material.toUpperCase()+hex:'';
  const current=id===feed.current;
  const loading=feed.action===1&&id===feed.loading;
  const unloading=feed.action===2&&id===(feed.current||feed.loading);
  const state=!known?'Unknown':loading?'Loading':unloading?'Unloading':!present?'Empty':
   !current?'Available':feed.atHead===false?'Selected':feed.atHead!==true?'Active':d.state==='printing'?'In use':'Loaded';
  return {id,present,material,hex,key,state,current,changing:loading||unloading};
 });
}
function ifsMatches(slots,source,reserved=[]) {
 return source?.key&&!source.changing?slots.filter(s=>s.key===source.key&&s.id!==source.id&&!s.changing&&!reserved.includes(s.id)):[];
}
function ifsColor(hex) {
 if(!hex)return 'Unspecified';
 const [r,g,b]=hex.slice(1).match(/../g).map(v=>parseInt(v,16));
 const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
 if(max<42)return 'Black';
 if(delta<18)return min>235?'White':'Gray';
 const hue=((max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta)*60+360)%360;
 if(hue>=12&&hue<48&&max<170)return 'Brown';
 if((hue<14||hue>310)&&min>100)return 'Pink';
 return [[14,'Red'],[45,'Orange'],[70,'Yellow'],[160,'Green'],[195,'Cyan'],[254,'Blue'],[290,'Purple'],[345,'Pink'],[360,'Red']].find(([limit])=>hue<limit)[1];
}
function ifsCard(d,paired) {
 const feed=d?.feed;
 if(!d||feed?.connected===false||!d.slots?.length)
  return '<div class="feedPanel muted">IFS · '+(!d?(paired?'Waiting for live status':'Pair to see filament'):feed?.connected===false?'Disconnected':'Slot data unavailable')+'</div>';
 const slots=ifsSlots(d), source=slots.find(s=>s.current);
 const changing=[1,2].includes(feed?.action);
 const backups=changing?[]:ifsMatches(slots,source);
 const headline=changing?(feed.action===1?'Loading filament':'Unloading filament'):
  !source?'No active slot':!source.key?'Check slot '+source.id:
  backups.length+' eligible backup'+(backups.length===1?'':'s');
 const tiles=slots.map(s=>{
  const backup=backups.includes(s);
  const state=backup?'Backup':s.state;
  const color=s.present?ifsColor(s.hex):'';
  const role=s.current||s.changing?'source':backup?'backup':'';
  return '<div class="feedSlot '+role+'" data-slot="'+s.id+'">'+
   '<div><b>'+s.id+'</b>'+(s.hex?'<i style="background:'+s.hex+'"></i>':'')+
   '<strong title="'+esc(s.material)+'">'+esc(s.material||'—')+'</strong></div>'+
   '<span>'+esc(color||'—')+'</span><code>'+esc(s.hex||'—')+'</code>'+
   '<em>'+state+'</em></div>';
 }).join('');
 return '<div class="feedPanel"><div class="stat"><strong>IFS filament</strong><span>'+headline+'</span></div>'+
  '<div class="feedGrid">'+tiles+'</div><div class="feedNote">Backups match the IFS material and color settings. The printer controls switching.</div></div>';
}
function refillHint(d,ids){
 const slots=ifsSlots(d);
 return ids.map(Number).map(id=>{
  const source=slots.find(s=>s.id===id);
  const matches=ifsMatches(slots,source,ids.map(Number));
  return 'Slot '+id+' · '+(!source?.key||[1,2].includes(d.feed?.action)?'Backup status unavailable':
   matches.length?'Eligible backup'+(matches.length===1?'':'s')+' → '+matches.map(s=>s.id).join(', '):'No unused matching backup');
 }).join('   /   ');
}

let keepSet=new Set(), sentRecords=[], queueLoading=false;
function plateStar(hash,long=false){
 const keep=keepSet.has(hash);
 const tip=keep?'Unstar to remove after the next successful send':'Keep in queue after sending';
 return '<button type="button" class="plateStar'+(long?' starLabel':'')+'" data-do="star" data-hash="'+esc(hash)+'" aria-label="Keep in queue after sending" title="'+tip+'" aria-pressed="'+keep+'" '+(queueLoading?'disabled':'')+'>'+
  '<svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-linejoin="round" stroke-width="1.8" fill="none" aria-hidden="true"><path d="m12 2 3.1 6.4 7 1-5.05 5 1.2 7-6.25-3.3-6.25 3.3 1.2-7-5.05-5 7-1Z"/></svg>'+
  (long?'Keep in queue':'')+'</button>';
}
function receiveQueue(m){
 const prev=files;
 files=m.plates;keepSet=new Set(m.stars);sentRecords=m.sent||[];queueLoading=!!m.loading;
 if(files.some(f=>!prev.some(p=>p.hash===f.hash)&&sentRecords.some(x=>x.hash===f.hash))){
  $('queueSearch').value='';$('warnOnly').checked=$('starOnly').checked=false;
 }
 if(!files.length&&sentRecords.length)$('sentHistory').open=true;
 const focus=document.activeElement;
 const panel=focus?.matches('.plateStar')?focus.closest('#list,#short,#body'):null;
 const star=q('#body .plateStar');
 if(star)star.outerHTML=plateStar(star.dataset.hash,true);
 queue();
 if(panel)Array.from(panel.querySelectorAll('.plateStar')).find(b=>b.dataset.hash===focus.dataset.hash)?.focus({preventScroll:true});
}
function renderSent(){
 $('sentCount').textContent=sentRecords.length;
 $('sentRows').innerHTML=sentRecords.map(x=>{
  const queued=files.some(f=>f.hash===x.hash);
  return '<div class="sentRow"><div class="grow clip"><strong title="'+esc(x.name)+'">'+esc(x.name)+'</strong>'+
   '<div class="muted">'+esc(x.printer)+' · '+esc(x.time)+' · '+(x.start?'Start requested':'Uploaded only')+'</div></div>'+
   '<button type="button" data-do="restoreSent" data-hash="'+esc(x.hash)+'" '+(queued||queueLoading?'disabled':'')+'>'+(queued?'In queue':'Restore to queue')+'</button></div>';
 }).join('')||'<p>No transfers yet.</p>';
}
