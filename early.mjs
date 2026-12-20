// Distances along the deposited model path, in cubic millimeters. Zero at
// each nominal tool selection. Ignore tower paths in this counterfactual.
// For first tint at y, the possible mixed interval is [y-U, y+B+U].
// A cut at y-L must be inside the old run, after the previous color is
// stable, and never after the nominal selection. L = measured old feed * area.
// Earlier feasible tint always leaves at least as much room for the next
// change. A reverse pass shifts each tint toward zero where slack permits.
export function planTransitions(events,measurements,tolerance=0){
 if(!Number.isFinite(tolerance)||tolerance<0||tolerance>100)throw Error('Enter a lead tolerance of 0–100 mm.');
 const rows=[];
 let stable=0;
 for(const [index,e] of events.entries()){
  const {from,to,run,tail,head,area}=e;
  if(![run,tail,head,area].every(Number.isFinite)||Math.min(run,tail,head)<0||area<=0||tail>run+1e-6)throw Error('Invalid filament event.');
  const row={...e,index,status:'missing'};
  rows.push(row);
  const data=measurements.get(from+'-'+to);
  if(!data){stable=0;continue}
  const [feed,blend,saved]=data;
  if(![feed,blend].every(Number.isFinite)||feed<=0||feed>5000||blend<=0||blend>5000)throw Error('Enter a positive lead and blend, up to 5000 each.');
  const lead=feed*area,pad=tolerance*area;
  // Full outgoing run, preceding tail, and incoming head are independent
  // constraints. The incoming head alone can mask uncertainty by delaying tint.
  const minTint=Math.max(-tail+pad,lead-run),maxTint=Math.min(head-blend-pad,lead);
  const earliest=Math.max(minTint,stable+lead-run);
  const deficit=Math.max(0,blend+2*pad-tail-head);
  Object.assign(row,{saved,feed,lead,blend,pad,deficit,earliest,maxTint,previous:stable,
   baseline:run>=lead&&head>=blend,needed:Math.max(0,lead-maxTint+stable-run)});
  if(deficit>1e-7)row.status='space';
  else if(pad>lead+1e-7)row.status='uncertain';
  else if(minTint>maxTint+1e-7)row.status='feed';
  else if(earliest>maxTint+1e-7)row.status='overlap';
  else row.status='fit';
  // After a fallback a conventional full purge is assumed. No commands are emitted.
  stable=row.status==='fit'?Math.max(0,earliest+blend+pad):0
 }
 for(let n=rows.length-1;n>=0;n--){
  const s=rows[n],next=rows[n+1];
  if(s.status!=='fit')continue;
  const limit=next?.status==='fit'?next.run+next.cut-s.blend-s.pad:Infinity;
  const end=Math.min(s.maxTint,limit);
  // Negative y starts tint in the outgoing sparse tail. Positive y consumes
  // incoming infill with old color before tint. Always prefer y closest to zero.
  const tint=Math.max(s.earliest,Math.min(0,end));
  const cut=tint-s.lead,clean=tint+s.blend;
  if(cut>1e-6||cut<-s.run-1e-6||tint-s.pad<-s.tail-1e-6||clean+s.pad>s.head+1e-6||tint>end+1e-6)throw Error('The transition bounds are inconsistent.');
  Object.assign(s,{cut,tint,clean,advance:Math.max(0,-tint+s.pad),back:-cut/s.area,slack:Math.max(0,end-s.earliest)})
 }
 return rows
}

export function decodeTransitions(encoded){
 const data=atob(encoded),buffer=Uint8Array.from(data,s=>s.charCodeAt(0)),view=new DataView(buffer.buffer);
 if(data.length%36)throw Error('Missing transition data.');
 const rows=[];
 for(let n=0;n<data.length;n+=36)rows.push({
   from:view.getUint8(n),to:view.getUint8(n+1),layer:view.getUint16(n+2,true),
   run:view.getFloat64(n+4,true),tail:view.getFloat64(n+12,true),head:view.getFloat64(n+20,true),area:view.getFloat64(n+28,true)
 });
 return rows
}



// Optional upper bound. Only Orca's explicit "Internal solid infill" plus
// sparse infill can extend a window. Visible surfaces never add capacity.
export function includeInternal(events,packed){
 if(!packed)return events;
 const data=Uint8Array.from(atob(packed),c=>c.charCodeAt(0)),view=new DataView(data.buffer);
 if(data.length!==16*events.length)throw Error('Missing internal infill measurements.');
 return events.map((s,i)=>{
  const tail=view.getFloat64(i*16,true),head=view.getFloat64(i*16+8,true);
  if(!Number.isFinite(tail+head)||tail<s.tail-1e-6||head<s.head-1e-6||tail>s.run+1e-6)throw Error('Invalid interior estimate.');
  return {...s,tail,head}
 })
}
