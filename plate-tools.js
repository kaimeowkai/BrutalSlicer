// Common plate tools. The generators are compiled from the community CAD sources.
import {planFeature} from './generated/plateParts.mjs';
const box={width:80,depth:60,height:22,wall:2,floor:2};
const grid={width:100,depth:70,height:8,diameter:4,columns:3,rows:2,pitchX:30,pitchY:25,offsetX:0,offsetY:0};
const rails={width:60,depth:40,clearance:.4,baseThickness:5,railWidth:4,railHeight:3,backStopThickness:4,backStopHeight:5,margin:5};
const specs={
 tray:['Hollow tray',box,'Set the outside size and wall thickness.'],
 enclosure:['Electronics enclosure',{...box,posts:1,postDiameter:8,bore:3.2,postHeight:10,side:1,openWidth:12,openHeight:6,offset:0,bottom:4},'Choose the wall for the cable opening and set the four posts.'],
 lid:['Fitted lid',{...box,clearance:.3,thickness:2.4,lipDepth:4,lipWall:1.5,overhang:.5},'Enter the box dimensions. Clearance is applied per side.'],
 organizer:['Divided organizer',{...box,columns:3,rows:2,divider:1.6,topGap:2},'Rows and columns set the number of compartments.'],
 drill:['Drill jig',{...grid,fence:1},'Guide holes are cut all the way through the base.'],
 panel:['Connector panel',{...grid,height:4,diameter:10},'Measure the mounting diameter on the actual connector.'],
 pogo:['Pogo-pin guide',{...grid,width:60,depth:30,diameter:2,columns:4,rows:1,pitchX:12,pitchY:0},'Set the pin spacing and measured hole size.'],
 pcb:['PCB holder',rails,'Width and depth refer to the circuit board.'],
 cradle:['Connector cradle',{...rails,width:12,depth:22,railHeight:7,backStopHeight:6,margin:6},'Size the open front cradle to the body of the connector.'],
 comb:['Wire comb',{count:6,pitch:6,slotWidth:2,slotDepth:6,depth:40,baseThickness:5,ridgeThickness:6,ridgeHeight:10,margin:8},'Space wires along a slotted ridge.'],
 plug:['Banana plug holder',{width:80,depth:40,height:6,diameter:8,count:3,pitch:20},'Use the measured body diameter with your desired clearance.'],
 clamp:['Indexed clamp',{width:100,depth:50,minOpening:12,maxOpening:72,step:10,pegDiameter:5,clearance:.3},'Includes a separate, removable jaw beside the base.'],
 guide:['Cable channel',{width:20,depth:40,height:14,wall:2,floor:2},'An open channel with a continuous floor.']
};
const groups=[['Trays',['tray']],['Boxes & lids',['enclosure','lid']],['Jigs & fixtures',['drill','pcb','comb','cradle','clamp','guide']],['Organizers',['organizer']],['Components',['panel','pogo','plug']]];
// The dimension forms and the full editors are complementary. Keep the
// Workshop jobs visible even when a related template can make a simpler part.
const catalog=[
 ['Trays',[
  ['+tray','Hollow tray','Width, length, height, walls and floor'],
  ['+organizer','Divided tray','Set rows, columns and divider height'],
  ['Dividers','Add dividers','Split a hollow tray into compartments'],
  ['Tray','Place partial dividers','Place short walls and measure inside gaps'],
  ['Labels','Add a label','Emboss or engrave text on a wall'],
  ['Clips','Retention clips','Fit snap tabs on opposite walls']]],
 ['Boxes & lids',[
  ['+enclosure','Electronics enclosure','Box with posts and a cable opening'],
  ['+lid','Fitted lid','Preview lip depth and clearance on the plate'],
  ['posts','Mounting posts','Add four corner posts with pilot holes'],
  ['opening','Cable opening','Cut an opening in a selected wall'],
  ['Lids','Matching lid','Create a separate lid in Workshop'],
  ['hinge','Hinged lid','Create barrels on a shell and its lid'],
  ['Fit','Check lid fit','Compare clearance between a shell and lid'],
  ['Labels','Labels','Add raised or recessed lettering']]],
 ['Jigs & fixtures',[
  ['drill','Drilling template','Guide holes, grids or exact positions'],
  ['pcb','PCB holder','Board rails, stops and mounting holes'],
  ['connector','Connector panel','Grid or measured socket positions'],
  ['pogo','Pogo-pin guide','Test pins at regular or measured spacing'],
  ['wire','Wire comb','Slots, ridge and wire spacing'],
  ['cradle','Connector cradle','Support a connector for soldering'],
  ['clamp','Adjustable clamp','Indexed base and movable jaw'],
  ['banana','Banana plugs','Put plug holes directly in a box'],
  ['+guide','Cable channel','Open channel with a solid floor']]],
 ['Organizers',[
  ['+organizer','Divided organizer','A one-piece tray with fixed dividers'],
  ['Organizer','Removable bins','One per cell, spanning bins or a mixed layout'],
  ['Dividers','Compartment grid','Add full walls to an existing shell'],
  ['Tray','Partial dividers','Place short walls and measure clearances']]],
 ['Components',[
  ['components','Component library','Browse parts, dimensions and cutouts'],
  ['sockets','Connector cutouts','DB9, XT60 or banana plug mounts'],
  ['+panel','Connector panel','Make a panel with a hole pattern'],
  ['+pogo','Pogo-pin guide','A guide for a test fixture'],
  ['+plug','Banana plug holder','A freestanding holder for plugs'],
  ['Parts','Hardware parts','Standoffs, mounting tabs and guides']]],
 ['Advanced tools',[
  ['Shell','Shell','Make an open box from two solids'],
  ['Lids','Box & fit','Lids, dividers, clips, fit and labels'],
  ['Pattern','Pattern','Linear, grid or circular copies'],
  ['Mirror','Mirror','Reflect a selected shape'],
  ['Holes','Hole wizard','Through, blind and counterbored holes'],
  ['Sketch','Sketch presets','Generate a profile from a preset'],
  ['Section','Section view','Inspect a cross section'],
  ['Reference','Reference image','Set image size and opacity'],
  ['STEP','STEP export','Export a faceted model'],
  ['Parts','Parts library','Standoffs, tabs, cable guides and trays'],
  ['preflight','Printability','Open the detailed Workshop checks'],
  ['commands','Find Workshop tools','Search commands and shortcuts']]]
];
export function workshopSource(part){
 if(part.source)return part.source;
 let stages;
 if(isKit(part)){
  const params=part.kit.params;
  if(!params||Object.values(params).some(n=>!Number.isFinite(n)||Math.abs(n)>5000))throw Error('Check the saved template dimensions.');
  stages=planFeature(part.kit.kind,params);
 }else if(part.type==='Box'&&!part.r){
  const id=crypto.randomUUID(),node={id,kind:'box',params:{w:part.w,d:part.d,h:part.h,radius:0},position:[0,0,part.h/2],rotation:[0,0,0],scale:[1,1,1],role:'solid',color:'#e98745'};
  return {version:1,id:crypto.randomUUID(),name:part.name,nodes:{[id]:node},rootOrder:[id]}
 }else return null;
 const nodes={};
 let root;
 for(const stage of stages){
  for(const n of stage){
   if(n.kind==='cylinder')n.params.segments=96;
   nodes[n.id]=n
  }
  const id=crypto.randomUUID();
  nodes[id]={type:'group',id,label:root?part.name:stages.length>1?'Hollow box':part.name,
   ...(root&&part.kit.kind==='organizer'?{feature:'divider-layer'}:{}),
   childIds:[...(root?[root]:[]),...stage.map(n=>n.id)],position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]};
  root=id
 }
 return {version:1,id:crypto.randomUUID(),name:part.name,nodes,rootOrder:[root]}
}
const labels={clearance:'Clearance',side:'Cable opening',bottom:'Above floor',posts:'Corner posts',bore:'Post bore Ø',thickness:'Lid thickness',fence:'Back fence',diameter:'Hole Ø',count:'Count',pitch:'Spacing',baseThickness:'Base thickness',margin:'End margin',postDiameter:'Post Ø',backStopThickness:'Stop thickness',backStopHeight:'Stop height'};
const options={side:['None','Front','Back','Left','Right'],posts:['Off','On'],fence:['Off','On']};
const sourceSize=['width','depth','height','floor','wall'];
export const isKit=s=>s?.kit?.version===1 && Object.hasOwn(specs,s.kit.kind) && s.type==='Mesh';
export const hasLid=s=>isKit(s)&&!s.cut&&['tray','enclosure','organizer'].includes(s.kit.kind);
const byId=id=>document.getElementById(id);
export function kitScale(s){
 return ['w','d','h'].map((k,i)=>s?.kit?.nominal?.[i]>0?s[k]/s.kit.nominal[i]:1)
}
export function mountPlateTools({preview,clear,apply,selection,begin,advanced,toast,check}){
 const menu=byId('plateTools'),panel=byId('kitPanel'),fields=byId('kitFields'),msg=byId('kitNote');
 let key,original,values,result,clock,source,maxLip,fitError;
 const flyout=byId('kitMenu'),grid=byId('kitGrid'),tabs=byId('kitTabs');
 const jigKinds={drill:'drill',pcb:'pcb',connector:'panel',pogo:'pogo',wire:'comb',cradle:'cradle',clamp:'clamp'};
 let category=-1;
 const drafts=new Map();
 function resetForm(){
  clearTimeout(clock);
  if(flyout.open&&key&&!original)drafts.set(key,{...values});
  if(!panel.hidden){panel.hidden=true;clear()}
  result=null;original=null;source=null;key=null;
  for(const b of menu.querySelectorAll('button'))b.classList.remove('kitActive')
 }
 function close(){
  if(flyout.open)flyout.close();
  drafts.clear();resetForm()
 }
 flyout.oncancel=e=>{e.preventDefault();close()};
 flyout.onclose=()=>{if(!flyout.open)close()};
 byId('kitCancel').onclick=byId('kitDismiss').onclick=close;
 flyout.addEventListener('click',e=>{
  if(e.target!==flyout)return;
  const r=flyout.getBoundingClientRect();
  if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)close()
 });
 function review(){
  clearTimeout(clock);
  if(panel.hidden||!flyout.open)return;
  result=null;byId('kitApply').disabled=true;clear();
  try{
   if(Object.values(values).some(v=>!Number.isFinite(v)||Math.abs(v)>5000))throw Error('Enter a value for each dimension.');
   if(fitError)throw Error(fitError);
   if(source&&values.lipDepth>maxLip)throw Error(maxLip<1?'Increase the space above the dividers or posts before fitting a lid.':'Reduce lip depth to '+maxLip+' mm or less to clear the interior.');
   const kit={version:1,kind:key,params:{...values}};
   const parts=planFeature(key,values);
   result=preview(parts,kit,specs[key][0],original);
   const {w,d,h}=result;
   msg.textContent=[w,d,h].map(n=>+n.toFixed(2)).join(' × ')+' mm'+(original?' · Existing position':' · Preview');
   msg.classList.remove('kitError');byId('kitApply').disabled=false
  }catch(e){msg.classList.add('kitError');msg.textContent=e.message}
 }
 function draw(){
  fields.replaceChildren();
  const [label,defaults,description]=specs[key];
  byId('kitDescription').textContent=description+(source?' Dimensions copied from '+source.name+'.':'');
  if(original&&kitScale(original).some(k=>Math.abs(k-1)>.0001))byId('kitDescription').textContent+=' Dimensions are before scaling. Your plate scale stays applied.';
  byId('kitTitle').textContent=original?'Edit '+label:label;
  byId('kitApply').textContent=original?'Apply changes':'Add to plate';
  const detail=category===2&&Object.keys(jigKinds).find(id=>jigKinds[id]===key);
  byId('kitExtra').textContent=detail?'Full jig options':'Workshop CAD';
  byId('kitExtra').hidden=!!original;
  byId('kitExtra').onclick=()=>{if(detail)launch(detail);else{close();advanced(null)}};
  for(const k of Object.keys(defaults)){
   const row=document.createElement('label'),input=document.createElement(options[k]?'select':'input');
   const text=(key==='tray'&&k==='depth'?'Length':labels[k])||k[0].toUpperCase()+k.slice(1).replace(/[A-Z]/g,m=>' '+m.toLowerCase());
   row.textContent=text;input.dataset.param=k;input.setAttribute('aria-label',text);
   if(options[k])options[k].forEach((v,i)=>input.add(new Option(v,String(i))));
   else{input.type='number';input.step=['columns','rows','count'].includes(k)?'1':'0.1'}
   input.value=Number.isFinite(values[k])?values[k]:'';
   if(source&&sourceSize.includes(k))input.disabled=true;
   input.oninput=()=>{
    values[k]=input.value===''?NaN:Number(input.value);
    if(options[k])visibility();
    result=null;byId('kitApply').disabled=true;clearTimeout(clock);clock=setTimeout(review,100)
   };
   row.append(input);fields.append(row)
  }
  visibility();review();byId('kitBody').scrollTop=0;
  const first=fields.querySelector('label:not([hidden]) input:not(:disabled)');
  first?.focus({preventScroll:true});first?.select()
 }
 function visibility(){
  for(const field of fields.querySelectorAll('[data-param]')){
   const k=field.dataset.param;
   field.parentNode.hidden=(!values.posts&&['postDiameter','bore','postHeight'].includes(k))||(!values.side&&['openWidth','openHeight','offset','bottom'].includes(k));
   if(field.parentNode.hidden&&!Number.isFinite(values[k]))field.value=values[k]=specs[key][1][k]
  }
 }
 function choose(kind,edit=null,base=null,index=groups.findIndex(g=>g[1].includes(kind))){
  if(!Object.hasOwn(specs,kind))return;
  if(!flyout.open&&!begin())return;
  resetForm();category=index;
  key=kind;original=edit;source=base;values={...specs[kind][1]};
  if(edit)for(const k of Object.keys(values)){
   const n=edit.kit.params?.[k];if(Number.isFinite(n))values[k]=n
  }
  fitError='';maxLip=Infinity;
  if(base){
   const p=base.kit.params,[sx,sy,sz]=kitScale(base);
   if(Math.abs(sx-sy)>.0001)fitError='The side walls have different thicknesses. Use equal X and Y scaling before fitting a lid.';
   for(const k of sourceSize)values[k]=+(p[k]*(['height','floor'].includes(k)?sz:sx)).toFixed(4);
   let gap=values.height-values.floor-.8;
   if(base.kit.kind==='organizer')gap=Math.min(gap,p.topGap*sz-.3);
   if(base.kit.kind==='enclosure'&&p.posts)gap=Math.min(gap,values.height-values.floor-p.postHeight*sz-.3);
   maxLip=Math.floor(gap*100+.00001)/100;
   values.lipDepth=Math.max(1,Math.min(values.lipDepth,maxLip))
  }
  if(!edit&&drafts.has(key))Object.assign(values,drafts.get(key));
  fillMenu(index);
  byId('kitApply').hidden=false;panel.hidden=false;
  if(!flyout.open)flyout.showModal();
  draw()
 }
 function launch(id){
  const part=selection();
  if(id.startsWith('+')){
   const kind=id.slice(1);
   return choose(kind,null,kind==='lid'&&hasLid(part)?part:null)
  }
  close();
  const usePart=part&&!part.cut&&(
   ['Tray','Organizer','Dividers','Lids','Clips','Labels','opening','posts','banana','sockets','components'].includes(id)?(hasLid(part)||part.source||part.type==='Box'&&['opening','Labels','posts'].includes(id)):
   ['drill','Pattern','Mirror','Holes','Section','STEP','preflight'].includes(id));
  advanced(id,usePart?part:null)
 }
 function fillMenu(index){
  const [label,actions]=catalog[index],part=selection();
  byId('kitHeading').textContent=original?'Edit '+specs[key][0]:label;
  tabs.hidden=grid.hidden=!!original;
  [...tabs.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  menu.querySelectorAll('[data-kits]').forEach((b,i)=>b.classList.toggle('kitActive',i===index));
  grid.classList.toggle('kitDetailed',index===5);
  grid.replaceChildren();
  for(const [id,title,hint] of actions){
   const b=document.createElement('button'),t=document.createElement('strong');
   const kind=id.startsWith('+')?id.slice(1):index===2?jigKinds[id]:null;
   t.textContent=id==='+lid'&&hasLid(part)?'Fit lid to '+part.name:title;
   b.title=hint;b.dataset.action=id;b.append(t);
   if(kind){
    b.dataset.kind=kind;b.setAttribute('aria-pressed',String(key===kind));
    b.onclick=()=>{if(key!==kind)choose(kind,null,kind==='lid'&&hasLid(part)?part:null,index)}
   }else{
    b.onclick=()=>launch(id);
    if(index===5){const subtitle=document.createElement('span');subtitle.textContent=hint;b.append(subtitle)}
   }
   grid.append(b)
  }
 }
 function showCategory(index){
  if(flyout.open&&category===index&&!original)return;
  if(index<groups.length){
   const part=selection(),fit=index===1&&hasLid(part);
   choose(fit?'lid':groups[index][1][0],null,fit?part:null,index);
   return
  }
  resetForm();category=index;fillMenu(index);
  byId('kitApply').hidden=true;
  byId('kitExtra').hidden=false;byId('kitExtra').textContent='Workshop CAD';
  byId('kitExtra').onclick=()=>{close();advanced(null)};
  msg.classList.remove('kitError');msg.textContent=selection()?'Selected · '+selection().name:'Select a tool';
  byId('kitBody').scrollTop=0;
  if(!flyout.open)flyout.showModal()
 }
 for(const [i,[label]] of catalog.entries()){
  for(const parent of [menu,byId('kitTabs')]){
   const b=document.createElement('button');b.textContent=label;b.onclick=()=>showCategory(i);
   if(parent===menu){
    b.dataset.kits=groups[i]?.[1].join(',')||'advanced';
    b.classList.add('withMenu');b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-controls','kitMenu')
   }
   parent.append(b)
  }
 }
 for(const [label,id] of [['Check model','plateCheckOpen'],['Recovery','openVersions']]){
  const b=byId(id)||document.createElement('button');b.id=id;b.textContent=label;menu.append(b);
  if(id==='plateCheckOpen')b.onclick=()=>{close();check()}
 }
 const byline=document.createElement('span');byline.id='plateByline';
 byline.innerHTML='AD5X Design by <b>OrryZA1</b> · Sculpo by <b>jwapps-app</b>';menu.append(byline);
 byId('kitApply').onclick=()=>{
  if(!result)return;
  try{const r=result,prev=original;apply(r,prev);close()}
  catch(e){if(panel.hidden)return toast(e.message);msg.classList.add('kitError');msg.textContent=e.message}
 };
 document.addEventListener('keydown',e=>{
  if(!flyout.open||panel.hidden)return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close()}
  if(e.key==='Enter'&&e.target.matches('#kitFields input')){e.preventDefault();review();byId('kitApply').click()}
 },true);
 return {choose,close,catalog,launch,edit:s=>choose(s.kit.kind,s),lid:s=>choose('lid',null,s)}
}
