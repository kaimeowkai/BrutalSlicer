import fs from 'node:fs';
import init from './local-manifold.mjs';
const engine=await init({wasmBinary:fs.readFileSync('node_modules/manifold-3d/manifold.wasm')});engine.setup();
const {Manifold:M}=engine;
const data=fs.readFileSync('pair.stl');
function piece(right){
 const verts=[];
 for(let i=96;i<data.length;i+=50){
  if((data.readFloatLE(i)>110)!==right)continue;
  for(let o=0;o<36;o+=4)verts.push(data.readFloatLE(i+o));
 }
 const mesh=new engine.Mesh({numProp:3,vertProperties:new Float32Array(verts),triVerts:Uint32Array.from({length:verts.length/3},(_,i)=>i)});
 mesh.merge(); const part=M.ofMesh(mesh);
 console.log(right?'Screw':'Nut',part.status(),part.numTri(),part.volume());
 return part.translate([right?-126:-94,-110,0])
}
const nut=piece(false),bolt=piece(true);
for(let ang=0;ang<=360;ang+=30){
 const obj=bolt.rotate([0,0,ang]).translate([0,0,-7.8+2*ang/360]);
 const v=M.intersection([obj,nut]).volume();
 console.log(ang,v);
 if(Math.abs(v)>.00001)throw Error('Collision')
}
console.log("Without advancing half a turn, overlap in cubic mm",M.intersection([bolt.rotate([0,0,180]).translate([0,0,-7.8]),nut]).volume())
