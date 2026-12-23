// Offline ISO 10303 faceted solids in mm. Each edge must have exactly two
// opposite uses. Emit a separate closed shell for every connected component.
type Vec=[number,number,number];
function real(n:number){
  if(!Number.isFinite(n))throw Error("Invalid STEP coordinate.");
  return n.toExponential(12).replace("e","E");
}
export function shells(buffer:ArrayBuffer){
  const v=new DataView(buffer);
  const n=v.getUint32(80,true);
  if(!n||84+n*50!==v.byteLength)throw Error("Invalid solid.");
  const points:Vec[]=[],lookup=new Map<string,number>(),faces:Vec[]=[],parents:number[]=[];
  const edges=new Map<string,number>(),seen=new Set<string>();
  function root(i:number){while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i]}return i}
  function vertex(offset:number){
    const p:Vec=[v.getFloat32(offset,true),v.getFloat32(offset+4,true),v.getFloat32(offset+8,true)];
    if(!p.every(Number.isFinite))throw Error("Invalid vertex.");
    const key=p.join(",");
    if(!lookup.has(key)){lookup.set(key,points.length);points.push(p)}
    return lookup.get(key)!;
  }
  for(let i=0;i<n;i++){
    const pos=96+i*50;
    const f:Vec=[vertex(pos),vertex(pos+12),vertex(pos+24)];
    const [a,b,c]=f.map(j=>points[j]);
    const u=b.map((x,k)=>x-a[k]),w=c.map((x,k)=>x-a[k]);
    if(Math.hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0])<1e-12)
      throw Error("Degenerate face. Check the geometry.");
    faces.push(f);parents.push(i);
    for(let k=0;k<3;k++){
      const a=f[k],b=f[(k+1)%3],key=a+":"+b,other=b+":"+a;
      if(seen.has(key))throw Error("Overlapping faces. Check the solid.");
      seen.add(key);
      const adjacent=edges.get(other);
      if(adjacent===undefined)edges.set(key,i);
      else{parents[root(adjacent)]=root(i);edges.delete(other)}
    }
  }
  if(edges.size)throw Error("Open edges. Repair the solid first.");
  const groups=new Map<number,Vec[]>();
  faces.forEach((f,i)=>{const r=root(i);if(!groups.has(r))groups.set(r,[]);groups.get(r)!.push(f)});
  for(const group of groups.values()){
    let volume=0;
    for(const f of group){
      const [a,b,c]=f.map(i=>points[i]);
      volume+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
    }
    if(!(volume>0))throw Error("Inverted shell or enclosed cavity. Use STL instead.");
  }
  return {points,groups:[...groups.values()]};
}
export function stepText(parts:{buffer:ArrayBuffer}[]){
  if(!parts.length||parts.reduce((n,p)=>n+p.buffer.byteLength,0)>5000000)
    throw Error("STEP supports up to 100,000 faces. Simplify or export STL.");
  const lines:string[]=[],add=(x:string)=>{const id="#"+(lines.length+1);lines.push(id+"="+x+";");return id};
  const app=add("APPLICATION_CONTEXT('automotive design')");
  add("APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,"+app+")");
  const pc=add("PRODUCT_CONTEXT('',"+app+",'mechanical')");
  const prod=add("PRODUCT('Workshop','Workshop','',("+pc+"))");
  const formation=add("PRODUCT_DEFINITION_FORMATION('','',"+prod+")");
  const ctx=add("PRODUCT_DEFINITION_CONTEXT('part definition',"+app+",'design')");
  const def=add("PRODUCT_DEFINITION('design','',"+formation+","+ctx+")");
  const shape=add("PRODUCT_DEFINITION_SHAPE('','',"+def+")");
  const mm=add("(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))");
  const rad=add("(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))");
  const sr=add("(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())");
  const tol=add("UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-6),"+mm+",'distance_accuracy_value','')");
  const context=add("(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT(("+tol+")) GLOBAL_UNIT_ASSIGNED_CONTEXT(("+[mm,rad,sr]+")) REPRESENTATION_CONTEXT('','3D'))");
  const solids:string[]=[];
  for(const part of parts){
    const {points,groups}=shells(part.buffer);
    const refs=points.map(p=>add("CARTESIAN_POINT('',("+p.map(real)+"))"));
    for(const group of groups){
      const faces=group.map(f=>{
        const loop=add("POLY_LOOP('',("+f.map(i=>refs[i])+"))");
        const bound=add("FACE_OUTER_BOUND('',"+loop+",.T.)");
        const [a,b,c]=f.map(i=>points[i]);
        const x=b.map((v,i)=>v-a[i]),y=c.map((v,i)=>v-a[i]);
        const z=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
        const dir=(d:number[])=>add("DIRECTION('',("+d.map(v=>real(v/Math.hypot(...d)))+"))");
        const axis=add("AXIS2_PLACEMENT_3D('',"+refs[f[0]]+","+dir(z)+","+dir(x)+")");
        const plane=add("PLANE('',"+axis+")");
        return add("FACE_SURFACE('',("+bound+"),"+plane+",.T.)");
      });
      const shell=add("CLOSED_SHELL('',("+faces+"))");
      solids.push(add("FACETED_BREP('',"+shell+")"));
    }
  }
  const rep=add("FACETED_BREP_SHAPE_REPRESENTATION('',("+solids+"),"+context+")");
  add("SHAPE_DEFINITION_REPRESENTATION("+shape+","+rep+")");
  return "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Faceted solids'),'2;1');\nFILE_NAME('Workshop.step','"+new Date().toISOString().slice(0,19)+"',(''),(''),'Brutal Slicer','Workshop','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n"+lines.join("\n")+"\nENDSEC;\nEND-ISO-10303-21;\n";
}
