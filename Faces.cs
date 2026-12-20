using System.Text.Json.Nodes;

partial class Studio {
 // Each row is a signed permutation with determinant +1. Rotate the whole
 // model, every channel and the triangle normals with the same transform.
 sealed class BedFace(int index){
  static readonly int[][] axes=[[1,2,3],[1,-2,-3],[-3,2,1],[3,2,-1],[1,-3,2],[1,3,-2]];
  public static readonly string[] labels=["Bottom","Top","Left","Right","Front","Back"];
  public string label=>labels[index];
  public double contact{get;private set;}
  public double steep{get;private set;}
  public double[] size{get;private set;}=[];
  public void Rotate(byte[] stl){
   if(index==0)return;
   var map=axes[index];
   Span<float> point=stackalloc float[3];
   for(int k=84;k<stl.Length;k+=50)for(int j=k;j<k+48;j+=12){
    for(int n=0;n<3;n++)point[n]=BitConverter.ToSingle(stl,j+4*n);
    for(int n=0;n<3;n++){
     float value=Math.Sign(map[n])*point[Math.Abs(map[n])-1];
     BitConverter.TryWriteBytes(stl.AsSpan(j+4*n,4),value);
    }
   }
  }
  public void Measure(byte[] stl,double[] lo,double[] hi){
   // Use the exterior, never count contact faces inside a color assembly.
   // This is projected area, not a prediction of adhesion or support volume.
   size=hi.Zip(lo,(a,b)=>a-b).ToArray();
   double At(int n)=>BitConverter.ToSingle(stl,n);
   for(int k=96;k<stl.Length;k+=50){
    double x=At(k),y=At(k+4),z=At(k+8);
    double a=At(k+12)-x,b=At(k+16)-y,c=At(k+20)-z;
    double d=At(k+24)-x,e=At(k+28)-y,f=At(k+32)-z;
    double u=b*f-c*e,v=c*d-a*f,w=a*e-b*d;
    if(w>=0)continue;
    if(z+Math.Max(0,Math.Max(c,f))<=lo[2]+.001)contact-=w*.5;
    else if(w*w>=u*u+v*v)steep-=w*.5;
   }
  }
 }
 sealed partial class Paths {
  public static void CheckSingle(Plate p,JsonNode request,CancellationToken token){
   if(!p.direct||p.tools.Length!=1||request["bodies"] is not JsonArray a||a.Count!=1||
      !p.tools[0].color.Equals(Colour(a[0]),StringComparison.OrdinalIgnoreCase))
    throw new Exception("The single-color slice does not match the assigned color.");
   using var ix=new Paths(p,0){summaryOnly=true};
   ix.Index(p,token,_=>{});
   if(ix.changes!=0||ix.usedByTool.Count(x=>x>.00001)!=1||ix.towerByTool.Sum()>.00001)
    throw new Exception("Could not confirm a single-color print without a tower or in-print tool changes.");
  }
  public static object FaceStats(Plate p,CancellationToken token,CopyGrid? grid=null){
   using var ix=new Paths(p,0){summaryOnly=true,layout=grid};
   ix.Index(p,token,_=>{});
   if(ix.changes<p.tools.Length-1||p.tools.Any(t=>t.id<0||t.id>=64||ix.usedByTool[t.id]<.0001))
    throw new Exception("A channel has no printable paths in this orientation.");
   double tower=Enumerable.Range(0,64).Sum(i=>ix.towerByTool[i]*ix.mm2[i]*ix.density[i]/1000);
   return new{ix.changes,ix.steps,tower,loads=ix.loads.Take(p.tools.Length).ToArray(),first=ix.swaps[0].from,last=ix.tool,
    order=ix.swaps.Take(64).Select(s=>s.to).Prepend(ix.swaps[0].from).ToArray()};
  }
 }
 async Task CompareFaces(JsonNode r){
  if(!Plate.IsAD5X(catalog.Value.Single(x=>x.Str("machine")==r.Str("machine")).Str("model"))||
     r["bodies"] is not JsonArray body||body.Count is <2 or >4)
    throw new Exception("Choose a multicolor AD5X plate.");
  var token=sliceStop!.Token;
  var rows=new List<object>();var jobs=new List<Plate>();
  string mode=r.Str("towerMode");
  for(int n=0;n<BedFace.labels.Length;n++){
   var face=new BedFace(n);
   Stage("Slicing with "+face.label.ToLowerInvariant()+" face down",n+1,BedFace.labels.Length);
   try{
    var result=await SliceRun(r,mode is "off" or "inside",mode=="inside",face);
    var stats=await Task.Run(()=>Paths.FaceStats(result,token),token);
    jobs.Add(result);
    rows.Add(new{n,face,result.hash,stats});
   }catch(Exception ex)when(ex is not (OperationCanceledException or OutOfMemoryException or IOException)){
    rows.Add(new{n,face,error=Explain(ex)});
   }
  }
  token.ThrowIfCancellationRequested();
  if(jobs.Count>0)QueueResults(jobs.ToArray());
  Send(new{type="faceReport",rows,mode,channels=body.Select(b=>b.Str("number")).ToArray(),name=r.Str("name")});
 }
}

