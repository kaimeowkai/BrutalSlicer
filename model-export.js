import * as T from 'three';
import {STLLoader} from 'three/examples/jsm/loaders/STLLoader.js';
import {STLExporter} from 'three/examples/jsm/exporters/STLExporter.js';
import {PLYExporter} from 'three/examples/jsm/exporters/PLYExporter.js';
import {OBJExporter} from 'three/examples/jsm/exporters/OBJExporter.js';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {stepText} from './workshop/src/lib/stepGeometry.ts';

function indexed(geometry,amf,mesh=false){
 const p=geometry.attributes.position,index=geometry.index?.array||Array.from({length:p.count},(_,i)=>i);
 const vertices=[],faces=[],map=new Map();
 for(let i=0;i<index.length;i+=3){
  const [a,b,c]=[0,1,2].map(k=>{
   const j=index[i+k],x=p.getX(j),y=p.getY(j),z=p.getZ(j),key=[x,y,z].join(' ');
   if(!map.has(key)){
    map.set(key,vertices.length);
    vertices.push(mesh?[x,y,z]:amf?'<vertex><coordinates><x>'+x+'</x><y>'+y+'</y><z>'+z+'</z></coordinates></vertex>':key)
   }
   return map.get(key)
  });
  if(new Set([a,b,c]).size!==3)continue;
  faces.push(mesh?[a,b,c]:amf?'<triangle><v1>'+a+'</v1><v2>'+b+'</v2><v3>'+c+'</v3></triangle>':'3 '+a+' '+b+' '+c)
 }
 if(mesh){
  const result=new T.BufferGeometry();
  result.setAttribute('position',new T.Float32BufferAttribute(vertices.flat(),3));
  result.setIndex(faces.flat());return result
 }
 return amf?'<?xml version="1.0" encoding="UTF-8"?>\n<amf unit="millimeter" version="1.1"><object id="1"><mesh><vertices>'+vertices.join('\n')+'</vertices><volume>'+faces.join('\n')+'</volume></mesh></object></amf>':
 'OFF\n'+vertices.length+' '+faces.length+' 0\n'+vertices.join('\n')+'\n'+faces.join('\n')+'\n'
}
function outlines(rings,svg){
 if(!rings.length)throw Error('The section is empty. Choose a height inside the part.');
 if(svg){
  const box=new T.Box2();
  for(const ring of rings)for(const [x,y] of ring)box.expandByPoint(new T.Vector2(x,-y));
  const s=box.getSize(new T.Vector2());
  const d=rings.map(r=>'M'+r.map(([x,y])=>x+','+(-y)).join('L')+'Z').join(' ');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+s.x+'mm" height="'+s.y+'mm" viewBox="'+[box.min.x,box.min.y,s.x,s.y].join(' ')+'"><path fill-rule="evenodd" d="'+d+'"/></svg>'
 }
 const out=[0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,4,0,'ENDSEC',0,'SECTION',2,'ENTITIES'];
 for(const r of rings){
  out.push(0,'LWPOLYLINE',100,'AcDbEntity',8,'0',100,'AcDbPolyline',90,r.length,70,1);
  for(const [x,y] of r)out.push(10,x,20,y)
 }
 return [...out,0,'ENDSEC',0,'EOF',''].join('\r\n')
}
export function exportMenu({get,send,encode,decode,readModel,stl,section}){
 const dialog=get('formats'),type=get('exportType'),z=get('exportZ'),error=get('exportWarning'),button=get('exportApply');
 const hints={brutal:'Editable native shapes and plate settings. Save the Workshop source separately using Project files.',step:'Closed faceted solids in mm. Curved faces are triangulated. Limited to 100,000 faces.',pack:'Aligned STL files and a color plan for other slicers.',glb:'One binary file with channel colors. Standard glTF units are meters, Y up.',gltf:'One JSON file with embedded geometry and channel colors in meters, Y up.','3mf':'Unsliced assembly with one component per material. Includes a color and tool plan.',svg:'Filled section at the selected height. Holes use the even-odd rule.',dxf:'Closed 2D contours in millimeters at the selected height.'};
 type.onchange=()=>{get('exportZWrap').hidden=!['dxf','svg'].includes(type.value);get('exportHint').textContent=hints[type.value]||'Merged geometry on the active plate, in millimeters. Material assignments are omitted.';error.textContent=''};
 get('exportClose').onclick=()=>dialog.close();
 get('saveSTL').onclick=()=>{
  const {bounds}=readModel();if(!bounds)return;
  const dims=bounds.getSize(new T.Vector3());
  get('exportSummary').textContent=get('partName').value+' · '+dims.toArray().map(n=>+n.toFixed(3)).join(' × ')+' mm';
  z.value=+((bounds.min.z+bounds.max.z)/2).toFixed(4);type.onchange();dialog.showModal()
 };
 async function generate(format){
  if(format==='svg'||format==='dxf'){
   if(!Number.isFinite(z.valueAsNumber))throw Error('Enter a section height.');
   return outlines(section(z.valueAsNumber),format==='svg')
  }
  if(format==='step')return stepText([{buffer:decode(stl(false)).buffer}]);
  if(format==='glb'||format==='gltf'){
   const group=new T.Group();group.rotation.x=-Math.PI/2;group.scale.setScalar(.001);
   try{
    for(const body of window.designBridge.data().bodies){
     const mesh=new T.Mesh(new STLLoader().parse(decode(body.stl).buffer),new T.MeshStandardMaterial({color:body.color}));
     mesh.name='Channel '+body.number;group.add(mesh)
    }
    group.updateMatrixWorld(true);
    const result=await new GLTFExporter().parseAsync(group,{binary:format==='glb'});
    return format==='glb'?result:JSON.stringify(result)
   }finally{group.children.forEach(o=>{o.geometry.dispose();o.material.dispose()})}
  }
  const {model}=readModel(),g=model.geometry;
  if(format==='obj'||format==='ply'){
   const geo=indexed(g,false,true),part=new T.Mesh(geo,model.material);
   try{return format==='obj'?new OBJExporter().parse(part):new PLYExporter().parse(part,null,{binary:true,littleEndian:true,excludeAttributes:['color','uv','normal']})}
   finally{geo.dispose()}
  }
  if(format==='ascii')return new STLExporter().parse(model);
  if(format==='amf'||format==='off')return indexed(g,format==='amf');
  throw Error('Unsupported format.')
 }
 button.onclick=async()=>{
  const format=type.value,name=get('partName').value;
  try{
   button.disabled=true;error.textContent='';
   if(format==='brutal')get('savePart').click();
   else if(format==='stl')send('designSave',{stl:stl(false),mesh:true,name});
   else if(format==='pack'||format==='3mf'){
    const {bodies}=window.designBridge.data();
    send(format==='pack'?'exportParts':'saveAssembly',{name,bodies})
   }else{
    const out=await generate(format);
    if(!dialog.open)return;
    const bytes=typeof out==='string'?new TextEncoder().encode(out):new Uint8Array(out);
    if(!bytes.length||bytes.length>100000000)throw Error('Export must be under 100 MB.');
    send('exportGeometry',{format:format==='ascii'?'stl':format,bytes:encode(bytes),name})
   }
   dialog.close()
  }catch(e){error.textContent=e.message}finally{button.disabled=false}
 };
 return generate
}
