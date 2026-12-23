// Host half of the Workshop CAD bridge. The frame can only add geometry
// to a plate while visible. All printer and file operations stay native.
export function mountWorkshop({ready,copy,receive,toast,workshopSource}){
 const get=id=>document.getElementById(id);
 const dlg=get('workshop'), main=get('workshopFrame'), status=get('workshopInfo');
 const origin='https://workshop.invalid';
 const send=(data,transfer=[])=>frame.contentWindow.postMessage(data,origin,transfer);
 let frame=main,editing=null,savedState=null,received=false;
 let pendingTool=null, destination="here";
 let loaded=false, busy=false, count=0, selected=0, timer;
 function info(message,warn=false){
  status.textContent=message;status.classList.toggle('warn',warn)
 }
 function update(){
  get('workshopCurrent').disabled=get('workshopAll').disabled=!loaded||busy||!count;
  get('workshopSelectionNew').disabled=get('workshopSelection').disabled=!loaded||busy||!selected||!!editing&&!received;
  get('workshopReplace').disabled=!loaded||busy||!received||!count;
  get('workshopImport').disabled=!loaded||busy||!ready(true);
 }
 function finish(message,warn=false){
  clearTimeout(timer);busy=false;update();info(message,warn)
 }
 function theme(){
  const css=getComputedStyle(document.body);
  const val=k=>css.getPropertyValue('--'+k).trim();
  const colors={};
  for(const [key,v] of Object.entries({app:'back',toolbar:'tile',panel:'tile','panel-raised':'tile',input:'back',border:'line',text:'ink',muted:'grey',accent:'a','accent-stroke':'a'}))colors['--pm-'+key]=val(v);
  send({type:'theme',colors,radius:val('radius')||'6px',font:css.fontFamily});
 }
 function request(action){
  if(!loaded||busy||!dlg.open)return;
  busy=true;update();info('Checking geometry…');
  timer=setTimeout(()=>finish('Transfer timed out. Check your model and retry.',true),60000);
  destination=action==='all'||action==='selectedNew'?'new':action==='selected'?'selection':'here';
  try{
   if(action==='copy'){
    const {buffer,name}=copy(editing);
    if(buffer.byteLength>35000000)throw Error('Plate exceeds the 35 MB transfer limit.');
    send({type:'copy',buffer,name},[buffer]);
   }else send({type:'send',selected:action==='selected'||action==='selectedNew'});
  }catch(e){finish(e.message,true)}
 }
 function open(tool,part=null){
  if(dlg.open)return;
  if(!ready(false))return toast('Wait for the current operation to finish.');
  pendingTool=tool;destination='here';editing=part;received=false;
  for(const id of ['workshopImport','workshopCurrent','workshopAll','workshopSelectionNew'])get(id).hidden=!!part;
  get('workshopReplace').hidden=!part;
  get('advancedTitle').textContent=part?'Edit · '+part.name:'Workshop CAD';
  if(part){
   savedState={loaded,count,selected};
   frame=main.cloneNode(false);frame.removeAttribute('src');frame.id='partFrame';
   loaded=false;count=selected=0;main.hidden=true;dlg.append(frame);
   update();info('Opening selected part…')
  }
  dlg.showModal();
  if(loaded){theme();update();info('Add parts to your active plate or choose New plate.');activateTool()}
  else{
   frame.src=origin+'/index.html'+(part?'?part=1':'');
   timer=setTimeout(()=>finish('Workshop could not start. Go back and reopen to retry.',true),20000)
  }
 };
 function activateTool(){if(pendingTool){send({type:'tool',tool:pendingTool});pendingTool=null}}
 get('workshopOpen').onclick=()=>open(null);
 get('workshopCurrent').onclick=()=>request('current');
 get('workshopBack').onclick=()=>dlg.close();
 get('workshopReplace').onclick=()=>request('replace');
 dlg.onclose=()=>{
  clearTimeout(timer);busy=false;
  if(editing){
   frame.remove();main.hidden=false;frame=main;editing=null;
   ({loaded,count,selected}=savedState);savedState=null
  }else if(loaded)send({type:'flush'})
 };
 get('workshopImport').onclick=()=>request('copy');
 get('workshopAll').onclick=()=>request('all');
 get('workshopSelectionNew').onclick=()=>request('selectedNew');
 get('workshopSelection').onclick=()=>request('selected');
 window.addEventListener('message',e=>{
  if(e.origin!==origin||e.source!==frame.contentWindow)return;
  const m=e.data;
  if(m?.type==='ready'){
   loaded=true;theme();
   if(editing){
    try{
     const source=workshopSource(editing);
     if(source)send({type:'edit',source});else request('copy')
    }catch(err){finish(err.message,true)}
   }else{finish('Add parts to your active plate or choose New plate.');activateTool()}
  }
  if(m?.type==='state'){count=m.count;selected=m.selected;update()}
  if(!dlg.open)return;
  if(m?.type==='failure')finish(String(m.message),true);
  if(m?.type==='copied'){
   received=true;
   finish(editing?'Apply one solid or add separate parts using Add selection here.':'Plate added as one mesh. Move it or use Undo to remove it.');
   activateTool()
  }
  if(m?.type==='plate'){
   try{
    if(!ready(false))throw Error('Wait for the slicer to finish.');
    if(editing&&destination!=='selection'){
     if(!received||m.parts.length!==1)throw Error('Group the result into one solid before applying.');
     if(!editing.source&&!confirm('Replace '+editing.name+' with this advanced model? Its original shape controls and any face paint will be removed. Undo restores the original.'))return finish('Edit still open.');
     receive(m,true,editing);
     finish('Changes applied');dlg.close();toast('Updated '+editing.name+' on your plate.');return
    }
    receive(m,destination!=='new');
    finish('Plate added');dlg.close();
    toast('Added '+m.parts.length+' part'+(m.parts.length===1?'':'s')+' at full scale. Check colors and settings before slicing.')
   }catch(err){finish(err.message,true)}
  }
 });
 return open;
}
