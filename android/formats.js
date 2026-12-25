import { Mesh, BufferGeometry, Float32BufferAttribute, LoadingManager } from 'three';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { AMFLoader } from 'three/examples/jsm/loaders/AMFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { VRMLLoader } from 'three/examples/jsm/loaders/VRMLLoader.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { unzipSync } from 'fflate';

function off(text){
 const lines=text.split(/\r?\n/).map(x=>x.replace(/#.*/,'').trim()).filter(Boolean);
 if(lines.shift()!=='OFF')throw Error('Choose an ASCII OFF mesh.');
 const [v,f]=lines.shift().split(/\s+/).map(Number);
 if(!(v>0&&f>0&&v+f<=lines.length))throw Error('Incomplete OFF mesh.');
 const vertices=lines.splice(0,v).map(l=>l.split(/\s+/).slice(0,3).map(Number)),triangles=[];
 for(const line of lines.slice(0,f)){
  const [n,...ids]=line.split(/\s+/).map(Number);
  if(n<3||n>ids.length)throw Error('Invalid OFF face.');
  for(let i=1;i<n-1;i++)triangles.push(...vertices[ids[0]],...vertices[ids[i]],...vertices[ids[i+1]]);
 }
 return new Mesh(new BufferGeometry().setAttribute('position',new Float32BufferAttribute(triangles,3)))
}
async function convert(file,ext){
 const manager=new LoadingManager();
 manager.setURLModifier(url=>{if(/^(data|blob):/.test(url))return url;throw Error('Use a self-contained model with embedded data.')});
 const data=await file.arrayBuffer(), text=()=>new TextDecoder().decode(data);
 let obj;
 switch(ext){
 case 'step':case 'stp':case 'iges':case 'igs':case 'brep':return new Promise((resolve,reject)=>{
  const w=new Worker('cad.js');
  w.onerror=e=>{w.terminate();reject(Error(e.message))};
  w.onmessage=({data})=>{
   if(data.error){w.terminate();reject(Error(data.error))}
   if(data.stl){w.terminate();resolve(data.stl)}
  };
  w.postMessage({step:data,ext},[data])
 });
 case 'ply':obj=new Mesh(new PLYLoader(manager).parse(data));break;
 case 'amf':obj=new AMFLoader(manager).parse(data);break;
 case 'off':obj=off(text());break;
 case 'gltf':case 'glb':obj=(await new GLTFLoader(manager).parseAsync(data,'')).scene;obj.scale.multiplyScalar(1000);break;
 case '3ds':obj=new TDSLoader(manager).parse(data,'');break;
 case 'dae':obj=new ColladaLoader(manager).parse(text(),'').scene;obj.scale.multiplyScalar(1000);break;
 case 'wrl':case 'vrml':obj=new VRMLLoader(manager).parse(text(),'');break;
 default:throw Error('Choose a printable mesh or STEP solid. For other CAD formats, export a 3MF or STL first.')
 }
 obj.updateMatrixWorld(true);
 const result=new STLExporter().parse(obj,{binary:true});
 if(result.byteLength<=84)throw Error('No solid triangles in this file.');
 return result
}
function previewCode(file,text){
 const d=document.createElement('dialog');d.className='codeFile';
 d.innerHTML='<div class="stat"><strong></strong><button>Close</button></div><p>Read-only toolpaths · XY projection</p><canvas width="640" height="640" style="width:100%;background:#13161b"></canvas><input style="width:100%" type="range" min="0"><p class="which"></p><p>Raw G-code lacks the verified machine and spool mapping needed for direct upload. Use the original model or a sliced Orca 3MF to print.</p>';
 d.querySelector('strong').textContent=file.name;
 let x=0,y=0,z=0,e=0,relative=false,er=false,n=0;
 const layers=new Map();let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity;
 for(let line of text.split(/\r?\n/)){
  const [op,...args]=line.split(';')[0].trim().toUpperCase().split(/\s+/);
  if(op==='M82')er=false;if(op==='M83')er=true;
  if(op==='G90')relative=false;if(op==='G91')relative=true;
  if(!['G0','G1','G00','G01','G92'].includes(op))continue;
  const a=Object.fromEntries(args.map(t=>[t[0],Number(t.slice(1))]).filter(([,v])=>Number.isFinite(v)));
  if(op==='G92'){x=a.X??x;y=a.Y??y;z=a.Z??z;e=a.E??e;continue}
  const next=(k,prev,rel)=>k==null?prev:rel?k+prev:k;
  const nx=next(a.X,x,relative),ny=next(a.Y,y,relative),ne=next(a.E,e,er);z=next(a.Z,z,relative);
  if(ne>e&&(nx!==x||ny!==y)){
   const key=z.toFixed(3);
   if(!layers.has(key))layers.set(key,[]);
   layers.get(key).push(x,y,nx,ny);
   xmin=Math.min(xmin,x,nx);xmax=Math.max(xmax,x,nx);ymin=Math.min(ymin,y,ny);ymax=Math.max(ymax,y,ny);
   if(++n>2000000)throw Error('Too many moves to preview on a phone.')
  }
  x=nx;y=ny;e=ne
 }
 if(!layers.size)throw Error('No linear extrusion moves in this file.');
 const slider=d.querySelector('input'),ctx=d.querySelector('canvas').getContext('2d'),keys=[...layers.keys()],scale=600/Math.max(xmax-xmin,ymax-ymin,.01);
 slider.max=keys.length-1;slider.value=0;
 slider.oninput=()=>{
  let key=keys[+slider.value],v=layers.get(key);
  d.querySelector('.which').textContent='Z '+key+' mm · '+(+slider.value+1)+' / '+layers.size+' heights · linear moves only';
  ctx.clearRect(0,0,640,640);ctx.beginPath();ctx.strokeStyle='#ffa464';ctx.lineWidth=2;
  for(let i=0;i<v.length;i+=4){ctx.moveTo(20+(v[i]-xmin)*scale,620-(v[i+1]-ymin)*scale);ctx.lineTo(20+(v[i+2]-xmin)*scale,620-(v[i+3]-ymin)*scale)}ctx.stroke()
 };
 d.querySelector('button').onclick=()=>d.close();d.onclose=()=>d.remove();document.body.append(d);d.showModal();slider.oninput()
}
function sendPlate(file,bytes){
 const id=crypto.randomUUID();
 for(let i=0;i<bytes.length;i+=196608){
  const chunk=bytes.subarray(i,i+196608);let raw='';
  for(let k=0;k<chunk.length;k+=8192)raw+=String.fromCharCode(...chunk.subarray(k,k+8192));
  desk.send('importPlate',{id,name:file.name,chunk:btoa(raw),done:i+chunk.length===bytes.length})
 }
}
async function openModel(file){
 if(!file)return;
 let ext=file.name.toLowerCase().split('.').pop();
 if(file.size>128000000)throw Error('This file exceeds the 128 MB mobile import limit.');
 if(ext==='3mf'){
  const bytes=new Uint8Array(await file.arrayBuffer());let sliced=false;
  unzipSync(bytes,{filter:f=>{if(/^Metadata\/plate_\d+\.gcode$/i.test(f.name))sliced=true;return false}});
  if(sliced)return sendPlate(file,bytes)
 }
 if(['gcode','gco','g','gc','gx'].includes(ext))return previewCode(file,await file.text());
 if(!['3mf','stl','obj','brutal','svg'].includes(ext)){
  desk.toast('Converting geometry…');
  const stl=await convert(file,ext);
  file=new File([stl],file.name.replace(/\.[^.]+$/,'.stl'),{type:'model/stl'});
  desk.toast('Geometry imported. Check dimensions in mm before slicing.')
 }
 desk.switchTo('design');
 const input=document.getElementById('designFile');
 for(let i=0;i<120&&(!window.designBridge||!input.onchange||document.getElementById('modelHint')?.textContent.includes('Loading the local'));i++)await new Promise(r=>setTimeout(r,100));
 if(!input.onchange)throw Error('The 3D editor is still loading. Try again.');
 await input.onchange({target:{files:[file],value:''}});
 requestAnimationFrame(()=>window.scrollTo(0,0))
}
document.addEventListener('change',e=>{
 if(e.target.id!=='designFile')return;
 e.stopImmediatePropagation();const file=e.target.files[0];e.target.value='';
 openModel(file).catch(e=>desk.toast(e.message))
},true);
document.addEventListener('click',e=>{
 if(e.target.closest('button[data-do=add]')){
  e.stopImmediatePropagation();document.getElementById('designFile').click()
 }
},true);
window.addEventListener('DOMContentLoaded',()=>{
 document.querySelectorAll('[data-do=add]').forEach(b=>b.textContent='Open file');
 document.querySelector('#designFile').removeAttribute('accept');
 chrome.webview.addEventListener('message',({data:m})=>{if(m.type==='plateOpened')window.viewPlate(m.hash)});
 const old=Element.prototype.scrollIntoView;
 Element.prototype.scrollIntoView=function(opts){if(this.parentElement?.id==='parts'&&innerWidth<=980)return;old.call(this,opts)};
});
