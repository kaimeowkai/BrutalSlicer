using System.Text.Json.Nodes;
using System.Buffers.Binary;
partial class Studio {
 // Copy the resolved model, not individual design primitives. All tools use
 // one shared pitch, including those which cover only part of a cell.
 sealed class CopyGrid(int copies,double gap,bool tower){
  public int count=>copies;
  public double spacing=>gap;
  public int cols{get;private set;}
  public int rows{get;private set;}
  public double width{get;private set;}
  public double depth{get;private set;}
  public int[] seen=new int[copies];
  public bool crowded;
  double w,d;
  public void Plan(byte[] data){
   double minX=5001,minY=5001,maxX=-5001,maxY=-5001;
   for(int k=96;k<data.Length;k+=50)for(int j=k;j<k+36;j+=12){
    double x=BitConverter.ToSingle(data,j),y=BitConverter.ToSingle(data,j+4);
    minX=Math.Min(minX,x);maxX=Math.Max(maxX,x);minY=Math.Min(minY,y);maxY=Math.Max(maxY,y);
   }
   w=maxX-minX;d=maxY-minY;double score=double.MaxValue;
   if(w<.01||d<.01)throw new Exception("The model is too small.");
   for(int c=1;c<=copies;c++){
    int r=(copies+c-1)/c;
    double sx=c*w+(c-1)*gap,sy=r*d+(r-1)*gap;
    if(sx>216||sy>216)continue;
    double cost=Math.Max(sx,sy)+.2*(sx+sy)+.5*(c*r-copies);
    if(tower&&Math.Min(sx,sy)>118)cost+=150;
    if(score<=cost)continue;
    cols=c;rows=r;width=sx;depth=sy;score=cost;
   }
   if(cols==0)throw new Exception("These copies do not fit together. Try fewer copies or a smaller gap.");
  }
  public byte[] Tile(byte[] src,CancellationToken token){
   int unit=src.Length-84;
   if((long)unit*copies>94000000)throw new Exception("Too many triangles for this many copies.");
   byte[] dest=new byte[84+unit*copies];
   BinaryPrimitives.WriteInt32LittleEndian(dest.AsSpan(80),unit/50*copies);
   for(int i=0;i<copies;i++){
    token.ThrowIfCancellationRequested();
    int start=84+i*unit;
    Array.Copy(src,84,dest,start,unit);
    double dx=(i%cols-(cols-1)*.5)*(w+gap),dy=(i/cols-(rows-1)*.5)*(d+gap);
    for(int k=start+12;k<start+unit;k+=50)for(int j=k;j<k+36;j+=12){
     BitConverter.TryWriteBytes(dest.AsSpan(j,4),(float)(BitConverter.ToSingle(dest,j)+dx));
     BitConverter.TryWriteBytes(dest.AsSpan(j+4,4),(float)(BitConverter.ToSingle(dest,j+4)+dy));
    }
   }
   return dest;
  }
  public void Track(double x,double y,double a,double b,int feature,int tool){
   // Endpoints on walls, solid fill and sparse paths establish color use
   // in each cell. Reject a possible tower collision conservatively.
   double left=110-width/2,front=110-depth/2;
   if(feature==4){
    if(Math.Max(x,a)>=left-1&&Math.Min(x,a)<=left+width+1&&Math.Max(y,b)>=front-1&&Math.Min(y,b)<=front+depth+1)crowded=true;
    return;
   }
   if(feature is not (1 or 2 or 6)||tool is <0 or >3)return;
   int c=(int)Math.Floor((a-left+gap*.5)/(w+gap)),r=(int)Math.Floor((b-front+gap*.5)/(d+gap));
   if(c<0||c>=cols||r<0||r>=rows||r*cols+c>=count)return;
   if(Math.Abs(a-left-c*(w+gap)-w/2)<=w/2+1&&Math.Abs(b-front-r*(d+gap)-d/2)<=d/2+1)seen[r*cols+c]|=1<<tool;
  }
  public void Validate(int tools){
   if(crowded)throw new Exception("The tower enters the copy area. Try fewer copies or use the full editor.");
   if(seen.Any(mask=>mask!=(1<<tools)-1))throw new Exception("A copy is missing a color path. Check detail size and spacing.");
  }
 }
 sealed partial class Paths {
  CopyGrid? layout;
 }
 async Task GroupCopies(JsonNode r){
  var n=Scalar(r["shareCount"],0);double gap=Scalar(r["shareGap"],0);
  if(n<2||n>16||n!=Math.Floor(n)||gap<4||gap>40)throw new Exception("Choose 2–16 copies and 4–40 mm spacing.");
  if(!Plate.IsAD5X(catalog.Value.Single(x=>x.Str("machine")==r.Str("machine")).Str("model"))||
      r["bodies"] is not JsonArray body||body.Count is <2 or >4)throw new Exception("Choose an AD5X design with two to four colors.");
  if((r.Str("stl").Length+(long)body.Sum(b=>b.Str("stl").Length))*n>240000000)throw new Exception("Reduce the number of copies or simplify the model.");
  bool off=r.Str("towerMode") is "off" or "inside",inside=r.Str("towerMode")=="inside";
  var token=sliceStop!.Token;var grid=new CopyGrid((int)n,gap,!off);
  Stage("Checking the layout",1,4);
  double f=Scalar(r["shareFace"],0);
  if(f!=Math.Floor(f)||f<0||f>=BedFace.labels.Length)throw new Exception("Choose a bed face.");
  int index=(int)f;
  var face=new BedFace(index);var envelope=MeshData(r);face.Rotate(envelope);
  grid.Plan(envelope);
  Stage("Slicing one copy",2,4);
  var single=await SliceRun(r,off,inside,face);
  Stage("Slicing "+n+" copies",3,4);
  var grouped=await SliceRun(r,off,inside,new BedFace(index),grid);
  Stage("Verifying colors on each copy",4,4);
  var stats=await Task.Run(()=>new[]{Paths.FaceStats(single,token),Paths.FaceStats(grouped,token,grid)},token);
  grid.Validate(body.Count);
  QueueResults(single,grouped);
  Send(new{type="gridReport",grid,index,face,stats,hashes=new[]{single.hash,grouped.hash}});
 }
}
