'use strict';
importScripts('occt-import-js.js');
self.onmessage=async({data:{step,ext}})=>{
 try{
  const lib=await occtimportjs({locateFile:f=>new URL(f,self.location.href).href});
  const read=ext==='brep'?'ReadBrepFile':ext==='iges'||ext==='igs'?'ReadIgesFile':'ReadStepFile';
  const out=lib[read](new Uint8Array(step),{linearUnit:'millimeter',linearDeflectionType:'absolute_value',linearDeflection:.05,angularDeflection:.35});
  if(!out.success||!out.meshes.length)throw Error('No solid geometry in this CAD model.');
  const count=out.meshes.reduce((s,m)=>s+m.index.array.length/3,0);
  if(!Number.isInteger(count)||count<4||count>700000)throw Error('Choose a solid with up to 700,000 triangles.');
  const stl=new Uint8Array(84+50*count),v=new DataView(stl.buffer);v.setUint32(80,count,true);
  let offset=84;
  for(const mesh of out.meshes){
   const vertices=mesh.attributes.position.array,ids=mesh.index.array;
   for(let i=0;i<ids.length;i+=3){
    for(let j=0;j<3;j++)for(let k=0;k<3;k++){
     const n=vertices[3*ids[i+j]+k];
     if(!Number.isFinite(n))throw Error('Invalid CAD vertex.');
     v.setFloat32(offset+12+j*12+k*4,n,true)
    }
    offset+=50
   }
  }
  self.postMessage({stl},[stl.buffer])
 }catch(e){self.postMessage({error:e.message||String(e)})}
};
