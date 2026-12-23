'use strict';
(()=>{
 const get=id=>document.getElementById(id),{send,toast,esc}=window.desk;
 const select=(el,items,preferred)=>{el.replaceChildren(...items.map(([text,value])=>new Option(text,value)));if(items.some(x=>x[1]===preferred))el.value=preferred};
 const read=(k,def)=>{try{return JSON.parse(localStorage.getItem('profiles4.'+k))??def}catch{return def}};
 const write=(k,v)=>localStorage.setItem('profiles4.'+k,JSON.stringify(v));
 const seed=['#e98745','#4dbdc6','#fff1cd','#955ce4','#2c343e','#c44053','#6ab34b','#7c8df1','#f9c441'];
 const color=(i,head=1)=>({color:seed[i%seed.length],head,nozzle:'0.4'});
 const plans={AMS:[4,1,'Four material channels on one head. Check AMS compatibility in the printer editor.'],Dual:[4,2,'H2D, H2D Pro and X2D. Enable tool groups in Profiles for manual extruder assignment.'],Creator:[4,4,'Four PLA colors. Orca chooses the extruders for local slicing. Tool labels are used for multipart export.'],AD5X:[4,1,'One nozzle and four PLA channels. Slice colors in Profiles with an AD5X preset.'],H2C:[24,7,'Slice up to seven PLA colors. Optional manual routing uses tool 1 on the first extruder and groups 2–7 on the second. Check physical hotend placement in Bambu Studio. Export larger plans.'],H3C:[24,9,'Plan up to 9 print tools and 24 channels with AMS. Export the parts for Bambu Studio.'],Custom:[24,24,'Assign tool numbers for an aligned multipart export. Check your hardware configuration.']};
 let mode='AD5X',colors=seed.slice(0,4).map((_,i)=>color(i));
 const safe=fn=>()=>{try{return fn()}catch(e){toast(e.message)}};
 window.materialPlan={get:()=>structuredClone({mode,colors}),restore(p){
  mode=Object.hasOwn(plans,p?.mode)?p.mode:'AD5X';
  colors=Array.from({length:Math.max(4,Math.min(plans[mode][0],p?.colors?.length||0))},(_,i)=>{
   let c=p?.colors?.[i];return {stocks:restoreStocks(c),color:/^#[0-9a-f]{6}$/i.test(c?.color)?c.color:seed[i%seed.length],
    head:Number.isInteger(c?.head)&&c.head>0&&c.head<=plans[mode][1]?c.head:1,
    nozzle:['0.2','0.25','0.3','0.4','0.5','0.6','0.8','1'].includes(c?.nozzle)?c.nozzle:'0.4'}
  })
 }};
 const redraw=()=>{window.designBridge?.redraw();nozzleChoice();stockBadge()};
 function duplicatePlan(){
  const first=new Map(),map=new Map();
  for(const i of designBridge.designColors()){
   const c=colors[i];if(!c)continue;
   const stocks=Object.entries(restoreStocks(c)).sort(([a],[b])=>a.localeCompare(b)).map(([k,s])=>[k,s.id,s.note,Object.entries(s.edits).sort(([a],[b])=>a.localeCompare(b))]);
   const key=JSON.stringify([c.color.toLowerCase(),c.head,c.nozzle,stocks]);
   if(first.has(key))map.set(i,first.get(key));else first.set(key,i)
  }
  return map
 }
 function refreshRemap(){
  const used=designBridge.designColors(),map=duplicatePlan(),from=get('remapFrom'),to=get('remapTo');
  const name=i=>'Color '+(i+1)+' · '+colors[i]?.color;
  get('remapTools').hidden=!used.length||colors.length<2;
  get('remapExact').hidden=!map.size;
  get('remapExact').textContent='Merge identical channels · '+[...map].map(([a,b])=>(a+1)+' → '+(b+1)).join(', ');
  select(from,used.map(i=>[name(i),String(i)]),from.value);
  from.onchange=()=>select(to,colors.flatMap((c,i)=>i===+from.value?[]:[[name(i),String(i)]]),to.value);
  from.onchange()
 }
 function applyRemap(map){
  try{
   designBridge.reassign(map);palette();
   get('planText').textContent='Reassigned '+[...map].map(([a,b])=>('color '+(a+1)+' → '+(b+1))).join(', ')+'. Undo in Design to restore. Review spool mapping before printing.'
  }catch(e){get('planText').textContent=e.message}
 }
 get('remapExact').onclick=()=>applyRemap(duplicatePlan());
 get('remapApply').onclick=()=>applyRemap(new Map([[+get('remapFrom').value,+get('remapTo').value]]));

 function palette(){
  const [max,heads,hint]=plans[mode];
  get('planMode').value=mode;get('planText').textContent=hint;
  get('addColor').disabled=colors.length>=max;get('dropColor').disabled=colors.length<=4;
  const used=designBridge.used();refreshRemap();get('separatePlan').hidden=mode!=='AD5X';
  get('channels').replaceChildren(...colors.map((c,i)=>{
   const line=document.createElement('div');line.className='colorRow';
   line.innerHTML='<b>'+(i+1)+'</b><input type="color" aria-label="Channel '+(i+1)+' color" value="'+c.color+'"><select aria-label="Tool"></select><select aria-label="Nozzle"></select><span>'+used.filter(n=>n===i).length+' parts</span><button>Assign</button>';
   const [tool,nozzle]=line.querySelectorAll('select');
   select(tool,Array.from({length:heads},(_,j)=>['Tool '+(j+1),String(j+1)]),String(c.head));tool.disabled=heads===1;
   const ns=mode==='AD5X'||mode==='Creator'?['0.25','0.4','0.6','0.8']:mode==='Custom'?['0.2','0.25','0.3','0.4','0.5','0.6','0.8','1']:['0.2','0.4','0.6','0.8'];
   select(nozzle,ns.map(n=>[n+' mm',n]),c.nozzle);
   line.querySelector('input').onchange=e=>{c.color=e.target.value;redraw();refreshRemap()};
   tool.onchange=()=>{c.head=+tool.value;c.nozzle=colors.find(x=>x!==c&&x.head===c.head)?.nozzle||c.nozzle;redraw();palette()};
   nozzle.onchange=()=>{for(const x of colors)if(x.head===c.head)x.nozzle=nozzle.value;redraw();palette()};
   line.querySelector('button').onclick=()=>{try{designBridge.assign(i);get('palette').close()}catch(e){get('planText').textContent=e.message}};
   return line
  }))
 }
 get('pickChannel').onclick=get('openPalette').onclick=()=>{palette();get('palette').showModal()};
 get('closePalette').onclick=()=>get('palette').close();
 get('planMode').onchange=e=>{
  const chosen=e.target.value;
  if(designBridge.used().some(n=>n>=plans[chosen][0])){e.target.value=mode;get('planText').textContent='Reassign the higher-numbered channels before switching.';return}
  mode=chosen;colors.length=Math.min(colors.length,plans[mode][0]);colors.forEach((c,i)=>{c.head=1+i%plans[mode][1];c.nozzle='0.4'});redraw();palette()
 };
 get('addColor').onclick=()=>{if(colors.length<plans[mode][0])colors.push(color(colors.length,colors.length%plans[mode][1]+1));redraw();palette()};
 get('dropColor').onclick=()=>{if(designBridge.used().includes(colors.length-1)){get('planText').textContent='Reassign this channel before removing it.';return}if(colors.length>4)colors.pop();redraw();palette()};
 get('saveAssembly').onclick=safe(()=>{const r=designBridge.data();send('saveAssembly',{name:r.name,bodies:r.bodies})});
 get('partsPack').onclick=get('exportPlan').onclick=safe(()=>{const r=designBridge.data();get('palette').close();send('exportParts',{name:r.name,bodies:r.bodies})});
 let rows=[],checks={},schema={},models=new Map(),current=null,values={},ticket=0,pending=false,working=false,changes={},favorites=new Set(read('favorites',[])),recipes=read('recipes',[]);
 const defaults={default_acceleration:'4500',outer_wall_acceleration:'2550',inner_wall_acceleration:'2550',bridge_acceleration:'500',sparse_infill_acceleration:'500',internal_solid_infill_acceleration:'3500',initial_layer_acceleration:'250',initial_layer_travel_acceleration:'500',top_surface_acceleration:'500',travel_acceleration:'4500',accel_to_decel_enable:'0'};
 const ad5=()=>current?.model==='Flashforge AD5X';
 let hollow;
 const adDefaults=()=>({...defaults,sparse_infill_density:'15%',sparse_infill_pattern:'grid',...(current.nozzle==='0.4'?hollow:{})});
 get('applyTrees').onclick=()=>{
  if(!ad5()||current.nozzle!=='0.4'||pending||working)return;
  const manual=(changes.support_type??values.support_type)?.endsWith('(manual)');
  Object.assign(changes,hollow,{enable_support:'1',support_type:manual?'tree(manual)':'tree(auto)',support_object_first_layer_gap:get('treeGap').value});
  get('settingSearch').value='';get('settingCategory').value='Support';render();storeActivePlate();
  toast('Hollow trees enabled · '+changes.support_object_first_layer_gap+' mm base clearance')
 };
 const dual=()=>['Bambu Lab H2D','Bambu Lab H2D Pro','Bambu Lab X2D'].includes(current?.model);
 const h2c=()=>current?.model==='Bambu Lab H2C';
 const creator=()=>/^Flashforge Creator 5( Pro)?$/.test(current?.model);
 const bambu=()=>current?.model.startsWith('Bambu Lab ');
// Per-channel stock choices live on the design. Library bookmarks are local.
 const stockGroups=[
  ['Extrusion',[
   ['nozzle_temperature','Nozzle','°C'],['nozzle_temperature_initial_layer','First layer','°C'],
   ['filament_flow_ratio','Flow ratio','×'],['filament_max_volumetric_speed','Max flow','mm³/s'],
   ['enable_pressure_advance','Pressure advance',''],['pressure_advance','Advance value',''],
   ['filament_loading_speed','Load speed','mm/s'],['filament_unloading_speed','Unload speed','mm/s']]],
  ['Cooling',[
   ['fan_min_speed','Minimum fan','%'],['fan_max_speed','Maximum fan','%'],
   ['overhang_fan_speed','Overhang fan','%'],['additional_cooling_fan_speed','Auxiliary fan','%'],
   ['slow_down_layer_time','Slow below','s'],['slow_down_min_speed','Minimum speed','mm/s'],
   ['close_fan_the_first_x_layers','Fan off','layers'],['full_fan_speed_layer','Full fan by','layer']]],
  ['Spool',[
   ['filament_density','Density','g/cm³'],['filament_cost','Cost per kg','$']]]
 ];
 const stockNames=new Map(stockGroups.flatMap(([,group])=>group.map(([key,label])=>[key,label])));
 let stockList=[],stockDraft=[],stockIndex=0;
 const emptyStock=()=>({id:'',note:'',edits:{}});
 const hasStock=s=>s&&(s.id||s.note||Object.keys(s.edits).length);
 function validStock(s){
  return {id:/^[a-f0-9]{64}$/.test(s?.id||'')?s.id:'',note:typeof s?.note==='string'?s.note.slice(0,56):'',edits:Object.fromEntries(Object.entries(s?.edits||{}).filter(([k,v])=>stockNames.has(k)&&typeof v==='string'&&v.length<=18))}
 }
 function restoreStocks(c){
  return Object.fromEntries(Object.entries(c?.stocks||{}).filter(([id])=>/^[a-f0-9]{64}$/.test(id)).slice(0,32).map(([id,s])=>[id,validStock(s)]))
 }
 const stockFor=i=>colors[i]?.stocks?.[current?.machine]||emptyStock();
 const stockOption=s=>stockList.find(p=>p.id===(s.id||get('stock').value));
 const stockDefault=(s,k)=>changes[k]??stockOption(s)?.values?.[k]??'';
 function stockBadge(){
  if(!current)return;
  const n=colors.filter((_,i)=>hasStock(stockFor(i))).length;
  get('editChannelStock').hidden=!checks[current.machine]||!stockList.length;
  get('editChannelStock').textContent=n?'Filament by color · '+n+' custom':'Filament by color';
  get('editChannelStock').classList.toggle('personal',n>0);
  get('editChannelStock').disabled=working||pending
 }
 function stockWarning(selections,channels){
  const used=Array.from(new Set(channels));
  if(used.length<2)return '';
  const effective=used.map(i=>{
   const selection=selections[i]||emptyStock(),p=stockOption(selection);
   if(!p)return null;
   const t=Number(selection.edits.nozzle_temperature??stockDefault(selection,'nozzle_temperature'));
   const low=+p.values.nozzle_temperature_range_low,high=+p.values.nozzle_temperature_range_high;
   return t>0&&low>0&&high>=low?{number:i+1,t,low,high}:null
  }).filter(Boolean);
  const bad=[];
  for(const a of effective){
   const other=effective.find(b=>a.number!==b.number&&(a.t<b.low||a.t>b.high));
   if(other)bad.push('Color '+a.number+' uses '+a.t+' °C. Color '+other.number+' needs '+other.low+'–'+other.high+' °C.')
  }
  return bad.length?bad.join(' ')+' Choose compatible filament settings.':''
 }

 function stockProblem(s){
  if(!hasStock(s))return '';
  const def=stockOption(s);
  if(!def)return 'Choose a compatible PLA preset for this channel.';
  for(const [key,value] of Object.entries(s.edits)){
   const rule=schema[key];if(!rule)return 'Unknown setting.';
   const raw=Number(value),int=rule.typ.startsWith('Int');
   if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)||!Number.isFinite(raw)||raw<rule.min||raw>rule.max||int&&!Number.isInteger(raw))return 'Check '+stockNames.get(key)+'.';
   if(key.startsWith('nozzle_temperature')){
    const min=Number(def.values.nozzle_temperature_range_low||100),max=Number(def.values.nozzle_temperature_range_high||300);
    if(raw<min||raw>max)return 'Nozzle temperature must be '+min+'–'+max+' °C for this PLA.'
   }
  }
  const fan=k=>Number(s.edits[k]??stockDefault(s,k));
  if(fan('fan_min_speed')>fan('fan_max_speed')&&String(s.edits.fan_max_speed??stockDefault(s,'fan_max_speed'))!=='')return 'Minimum fan speed exceeds maximum.';
  return ''
 }
 function channelTabs(){
  const used=window.designBridge?.used()||[];
  const cards=stockDraft.map((s,i)=>{
   const b=document.createElement('button');b.className='stockCard';b.setAttribute('aria-pressed',i===stockIndex);
   const sw=document.createElement('i');sw.style.background=colors[i].color;
   const name=document.createElement('strong');name.textContent='Color '+(i+1)+(used.includes(i)?'':' · unused');
   const sub=document.createElement('small');sub.textContent=stockProblem(s)?'Check settings':s.note||(s.id?stockOption(s)?.name.split(' @')[0]:Object.keys(s.edits).length?'Custom':'Use plate default');
   b.append(sw,name,sub);b.onclick=()=>{stockIndex=i;drawStock()};
   return b
  });
  get('channelTabs').replaceChildren(...cards)
 }
 const stockShelf=()=>read('stock.'+current.machine,[]);
 function savedStock(){
  const options=stockShelf();
  select(get('stockBookmarks'),[['Select a profile',''],...options.map((s,i)=>[s.name,String(i)])]);
  get('stockLoad').disabled=get('stockDelete').disabled=!options.length
 }
 function describeStock(){
  const s=stockDraft[stockIndex],def=stockOption(s);
  get('stockSummary').textContent=def?[def.name,(def.values.filament_diameter||'1.75')+' mm',def.values.nozzle_temperature_range_low&&def.values.nozzle_temperature_range_high?def.values.nozzle_temperature_range_low+'–'+def.values.nozzle_temperature_range_high+' °C':'Check spool temperature'].join(' · '):'The shared filament is not PLA. Select a PLA preset above.';
  get('stockProblem').textContent=stockProblem(s)||stockWarning(stockDraft,window.designBridge?.used()||[]);
  channelTabs()
 }
 function drawStock(){
  const s=stockDraft[stockIndex];
  get('channelTitle').textContent='Color '+(stockIndex+1)+'  ·  '+colors[stockIndex].color.toUpperCase();
  const base=get('stock').selectedOptions[0]?.textContent;
  const opts=[['Default · '+(base||'Plate filament'),''],...stockList.map(p=>[p.name,p.id])];
  if(s.id&&!stockOption(s))opts.push(['Unavailable PLA preset',s.id]);
  select(get('channelFilament'),opts,s.id);get('channelNote').value=s.note;
  const controls=get('stockControls');controls.replaceChildren();
  for(const [title,group] of stockGroups){
   const h=document.createElement('div');h.className='eyebrow';h.textContent=title;
   const box=document.createElement('div');box.className='stockGrid';
   for(const [k,label,unit] of group){
    const rule=schema[k];if(!rule)continue;
    const row=document.createElement('label');row.textContent=label+(unit?' · '+unit:'');row.title=k;
    const bool=rule.typ.startsWith('Bool'),def=stockDefault(s,k);
    const inp=document.createElement(bool?'select':'input');
    inp.dataset.stockKey=k;
    if(bool)select(inp,[['Inherit'+(def==='0'?' · Off':def==='1'?' · On':''),''],['On','1'],['Off','0']],s.edits[k]||'');
    else{inp.type='text';inp.inputMode='decimal';inp.placeholder=def&&def!=='nil'?def:'Preset';inp.value=s.edits[k]??'';inp.maxLength=18}
    row.classList.toggle('customValue',s.edits[k]!=null);
    inp.oninput=()=>{const v=inp.value.trim();if(v)s.edits[k]=v;else delete s.edits[k];row.classList.toggle('customValue',!!v);describeStock()};
    row.append(inp);box.append(row)
   }
   controls.append(h,box)
  }
  describeStock()
 }
 get('editChannelStock').onclick=()=>{
  if(!current||!stockList.length||pending)return;
  stockDraft=colors.map((_,i)=>validStock(stockFor(i)));stockIndex=0;
  get('stockContext').textContent=current.model+' · '+current.nozzle+' mm';
  savedStock();drawStock();get('channelDialog').showModal();
  get('channelDialog').querySelector('.channelDetail').scrollTop=0
 };
 get('channelFilament').onchange=e=>{stockDraft[stockIndex].id=e.target.value;drawStock()};
 get('channelNote').oninput=e=>{stockDraft[stockIndex].note=e.target.value;channelTabs()};
 get('closeStock').onclick=()=>get('channelDialog').close();
 get('stockReset').onclick=()=>{stockDraft[stockIndex]=emptyStock();drawStock()};
 get('copyStock').onclick=()=>{
  if(stockProblem(stockDraft[stockIndex])||!confirm('Copy this PLA preset and its overrides to every color? Spool notes stay separate.'))return;
  stockDraft=stockDraft.map(s=>({...validStock(stockDraft[stockIndex]),note:s.note}));drawStock()
 };
 get('stockSave').onclick=safe(()=>{
  const s=stockDraft[stockIndex];if(stockProblem(s))return;
  const name=prompt('Name this nozzle and filament recipe',s.note||'')?.trim();if(!name)return;
  const list=stockShelf();list.push({name:name.slice(0,56),...validStock(s),id:s.id||get('stock').value});
  write('stock.'+current.machine,list);savedStock();get('stockBookmarks').value=String(list.length-1)
 });
 get('stockLoad').onclick=()=>{
  const s=stockShelf()[get('stockBookmarks').value];if(!s)return;
  stockDraft[stockIndex]=validStock(s);drawStock()
 };
 get('stockDelete').onclick=()=>{
  const idx=get('stockBookmarks').value;if(idx===''||!confirm('Remove this saved filament recipe?'))return;
  const list=stockShelf();list.splice(+idx,1);write('stock.'+current.machine,list);savedStock()
 };
 get('commitStock').onclick=()=>{
  const invalid=stockDraft.findIndex(s=>stockProblem(s));
  if(invalid>=0){stockIndex=invalid;drawStock();return}
  window.designBridge?.rememberPalette();
  colors.forEach((c,i)=>{
   c.stocks??={};if(hasStock(stockDraft[i]))c.stocks[current.machine]=validStock(stockDraft[i]);else delete c.stocks[current.machine]
  });
  stockBadge();redraw();get('channelDialog').close();toast('Filament settings applied to the design.')
 };
 window.addEventListener('studioPage',e=>{if(e.detail==='library')stockBadge()});


 const profile=()=>({machine:current.machine,process:get('processType').value,filament:get('stock').value,bed:get('bedKind').value});
 function list(){
  let term=get('modelSearch').value.toLowerCase().trim().split(/\s+/),vendor=get('vendor').value;
  const filtered=[...models.values()].filter(a=>{
   const m=a[0];
   return (!vendor||m.vendor===vendor)&&(!get('starred').checked||favorites.has(m.model))&&(!get('passedOnly').checked||a.some(r=>checks[r.machine]))&&term.every(t=>(m.vendor+' '+m.model+' '+m.model.replace('Adventurer ','AD').replace('Creator ','C').replaceAll(' ','')+' '+m.model.replaceAll(' ','')).toLowerCase().includes(t))
  }).sort((a,b)=>Number(favorites.has(b[0].model))-Number(favorites.has(a[0].model))||a[0].model.localeCompare(b[0].model,undefined,{numeric:true}));
  get('inventory').textContent=filtered.length+' of '+models.size+' models · '+rows.length+' presets';
  get('modelRows').replaceChildren(...filtered.map(a=>{
   const m=a[0],b=document.createElement('button');b.className='pRow';
   b.classList.toggle('chosen',m.model===current?.model);b.dataset.name=m.model;
   b.innerHTML='<strong>'+esc((favorites.has(m.model)?'★  ':'')+m.model)+'</strong><span>'+esc(m.vendor)+' · '+(m.editor?'Bambu Studio':a.some(r=>checks[r.machine])?'Test slice passed':'Advanced editor')+'</span>';
   b.onclick=()=>choose(m.model);return b
  }));
  if(!filtered.length)get('modelRows').textContent='No matches. Clear search or filters.'
 }
 function choose(name,variant){
  const a=models.get(name);if(!a)return;
  if(window.boundPrinter && window.boundPrinter.machine!==variant)window.designBridge?.use(null);
  stockList=[];current=a.find(r=>r.machine===variant)||a.find(r=>checks[r.machine])||a[0];
  get('printerName').textContent=name;
  const capabilities=[current.editor?'Editor handoff':current.externalBase?'Local Flash Studio preset required':checks[current.machine]?'Test slice passed':'Editor profile',ad5()?'Wi-Fi send · AD5X':'Export only · no direct send'];
  if(ad5()||creator())capabilities.push('Up to 4 PLA colors');
  get('profileCapabilities').replaceChildren(...capabilities.map(label=>{const node=document.createElement('span');node.textContent=label;return node}));
  get('loadedRecipe').hidden=true;
  get('favorite').textContent=favorites.has(name)?'★ Saved':'☆ Favorite';
  select(get('variant'),a.map(r=>[r.name.replace(name,'').trim()+(checks[r.machine]?'':' · editor'),r.machine]),current.machine);
  get('editorFlash').hidden=current.vendor!=='Flashforge';get('editorLegacy').hidden=current.vendor!=='Flashforge';get('editorBambu').hidden=current.vendor!=='Bambu Lab';
  get('machineNote').textContent=current.editor?'Bambu Studio profile · multipart export only':current.size.join(' × ')+' mm  ·  '+(current.rect?'Rectangular':'Shaped')+' bed'+(current.excluded?' · Check excluded areas':'')+'  ·  '+current.process.length+' processes  ·  '+current.filament.length+' filaments';
  nozzleChoice();get('towerMode').value='standard';get('ecoWarn').hidden=true;get('eco').hidden=!ad5();get('manualTools').checked=false;get('routeBox').hidden=!(dual()||h2c());
  get('connection').textContent=current.externalBase?'Uses the matching installed Flash Studio PLA Basic settings. Four-color slicing uses automatic routing.':current.editor?'Select the physical printer and tools in Bambu Studio after exporting the aligned parts.':!checks[current.machine]?'The default test slice did not pass or has no matched presets. Use Advanced with a verified profile.':(ad5()?'Local IFS review for up to four PLA colors. Your acceleration defaults are applied.':bambu()||creator()?'Up to '+(h2c()?7:4)+' PLA colors with matching nozzles. Confirm the resulting groups and hardware in the printer editor.':'Local slice and export. Use the manufacturer editor for transfer or multi-tool setup.')+' The test covers the first preset pair only. The model is centered without scaling.';
  select(get('processType'),current.process);select(get('stock'),current.filament);
  select(get('bedKind'),[...new Set([current.bed,'Textured PEI Plate','High Temp Plate','Cool Plate','Engineering Plate'])].map(k=>[k,k]),current.bed);
  for(const b of get('modelRows').children)b.classList.toggle('chosen',b.dataset.name===name);
  get('applyProfile').disabled=!checks[current.machine];get('recipe').hidden=!!current.editor;for(let k of ['processType','stock','bedKind'])get(k).disabled=!!current.editor;
  write('selected',current.machine);refresh()
 }
 function refresh(override){
  changes=override||(ad5()?adDefaults():{});values={};pending=!current.editor;ticket++;
  get('limits').textContent='';get('runProfile').disabled=true;get('shareCopies').disabled=get('compareFaces').disabled=get('compareTower').disabled=true;stockBadge();
  if(!current.editor)send('values',{...profile(),ticket:String(ticket)});
  render();savedList()
 }
 function nozzleChoice(){
  const b=get('matchNozzles');
  b.hidden=!current||!checks[current.machine]||!colors.some(c=>c.nozzle!==current.nozzle)||!(ad5()||bambu()||creator())||mode==='Custom'||mode==='H3C'||((current.nozzle==='0.2'||current.nozzle==='0.25')&&((mode==='AD5X'||mode==='Creator')!==(current.nozzle==='0.25')));
  b.textContent='Set all plan nozzles to '+current?.nozzle+' mm'
 }
 get('matchNozzles').onclick=()=>{
  if(!confirm('Set all '+colors.length+' color channels to '+current.nozzle+' mm? This will replace any mixed nozzle plan.'))return;
  colors.forEach(c=>c.nozzle=current.nozzle);redraw();nozzleChoice()
 };
 function ready(){nozzleChoice();stockBadge();get('shareCopies').disabled=get('compareFaces').disabled=get('compareTower').disabled=get('runProfile').disabled=!checks[current?.machine]||pending||working}
 function render(){
  get('treePreset').hidden=!ad5()||current.nozzle!=='0.4';
  get('applyTrees').disabled=pending||working;
  const gap=changes.support_object_first_layer_gap??values.support_object_first_layer_gap;
  get('treeGap').value=['0.2','0.6','0.8','1'].includes(String(+gap))?String(+gap):hollow.support_object_first_layer_gap;
  get('edits').textContent=Object.keys(changes).length+' overrides';
  const search=get('settingSearch').value.toLowerCase().trim().split(/\s+/),cat=get('settingCategory').value;
  let keys=Object.keys(schema).filter(k=>search[0]?search.every(t=>(k+' '+schema[k].label+' '+schema[k].group).toLowerCase().includes(t)):cat==='Changed'?Object.hasOwn(changes,k):schema[k].group===cat);
  keys.sort((a,b)=>Number(b==='layer_height')-Number(a==='layer_height')||Number(b==='initial_layer_print_height')-Number(a==='initial_layer_print_height'));
  const box=get('controlRows');box.replaceChildren();
  for(const k of keys){
   const d=schema[k],row=document.createElement('label');
   row.title=k;const v=values[k],modified=Object.hasOwn(changes,k);
   const n=document.createElement('span');n.textContent=d.label+(d.unit?' · '+d.unit.replaceAll('\\u2103','°C'):'');
   const text=document.createElement('small');text.textContent=k.replaceAll('_',' ');n.append(text);
   const choices=d.typ.startsWith('Bool')?['0','1']:['support_top_z_distance','support_interface_bottom_layers'].includes(k)?[]:d.choices;
   const input=document.createElement(choices.length?'select':'input');
   input.dataset.key=k;input.setAttribute('aria-label',d.label);
   if(choices.length)select(input,[['Preset'+(v!=null?' · '+v:''),''],...choices.map(t=>[d.typ.startsWith('Bool')?(t==='1'?'On':'Off'):t,t])],changes[k]||'');
   else{input.type='text';input.placeholder=v&&v!=='nil'?v:'Preset';input.value=changes[k]??'';input.maxLength=18}
   row.classList.toggle('changed',modified);
   input.oninput=()=>{if(input.value.trim())changes[k]=input.value.trim();else delete changes[k];row.classList.toggle('changed',!!changes[k]);get('edits').textContent=Object.keys(changes).length+' overrides'};
   row.append(n,input);box.append(row)
  }
  if(!keys.length)box.textContent='No matching settings.'
 }
 let refTicket=0,other=null,contrast=null,marked=new Map(),imported=null,lastAction=null;
 const diffBox=get('recipeDiff');
 function recipeNotice(s){get('diffHint').textContent=s}
 function diffRequest(){
  const selection=get('diffSource').value;
  const base={...profile(),process:get('diffProcess').value,filament:get('diffStock').value,changes:{}};
  other=selection==='file'?imported:selection==='stock'?base:recipes[+selection];
  if(!other)return;
  for(const [id,field] of [['diffProcess','process'],['diffStock','filament']]){
   get(id).value=other[field];get(id).disabled=selection!=='stock'
  }
  contrast=null;marked.clear();lastAction=null;get('diffRows').replaceChildren();get('diffApply').disabled=true;
  get('diffInfo').textContent='Loading comparison…';recipeNotice('Preset values show the first applicable tool. Per-color overrides are separate.');
  send('comparePreset',{...other,ticket:'ref'+(++refTicket)})
 }
 function diffSources(key='stock'){
  select(get('diffSource'),[['Installed presets','stock'],...(imported?[['Imported settings','file']]:[]),...recipes.map((r,i)=>[r.name,String(i),r]).filter(v=>v[2].machine===current.machine)],key)
 }
 function diffUpdate(){
  get('diffApply').textContent=marked.size?'Copy '+marked.size+' settings':'Copy selected';
  get('diffApply').disabled=!marked.size;
  const list=[...get('diffRows').querySelectorAll('input:enabled')];
  get('diffSelect').disabled=!list.length;
  get('diffSelect').textContent=list.length&&list.every(i=>i.checked)?'Clear visible':'Select visible'
 }
 function diffRender(){
  if(!contrast)return;
  const text=get('diffQuery').value.trim().toLowerCase().split(/\s+/),only=get('diffChanged').checked;
  const list=get('diffRows');list.replaceChildren();let count=0;
  const str=v=>String(v??'').trim();
  const label=(d,v)=>v===''||v==='nil'?'—':d.typ.startsWith('Bool')?(v==='1'?'On':'Off'):v;
  for(const key of Object.keys(schema).sort((a,b)=>schema[a].group.localeCompare(schema[b].group)||schema[a].label.localeCompare(schema[b].label))){
   const d=schema[key],left=str(changes[key]??values[key]),right=str(other.changes[key]??contrast[key]),diff=left!==right;
   if(diff)count++;
   if(only&&!diff||!text.every(t=>(key+' '+d.label+' '+d.group).toLowerCase().includes(t)))continue;
   const can=diff&&(right===str(values[key])||right&&right!=='nil');
   const row=document.createElement('label');
   row.innerHTML='<span>'+esc(d.label)+(d.unit?' · '+esc(d.unit):'')+'<small>'+esc(d.group)+' / '+esc(key)+'</small></span><span>'+esc(label(d,left))+'</span><span class="'+(diff?'delta':'')+'">'+esc(label(d,right))+'</span><input type="checkbox" aria-label="Copy '+esc(key)+'">';
   const check=row.lastElementChild;check.disabled=!can;check.checked=marked.has(key);
   check.onchange=()=>{if(check.checked)marked.set(key,right);else marked.delete(key);diffUpdate()};
   list.append(row)
  }
  get('diffInfo').textContent=count+' differences · '+list.children.length+' shown · Current process and filament stay selected.';
  if(!list.children.length)list.textContent=only?'No matching differences. Clear the filter or choose a different preset.':'No matching settings.';
  diffUpdate()
 }
 get('compareRecipes').onclick=()=>{
  if(!current||pending||working)return toast('Wait for profiles to finish loading.');
  imported=null;get('diffMachine').textContent=current.name;get('diffChanged').checked=true;get('diffQuery').value='';
  diffSources();select(get('diffProcess'),current.process,current.process.find(v=>v[1]!==profile().process)?.[1]||profile().process);
  select(get('diffStock'),current.filament,profile().filament);diffBox.showModal();diffRequest()
 };
 for(const id of ['diffSource','diffProcess','diffStock'])get(id).onchange=diffRequest;
 get('diffQuery').oninput=get('diffChanged').onchange=diffRender;
 get('diffSelect').onclick=()=>{
  const list=[...get('diffRows').querySelectorAll('input:enabled')],toggle=!list.every(i=>i.checked);
  for(const input of list){input.checked=toggle;input.onchange()}
 };
 get('diffClose').onclick=()=>diffBox.close();
 get('diffRead').onclick=()=>get('diffFile').click();
 get('diffFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
   if(f.size>200000||!f.name.toLowerCase().endsWith('.brutalpreset'))throw Error('Choose a .brutalpreset file under 200 KB.');
   const r=JSON.parse(await f.text());
   if(r.format!=='BrutalPreset1'||r.machine!==current.machine)throw Error('Choose settings for this exact printer and nozzle.');
   if(!r.changes||Array.isArray(r.changes)||Object.entries(r.changes).some(([k,v])=>!Object.hasOwn(schema,k)||typeof v!=='string'||v.length>128))throw Error('Unsupported overrides.');
   imported={machine:r.machine,process:r.process,filament:r.filament,changes:r.changes,bed:r.bed};
   diffSources('file');diffRequest()
  }catch(e){recipeNotice(e.message)}
 };
 get('diffWrite').onclick=()=>send('writePreset',{...profile(),changes,name:current.name});
 get('diffApply').onclick=()=>{
  if(!marked.size)return;
  const merged={...changes};
  for(const [k,v] of marked)if(v===String(values[k]??''))delete merged[k];else merged[k]=v;
  lastAction=merged;get('diffApply').disabled=true;recipeNotice('Checking values for this nozzle…');
  send('validatePreset',{...profile(),changes:merged,ticket:'ref'+(++refTicket)})
 };
 function receiveDiff(m){
  if(!diffBox.open)return;
  if(m.type==='presetWritten')return recipeNotice('Current shared settings exported.');
  if(m.type==='presetProblem'&&m.ticket==='export')return recipeNotice(m.text);
  if(m.ticket!=='ref'+refTicket)return;
  if(m.type==='presetProblem'){
   if(!lastAction)get('diffInfo').textContent='Comparison unavailable.';
   lastAction=null;diffUpdate();recipeNotice(m.text)
  }else if(m.type==='presetValues'){contrast=m.values;diffRender()}
  else if(m.type==='presetValid'&&lastAction){
   changes=lastAction;lastAction=null;const n=marked.size;marked.clear();render();diffBox.close();window.designBridge?.persist();toast(n+' settings copied. Save as a preset to reuse them.')
  }
 }


 function savedList(){
  select(get('savedRecipes'),[['Saved settings for this nozzle',''],...recipes.map((r,i)=>[r.name,String(i),r]).filter(r=>r[2].machine===current.machine)])
 }
 const vault=get('profileVault'),profileFields=['Name','Brand','Type','Product','Tip','Note'];
 let draftProfile,sourceProfile;
 const machineFor=r=>rows.find(p=>p.machine===r.machine);
 const descriptor=r=>[r.brand,r.type,r.product,r.tip].filter(Boolean).join(' · ');
 function drawProfiles(){
  const terms=get('vaultSearch').value.toLowerCase().trim().split(/\s+/);
  const box=get('vaultRows');box.replaceChildren();
  const fresh=document.createElement('button');fresh.textContent='+ Save current settings';fresh.onclick=()=>showProfile(null);box.append(fresh);
  for(const r of [...recipes].reverse()){
   const machine=machineFor(r),description=[machine?.name||'Unavailable preset',descriptor(r)].filter(Boolean).join(' · ');
   if(!terms.every(term=>(r.name+' '+description+' '+(r.note||'')).toLowerCase().includes(term)))continue;
   const b=document.createElement('button');b.classList.toggle('chosen',sourceProfile===r);
   const t=document.createElement('strong'),caption=document.createElement('small');t.textContent=r.name;caption.textContent=description;
   b.append(t,caption);b.onclick=()=>showProfile(r);box.append(b)
  }
 }
 function showProfile(r){
  sourceProfile=r;draftProfile=r||{...profile(),changes:{...changes},towerMode:get('towerMode').value,manualTools:get('manualTools').checked};
  const m=machineFor(draftProfile);
  get('vaultMachine').textContent=m?.name||'Profile unavailable';
  get('vaultBase').textContent=[m?.process.find(o=>o[1]===draftProfile.process)?.[0],m?.filament.find(o=>o[1]===draftProfile.filament)?.[0],draftProfile.bed].filter(Boolean).join(' · ');
  for(const k of profileFields)get('vp'+k).value=draftProfile[k.toLowerCase()]||(k==='Tip'?'Unspecified':'');
  get('vpLoad').hidden=get('vpDelete').hidden=!r;
  get('vpSave').textContent=r?'Save details':'Save profile';
  get('vaultError').textContent='';
  const fields=Object.entries(draftProfile.changes);
  const box=get('vaultValues');box.replaceChildren();
  for(const [key,value] of fields){
   const node=document.createElement('div'),v=document.createElement('strong');v.textContent=value+' '+(schema[key]?.unit||'');
   node.textContent=schema[key]?.label||key;node.append(v);box.append(node)
  }
  if(!fields.length)box.textContent='Using the base presets without overrides.';
  drawProfiles()
 }
 function openVault(currentSettings){
  get('vaultSearch').value='';
  showProfile(currentSettings?null:recipes[get('savedRecipes').value]||recipes.find(r=>r.machine===current.machine)||recipes[0]||null);
  vault.showModal();if(currentSettings)get('vpName').focus()
 }
 get('vaultSearch').oninput=drawProfiles;
 get('myProfiles').onclick=()=>openVault(false);
 get('storeRecipe').onclick=()=>openVault(true);
 get('vaultClose').onclick=()=>vault.close();
 get('vaultForm').onsubmit=e=>{
  e.preventDefault();
  try{
   const r={...draftProfile};
   for(const k of profileFields)r[k.toLowerCase()]=get('vp'+k).value.trim();
   if(!r.name)throw Error('Enter a name.');
   const i=sourceProfile?recipes.indexOf(sourceProfile):recipes.length;
   const next=[...recipes];next[i]=r;write('recipes',next);recipes=next;
   savedList();if(r.machine===current.machine)get('savedRecipes').value=String(i);
   vault.close();toast('Saved '+r.name+' on this PC.')
  }catch(err){get('vaultError').textContent=err.message}
 };
 get('vpDelete').onclick=()=>{
  if(!sourceProfile||!confirm('Delete '+sourceProfile.name+'?'))return;
  const next=recipes.filter(r=>r!==sourceProfile);write('recipes',next);recipes=next;savedList();showProfile(null)
 };
 function loadRecipe(r){
  if(!r)return;
  const entry={towerMode:'standard',manualTools:false,...r};
  const m=window.plateProfiles.validate(entry);
  if(m.machine!==current.machine&&!confirm('Switch Profiles to '+m.name+'? Check the installed nozzle before printing.'))return;
  if(current.machine!==m.machine)choose(m.model,m.machine);
  get('processType').value=r.process;get('stock').value=r.filament;get('bedKind').value=r.bed;
  get('towerMode').value=entry.towerMode;get('towerMode').onchange();get('manualTools').checked=!!entry.manualTools;
  refresh({...r.changes});get('savedRecipes').value=String(recipes.indexOf(r));
  const active=get('loadedRecipe');active.hidden=false;
  active.textContent=['Loaded from '+r.name,m.nozzle+' mm',descriptor(r),r.note].filter(Boolean).join(' · ');
  window.designBridge?.persist();if(vault.open)vault.close();
  toast('Profile loaded. Check per-color overrides and apply to Design when ready.')
 }
 get('vpLoad').onclick=()=>{try{loadRecipe(sourceProfile)}catch(err){get('vaultError').textContent=err.message}};
 get('restoreRecipe').onclick=safe(()=>loadRecipe(recipes[get('savedRecipes').value]));
 get('removeRecipe').onclick=()=>{const i=get('savedRecipes').value;if(i!==''&&confirm('Remove this saved preset?')){recipes.splice(+i,1);write('recipes',recipes);savedList()}};
 get('resetChanges').onclick=()=>{changes=ad5()?adDefaults():{};render()};
 get('variant').onchange=e=>choose(current.model,e.target.value);
 get('processType').onchange=get('stock').onchange=()=>refresh({...changes});
 get('settingCategory').onchange=()=>{get('settingSearch').value='';render()};get('settingSearch').oninput=render;
 get('modelSearch').oninput=get('vendor').onchange=get('starred').onchange=get('passedOnly').onchange=list;
 get('favorite').onclick=()=>{const k=current.model;if(favorites.has(k))favorites.delete(k);else favorites.add(k);write('favorites',[...favorites]);get('favorite').textContent=favorites.has(k)?'★ Saved':'☆ Favorite';list()};
 for(const name of ['Orca','Flash','Bambu','Legacy'])get('editor'+name).onclick=safe(()=>{
  let data={};try{data=designBridge.data(false)}catch{}
  if(data.stl&&designBridge.used().some(n=>n>0)&&!confirm('A single STL merges colors. Cancel to use Export aligned parts instead.'))return;
  send('openEditor',{target:name.toLowerCase(),...data})
 });
 get('applyProfile').onclick=safe(()=>{
   if(!checks[current.machine])return;
   designBridge.use(current);window.desk.switchTo('design');designBridge.persist()
  });
 get('basicAD').onclick=()=>{designBridge.use(null);designBridge.persist()};
 let profileTimer;
 function storeActivePlate(){
  clearTimeout(profileTimer);
  if(window.boundPrinter)profileTimer=setTimeout(()=>window.designBridge?.persist(),300)
 }
 for(const id of ['controlRows','processType','stock','bedKind','manualTools','towerMode'])get(id).addEventListener('input',storeActivePlate);
 for(const id of ['resetChanges','restoreRecipe'])get(id).addEventListener('click',storeActivePlate);
 window.plateProfiles={
  controls:()=>schema,
  adRecipe(){
   if(!ad5()||pending||working||!checks[current.machine])throw Error('Choose a verified AD5X preset in Profiles and wait for it to load.');
   return {...profile(),changes:{...changes},towerMode:'standard',manualTools:false,label:current.name,processLabel:get('processType').selectedOptions[0]?.textContent}
  },
  defaultAD(){
   const row=rows.find(p=>p.model==='Flashforge AD5X'&&p.nozzle==='0.4');
   const [processLabel,process]=row.process.find(([k])=>k.startsWith('0.20'))||row.process[0];
   return {machine:row.machine,label:row.name,processLabel,process,bed:row.bed,filament:row.filament[0][1],changes:{...defaults,...hollow,sparse_infill_density:'15%',sparse_infill_pattern:'grid'},towerMode:'standard',manualTools:false}
  },
  capture(){
   if(!window.boundPrinter)return null;
   if(!current||current.machine!==window.boundPrinter.machine)throw Error('Select the printer profile again.');
   return {...profile(),changes:{...changes},towerMode:get('towerMode').value,manualTools:get('manualTools').checked,label:current.name,processLabel:get('processType').selectedOptions[0]?.textContent}
  },
  validate(r){
   if(!r)return null;
   const row=rows.find(q=>q.machine===r.machine);
   if(!row||!checks[row.machine]||!row.process.some(v=>v[1]===r.process)||!row.filament.some(v=>v[1]===r.filament))throw Error('This printer or preset is unavailable on this PC.');
   if(![row.bed,'Textured PEI Plate','High Temp Plate','Cool Plate','Engineering Plate'].includes(r.bed))throw Error('Unsupported bed type.');
   if(!r.changes||typeof r.changes!=='object'||Object.entries(r.changes).some(([k,v])=>!Object.hasOwn(schema,k)||!['string','number','boolean'].includes(typeof v)||String(v).length>2048))throw Error('This file contains an unsupported profile override.');
   if(!Array.from(get('towerMode').options).some(o=>o.value===r.towerMode))throw Error('Unsupported tower strategy.');
   return row
  },
  apply(r){
   const row=this.validate(r);
   if(!row){designBridge.use(null);return}
   choose(row.model,row.machine);get('processType').value=r.process;get('stock').value=r.filament;get('bedKind').value=r.bed;
   get('towerMode').value=r.towerMode;get('towerMode').onchange();get('manualTools').checked=!!r.manualTools;
   refresh({...r.changes});designBridge.use(row)
  },
  canRun:()=>!pending&&!working&&!get('runProfile').disabled,
  run(){slicePlan(false)}
 };


 function slicePlan(compareTower=false,compareFaces=false,groupCopies=false){
  const data=designBridge.data();
  if(data.bodies.length===1&&ad5()&&mode==='AD5X'){data.bodies[0].nozzle=current.nozzle}
  if(data.bodies.length>1){
   const requested=ad5()?'AD5X':creator()?'Creator':h2c()?'H2C':dual()?'Dual':bambu()?'AMS':null;
   if(!requested||data.bodies.length>(h2c()?7:4))throw Error('Export aligned parts to assign this multi-tool job in the printer editor.');
   if(mode!==requested)throw Error('In Design → Manage colors, choose the '+requested+' hardware plan for this profile.');
   if(data.bodies.some(b=>b.nozzle!==current.nozzle)){nozzleChoice();throw Error('Your color plan differs from the '+current.nozzle+' mm preset. Match nozzles in Profiles or edit Manage colors.')}
  }
  if((groupCopies||compareFaces||compareTower)&&(!ad5()||data.bodies.length<2))throw Error('Assign at least two visible AD5X colors in Design before comparing.');
  for(const b of data.bodies){
   const s=stockFor(b.number-1);
   if(hasStock(s)){
    if(stockProblem(s))throw Error('Color '+b.number+' · '+stockProblem(s));
    b.stock={machine:current.machine,id:s.id,edits:{...s.edits}}
   }
  }
  const warning=stockWarning(colors.map((_,i)=>stockFor(i)),data.bodies.map(b=>b.number-1));
  if(warning&&data.bodies.length>1&&!dual()&&!h2c()&&!creator()){
   if(get('plateBook').open)throw Error(warning);
   get('editChannelStock').click();get('stockProblem').textContent=warning;return
  }
  send('profileSlice',{...data,...profile(),overrides:changes,compareTower,compareFaces,groupCopies,shareFace:+get('shareFace').value,shareCount:+shareCount.value,shareGap:+shareGap.value,checkSingle:ad5()&&data.bodies.length===1&&get('plateBook').open,towerMode:ad5()&&data.bodies.length>1?get('towerMode').value:'standard',manualTools:get('manualTools').checked})
 }
 get('towerMode').onchange=()=>get('ecoWarn').hidden=get('towerMode').value==='standard';
 get('runProfile').onclick=safe(()=>slicePlan());
 get('compareTower').onclick=safe(()=>slicePlan(true));
 const shareBox=get('shareBox'),shareCount=get('shareCount'),shareGap=get('shareGap'),shareWaste=get('shareWaste');
 let previousGrid;
 function shareEdit(){
  get('shareOutput').hidden=true;get('shareMode').textContent='Uses the current profile · '+get('towerMode').selectedOptions[0].text;
  get('tryGrid').disabled=!shareCount.value||!shareCount.validity.valid||!shareGap.value||!shareGap.validity.valid||get('runProfile').disabled
 }
 get('shareCopies').onclick=()=>{get('shareFace').value='0';shareWaste.value=read('extraIFS','');shareEdit();shareBox.showModal()};
 get('shareClose').onclick=()=>shareBox.close();
 get('shareFace').onchange=shareCount.oninput=shareGap.oninput=shareEdit;
 get('tryGrid').onclick=safe(()=>{
  if(get('runProfile').disabled)throw Error('Wait for the current slice or profile.');
  shareBox.close();slicePlan(false,false,true)
 });
 get('lastGrid').onclick=()=>showGrid(previousGrid);
 function showGrid(m){
  previousGrid=m;get('lastGrid').hidden=false;
  const {count,cols,rows,width,depth}=m.grid;
  const jobs=m.hashes.map(h=>window.desk.plates().find(p=>p.hash===h));
  if(jobs.some(p=>!p)){get('lastGrid').hidden=true;return toast('A result was removed. Compare again.')}
  get('shareFace').value=String(m.index);shareCount.value=count;shareGap.value=m.grid.spacing;shareWaste.value=read('extraIFS','');
  shareEdit();get('shareOutput').hidden=false;
  get('shareMode').textContent='Completed · '+jobs[1].name+' · '+cols+' × '+rows+' grid · '+width.toFixed(1)+' × '+depth.toFixed(1)+' mm before brims';
  const switches=m.stats.map((s,i)=>s.changes*(i?1:count));
  const diff=switches[0]-switches[1];
  get('shareResult').textContent=diff?Math.abs(diff)+' '+(diff>0?'fewer':'more')+' switches for '+count+' copies':'Both strategies use the same number of switches';
  const risk=m.face.size[2]>4*Math.min(m.face.size[0],m.face.size[1]);
  get('shareNotes').textContent=m.face.label+' down · '+Math.round(m.face.contact)+' mm² contact per copy. '+(risk?'Tall and narrow. Review stability. ':'')+(m.face.steep>.1?'Check overhangs. ':'')+'Each copy has a recorded path for every color. Slicer times exclude unreported printer delays.';
  function tally(){
   const valid=shareWaste.value!==''&&shareWaste.validity.valid,extra=valid?+shareWaste.value:0;
   const grams=jobs.map((p,i)=>+p.weight*(i?1:count)+extra*switches[i]);
   const g=grams[0]-grams[1];
   get('shareCost').textContent=Math.abs(g).toFixed(2)+' g '+(g>=0?'less':'more')+' on one plate · '+(valid?'includes measured chute waste':'excludes unreported chute waste');
   const cards=get('shareCards');cards.replaceChildren();
   jobs.forEach((p,i)=>{
    const card=document.createElement('div'),factor=i?1:count;
    function add(k,v){const cell=document.createElement(k);cell.textContent=v;card.append(cell);return cell}
    add('b',i?count+' together':'One copy × '+count);
    add('strong',switches[i]+' switches');
    add('p',grams[i].toFixed(2)+' g total · '+(grams[i]/count).toFixed(2)+' g each');
    add('p','Tower ~'+(m.stats[i].tower*factor).toFixed(2)+' g · '+window.desk.duration(+p.time*factor));
    add('button',i?'Preview batch':'Preview one').onclick=()=>{shareBox.close();window.viewPlate(p.hash)};
    cards.append(card)
   })
  }
  shareWaste.oninput=()=>{if(shareWaste.validity.valid)write('extraIFS',shareWaste.value);tally()};tally();shareBox.showModal()
 }

 const modBox=get('modBox');
 let preparing=false;
 function modStatus(text,done=false,verified=false){
  preparing=!done;
  get('modClose').disabled=get('modCheck').disabled=get('modGuide').disabled=preparing;
  get('modStop').hidden=done;get('modPrepare').hidden=preparing||verified;get('modFolder').hidden=!verified;
  get('modState').textContent=text
 }
 get('openMod').onclick=()=>{
  const list=get('modUnits');list.replaceChildren();
  for(const d of window.desk.firmwareList()){
   const line=document.createElement('div');line.textContent=d.name+' · '+(d.firmware||'No firmware reading');list.append(line)
  }
  modBox.showModal()
 };
 get('modClose').onclick=()=>{if(!preparing)modBox.close()};
 modBox.oncancel=e=>{if(preparing)e.preventDefault()};
 for(const action of ['modCheck','modPrepare','modFolder']){
  get(action).onclick=()=>{if(!preparing){modStatus('Checking…');send(action)}}
 }
 get('modStop').onclick=()=>send('modStop');
 get('modGuide').onclick=()=>send('modGuide');

 get('compareFaces').onclick=safe(()=>slicePlan(false,true));
 get('closeFaces').onclick=()=>get('faces').close();
 get('faceQueue').onclick=()=>{get('faces').close();window.desk.switchTo('plates')};
 let previousFaces;
 get('lastFaces').onclick=()=>showFaces(previousFaces);
 function showFaces(report){
  previousFaces=report;get('lastFaces').hidden=false;
  const dialog=get('faces'),waste=get('faceWaste'),sort=get('faceOrder');
  waste.value=read('extraIFS','');
  get('faceCaption').textContent='AD5X   /   '+(report.mode==='standard'?'Prime tower':report.mode==='inside'?'Infill first · no tower':'No tower')+'   /   '+report.name;
  const rows=report.rows.map(r=>({...r,p:window.desk.plates().find(p=>p.hash===r.hash)}));
  const base=rows[0],valid=rows.filter(r=>r.p);
  function node(tag,text){const el=document.createElement(tag);el.textContent=text;return el}
  function render(){
   const known=waste.value!==''&&waste.validity.valid,extra=known?+waste.value:0;
   const total=r=>+r.p.weight+extra*r.stats.changes;
   const score=r=>sort.value==='time'?+r.p.time:sort.value==='base'?-r.face.contact:sort.value==='grams'?total(r):r.stats.changes;
   const sorted=valid.slice().sort((a,b)=>score(a)-score(b)||total(a)-total(b)||a.n-b.n);
   const top=sorted[0],delta=base.p&&top?base.stats.changes-top.stats.changes:0;
   let note='';
   if(top&&base.p&&delta>0){
    const threshold=(+top.p.weight-base.p.weight)/delta;
    if(known)note='Estimated total with chute waste: '+total(base).toFixed(2)+' → '+total(top).toFixed(2)+' g.';
    else if(threshold>0)note='This uses less PLA if each avoided switch saves more than '+(Math.ceil(threshold*1000)/1000).toFixed(3)+' g at the chute.';
    else note='The sliced file already uses '+(+base.p.weight-top.p.weight).toFixed(2)+' g less before chute waste.';
   }
   get('faceBatch').disabled=!top;
   get('faceBatch').onclick=()=>{
    dialog.close();get('shareFace').value=String(top.n);shareWaste.value=read('extraIFS','');shareEdit();
    get('shareMode').textContent+=' · '+top.face.label+' down on your current design. Review the face before slicing.';
    shareBox.showModal()
   };
   get('facesTitle').textContent=top?(top.face.label+' down · '+top.stats.changes+' switches'):'No slices available';
   get('faceSummary').textContent=!top?'Review the slice errors below':!base.p?'Original orientation unavailable':delta>0?delta+' fewer than the original ('+Math.round(delta*100/base.stats.changes)+'% fewer)':delta<0?(-delta)+' more switches than the original':top.n===0?'Original ranks first':'Same switch count as the original';
   get('faceNote').textContent=note||'Sorted by '+sort.selectedOptions[0].text.toLowerCase()+'. First place does not guarantee printability.';
   const grid=get('faceRows'),header=node('div','');
   for(const s of ['Face on bed','Switches',known?'Est. total':'Sliced PLA','Slicer time','Base / overhang',''])header.append(node('span',s));
   grid.replaceChildren(header);
   for(const r of [...sorted,...rows.filter(r=>!r.p)]){
    const row=node('div',''),f=r.face,s=r.stats,p=r.p;row.dataset.face=r.n;grid.append(row);
    function cell(value,sub,caution=false){
     const c=node('div','');c.append(node('b',value));row.append(c);
     if(sub){let small=node('small',sub);if(caution)small.className='caution';c.append(small)}
     return c
    }
    cell(f.label,r.n===0?'Original':f.size.length?f.size[2].toFixed(1)+' mm tall':'');
    if(!p){const e=node('span',r.error||'Removed from Queue');e.className='defect';row.append(e);continue}
    const c=cell(s.changes);c.firstChild.className='faceCount';
    const rail=node('div','');rail.className='faceRail';
    rail.title='Design colors · '+s.order.map(i=>report.channels[i]).join(' → ')+(s.changes+1>s.order.length?' …':'');
    for(const id of s.order.slice(0,12)){let segment=node('i','');segment.style.backgroundColor=p.tools.find(t=>t.id===id)?.color||'var(--grey)';rail.append(segment)}
    if(s.order.length>12)rail.append(node('b','…'));c.append(rail);
    cell(total(r).toFixed(2)+' g',known?'Sliced '+(+p.weight).toFixed(2)+' g':'Tower ~'+s.tower.toFixed(2)+' g');
    cell(window.desk.duration(p.time),s.steps+' layers');
    const slim=f.size[2]>Math.min(f.size[0],f.size[1])*4;
    let risk=[f.contact<1?'Little contact':slim?'Tall & narrow':'',f.steep>=.1?Math.ceil(f.steep)+' mm² steep':'',p.warnings.length?'Check warnings':''].filter(Boolean).join(' · ');
    const foot=cell(Math.round(f.contact)+' mm²',risk||'No steep faces',!!risk);foot.title='Dimensions '+f.size.map(x=>x.toFixed(2)).join(' × ')+' mm. '+p.warnings.join(' ');
    const b=node('button','Preview');b.onclick=()=>{dialog.close();window.viewPlate(p.hash)};row.append(b)
   }
   get('faceTip').textContent=(known?'Includes your extra grams per switch. ':'Sliced PLA excludes unreported chute waste. ')+
    'The colored bar shows the first 13 tool selections. Base is flat contact area. Steep area estimates downward faces within 45° of horizontal above the bed. Travel and purge time may vary.';
  }
  waste.oninput=()=>{if(waste.validity.valid)write('extraIFS',waste.value);render()};
  sort.onchange=render;render();dialog.showModal();get('faceBody').scrollTop=0
 }

 function setupLead(plates,summaries){
  const models=summaries.map((s,i)=>{
   const data=Uint8Array.from(atob(s.windows),c=>c.charCodeAt(0));
   const buffer=new DataView(data.buffer),p=plates[i],directions=new Map(),loads={};
   for(const t of p.tools)loads[t.id]=0;
   for(let j=0;j<data.length;j+=12){
    const from=data[j],to=data[j+1],key=from*64+to;
    if(!directions.has(key)){
     const spec=k=>{const t=p.tools.find(t=>t.id===k);return [t?.type,t?.color]};
     const saved=readPair(p,from,to);
     directions.set(key,{from,to,saved,windows:[]})
    }
    directions.get(key).windows.push([buffer.getFloat32(j+4,true),buffer.getFloat32(j+8,true)]);loads[to]=(loads[to]||0)+1
   }
   if(!s.limited)try{localStorage.setItem('loads5.'+p.hash,JSON.stringify(loads))}catch{}
   return {directions,loads,events:s.timing?.data?designBridge.timing.decodeTransitions(s.timing.data):null}
  });
  function readPair(p,from,to){
   const spec=k=>{const t=p.tools.find(t=>t.id===k);return [t?.type,t?.color]};
   let a;try{a=JSON.parse(localStorage.getItem('transition5.'+JSON.stringify([p.machine,p.nozzle,spec(from),spec(to)]))||'null')}catch{}
   return Array.isArray(a)&&a.length===2&&a.every(n=>Number.isFinite(n)&&n>0&&n<=5000)?a:null
  }
  const lead=get('tryLead'),mix=get('tryMix'),use=get('trySaved'),pad=get('tryPad');
  let delay;
  function update(){
   const l=lead.valueAsNumber,v=mix.valueAsNumber;
   const fallback=l>0&&l<=5000&&v>0&&v<=5000?[l,v]:null;
   get('leadInputs').textContent=fallback?'Test values apply only here. They do not change your saved measurements.':'Enter both values to simulate unmeasured pairs.';
   const variants=['Tower','No tower','Infill first'];
   let all=0,known=0;
   const full=[];
   const table=models.map(({directions,events},i)=>{
    const measurements=new Map();
    let covered=0,sufficient=0,recorded=0,count=0,both=0,missing=0;
    for(const {saved,windows,from,to} of directions.values()){
     const pair=use.checked&&saved?saved:fallback;
     if(!pair)continue;
     measurements.set(from+'-'+to,pair);
     for(const [before,after] of windows){
      if(use.checked&&saved)recorded++;
      const early=before>pair[0],hidden=after>=pair[1];
      count++;if(early)sufficient++;if(hidden)covered++;if(early&&hidden)both++;
      missing+=Math.max(0,pair[1]-after)
     }
    }
    let two=null;
    if(events&&pad.validity.valid&&pad.value!==''){
     const plan=designBridge.timing.planTransitions(events,measurements,pad.valueAsNumber);
     two=plan.filter(x=>x.status==='fit').length;
     if(count&&count===summaries[i].changes)full.push({i,two,left:count-two})
    }
    all+=summaries[i].changes;known+=count;
    const span=n=>'<b>'+n+'</b>',score=n=>count?n+' / '+count:'—';
    const row=document.createElement('div');
    row.innerHTML='<span>'+variants[i]+'</span>'+span(count+' / '+summaries[i].changes)+span(score(sufficient))+span(score(covered))+span(score(both))+span(two==null?'N/A':score(two));
    row.title=two==null?summaries[i].timing.problem||'Check the lead error.':recorded+' switches use saved pairs. Uncovered blend volume for evaluated switches is '+missing.toFixed(1)+' mm³.';
    return row
   });
   const head=document.createElement('div');head.innerHTML='<span>Strategy</span><span>Evaluated</span><span>Enough lead</span><span>Infill fits</span><span>Both fit</span><span>Early fit</span>';
   get('leadTable').replaceChildren(head,...table);
   const best=full.sort((a,b)=>a.left-b.left)[0];
   get('leadScore').textContent=!pad.validity.valid||!pad.value?'Enter an error of 0–100 mm.':full.length===3?
    (full.every(r=>r.left===best.left)?'All strategies':full.filter(r=>r.left===best.left).map(r=>variants[r.i]).join(' and '))+' · '+best.left+' switches need a fallback in this simulation.':'';
   get('leadNotes').textContent=(known<all?(all-known)+' switches have no usable measurements or exceed the analysis limit. ':'')+'Both fit checks lead and incoming infill at the nominal boundary. Early fit adjusts timing within both sides’ sparse infill and includes uncertainty and adjacent changes. Stock IFS still controls purging.'
  }
  lead.oninput=mix.oninput=pad.oninput=use.onchange=()=>{clearTimeout(delay);delay=setTimeout(update,90)};update();
  get('comparison').onclose=()=>{clearTimeout(delay);lead.oninput=mix.oninput=pad.oninput=use.onchange=null};
 }


 get('closeComparison').onclick=()=>get('comparison').close();
 chrome.webview.addEventListener('message',e=>{
  const m=e.data;receiveDiff(m);
  // Comparisons have already indexed every switch. Share the counts with the
  // spool and queue planners even when the user previews only one alternative.
  function rememberLoads(hash,s){
   if(hash&&s?.loads?.length&&s.loads.every(n=>Number.isInteger(n)&&n>=0)&&s.loads.reduce((a,b)=>a+b,0)===s.changes)
    try{localStorage.setItem('loads5.'+hash,JSON.stringify({...s.loads}))}catch{}
  }
  if(m.type==='towerReport')[m.standard,m.noTower,m.infill].forEach((h,i)=>rememberLoads(h,m.summary[i]));
  if(m.type==='faceReport')for(const row of m.rows)rememberLoads(row.hash,row.stats);
  if(m.type==='gridReport')m.hashes.forEach((h,i)=>rememberLoads(h,m.stats[i]));
  if(m.type==='modReport')modStatus(m.text,m.done,m.verified);
  if(m.type==='gridReport')showGrid(m);
  if(m.type==='faceReport')showFaces(m);
  if(m.type==='towerReport'){
   const [a,b,c]=[m.standard,m.noTower,m.infill].map(hash=>window.desk.plates().find(p=>p.hash===hash));if(!a||!b||!c)return;
   const saved=+a.weight-b.weight,time=+a.time-b.time,cash=window.desk.materialCost(a)-window.desk.materialCost(b);
   get('towerRows').replaceChildren(...[a,b,c].map((p,i)=>{
    const row=document.createElement('div');row.className='stat';
    const stats=m.summary[i],label=document.createElement('b');label.textContent=(i===2?'No tower · infill first':i?'Without tower':'Standard tower')+' · '+Number(p.weight).toFixed(2)+' g · '+window.desk.duration(p.time);
    const btn=document.createElement('button');btn.textContent='Preview';btn.onclick=()=>{get('comparison').close();window.viewPlate(p.hash)};
    const small=document.createElement('small');small.textContent=stats.changes+' switches · '+stats.inside+' start with sparse infill · '+Math.round(stats.possible)+' mm³ available'+(stats.limited?' (first 100k)':'');label.append(small);
    row.append(label,btn);return row
   }));
   get('towerSummary').textContent='Without tower · '+Math.abs(saved).toFixed(2)+' g '+(saved<0?'more':'less')+' ('+Math.abs(saved*100/Math.max(.01,+a.weight)).toFixed(1)+'%) · $'+Math.abs(cash).toFixed(2)+' '+(cash<0?'more':'less')+' · '+Math.round(Math.abs(time)/60)+' min '+(time<0?'longer':'shorter');
   const extra=get('extraWaste');extra.value=read('extraIFS','');
   extra.oninput=()=>{
    const n=+extra.value,valid=extra.value!==''&&n>=0&&n<=100;
    write('extraIFS',valid?extra.value:'');
    get('realTotals').textContent=valid?'Including measured waste, in order · '+[a,b,c].map((p,i)=>(+p.weight+n*m.summary[i].changes).toFixed(2)+' g').join(' / '):''
   };extra.oninput();
   setupLead([a,b,c],m.summary);get('comparison').showModal()
  }
  if(m.type==='missingStock'&&String(m.ticket)===String(ticket)){get('connection').textContent='The validated local Flash Studio PLA preset is missing or changed. Choose another nozzle or use the manufacturer editor.';pending=true;ready()}
  if(m.type==='presetValues'&&String(m.ticket)===String(ticket)){
   values=m.values;stockList=m.stockList||[];pending=false;ready();render();
   if(window.boundPrinter)designBridge.use(current);
   get('limits').textContent='Layer range '+(values.min_layer_height||'—')+' – '+(values.max_layer_height||'—')+' mm    ·    '+(values.filament_type||'Check filament')+'    ·    '+(values.filament_diameter||'—')+' mm filament'
  }
  if(m.type==='slicing'){working=m.active;ready();if(shareBox.open)get('tryGrid').disabled=working||get('runProfile').disabled;get('runProfile').textContent=working?'Slicing…':'Slice current design'}
  if(m.type==='designError')toast(m.text)
 });
 Promise.all(['profiles','checks','controls','vendorOnly','beds','easy-trees'].map(n=>fetch(n+'.json').then(r=>r.json()))).then(([r,c,s,v,beds,trees])=>{
  hollow=Object.freeze(trees);
  for(const row of r)if(beds[row.machine])row.envelope=beds[row.machine];
  rows=[...r,...v];checks=c;schema=s;
  for(const a of rows){if(!models.has(a.model))models.set(a.model,[]);models.get(a.model).push(a)}
  select(get('vendor'),[['All manufacturers',''],...[...new Set(rows.map(r=>r.vendor))].sort().map(k=>[k,k])]);
  const cats=[...new Set(['Layers & width','Speed','Acceleration','Jerk','Extrusion','Retraction & Z hop','Flow','Temperature','Cooling','Machine limits','Changed',...Object.values(s).map(d=>d.group)])];
  select(get('settingCategory'),cats.map(x=>[x,x]));list();
  const first=rows.find(r=>r.machine===read('selected',''))||rows.find(r=>r.model==='Flashforge AD5X'&&r.nozzle==='0.4');
  choose(first.model,first.machine);get('modelRows').querySelector('.chosen')?.scrollIntoView({block:'nearest'});window.libraryReady=true
 }).catch(e=>{get('inventory').textContent='Profile library unavailable. '+e.message});
})();
