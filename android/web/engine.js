'use strict';
importScripts('slicer.js');
self.onmessage=async ({data:j})=>{
 const post=message=>self.postMessage(message), stage=stage=>post({stage});
 try{
  stage('Loading Orca on this device');
  const m=await OrcaModule({locateFile:f=>new URL(f,self.location.href).href});
  const s=m._onewasm_session_create();
  if(!s)throw Error('Could not start the slicer.');
  function call(name,args=[],output=false,global=false){
   const argv=global?[]:[s],allocated=[];
   const alloc=n=>{const p=m._malloc(n);if(!p)throw Error('Out of memory. Try a smaller model.');allocated.push(p);return p};
   try{
    for(const value of args){
     const data=value instanceof Uint8Array?value:new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value));
     const ptr=alloc(data.length);m.HEAPU8.set(data,ptr);argv.push(ptr,data.length)
    }
    const ret=output?alloc(8):0;if(output)argv.push(ret,ret+4);
    const rc=m['_onewasm_'+name](...argv);
    if(rc){const p=m._onewasm_last_error(global?0:s);throw Error(p?m.UTF8ToString(p):name+' failed ('+rc+')')}
    if(output){
     const ptr=m.getValue(ret,'i32'),n=m.getValue(ret+4,'i32');
     const data=m.HEAPU8.slice(ptr,ptr+n);m._onewasm_free(ptr);
     return output==='bytes'?data:JSON.parse(new TextDecoder().decode(data))
    }
   }finally{allocated.forEach(p=>m._free(p))}
  }
  const parts=await Promise.all(j.urls.map(async u=>{
   const resp=await fetch(u);if(!resp.ok)throw Error('Model could not be opened.');
   return new Uint8Array(await resp.arrayBuffer())
  }));
  stage('Applying printer and filament settings');
  let plate='p';
  if(j.native){
   call('init_profile',['project.3mf',parts[0]]);
   call('apply_profile',['orca.profile-json',j.opt]);
   const manifest=call('project_get_manifest',[],true);
   plate=manifest.plates[j.plate-1]?.id;
   if(!plate)throw Error('That plate is missing from this project.');
  }else{
   call('init',[{}]);call('apply_profile',['orca.profile-json',j.opt]);
   const doc={schemaVersion:'0.3',plates:[{id:plate,index:0}],meshes:[],objects:[],instances:[]};
   const data=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));
   let offset=0;
   parts.forEach((b,i)=>{
    data.set(b,offset);
    doc.meshes.push({id:'m'+i,format:'stl',dataRange:{offset,length:b.length}});
    doc.objects.push({id:'o'+i,meshId:'m'+i,extruderId:i+1});
    doc.instances.push({id:'i'+i,objectId:'o'+i,plateId:plate,transform:{matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}});
    offset+=b.length
   });
   call('project_set_objects',[data,doc])
  }
  stage('Slicing on this device');
  const stats=call('project_slice',[{schemaVersion:'0.3',plateSelection:'selected',plateIds:[plate],includeGcode:true,includeStatistics:true}],true);
  const code=stats.plateResults[0]?.assets.find(x=>x.kind==='gcode');
  if(!code)throw Error('No printable toolpaths. Check the geometry and plate position.');
  stage('Packaging toolpaths');
  const gcode=call('project_get_asset',[code.id],'bytes');
  const project=call('project_export',['project.3mf',{schemaVersion:'0.3',preservation:'portable',includeSliceArtifacts:false}],true);
  for(const [index,id] of [code.id,project.asset.id].entries()){
   const bytes=index?call('project_get_asset',[id],'bytes'):gcode;
   self.postMessage({index,bytes},[bytes.buffer])
  }
  m._onewasm_session_destroy(s);post({stats})
 }catch(e){post({error:e.message||String(e)})}
};
