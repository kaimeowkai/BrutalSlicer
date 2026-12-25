using System.Diagnostics;
using System.Text.Json.Nodes;

partial class Studio {
 // Let Orca clip tree feet against the offset first-layer outline before
 // it generates paths. Never edit extrusion moves in a sliced file.
 // The library uses the same preset. Keep support activation separate.
 static readonly Lazy<JsonObject> EasyTrees=new(()=>{
  using var source=typeof(Studio).Assembly.GetManifestResourceStream("EasyTrees.json")!;
  return JsonNode.Parse(source)!.AsObject();
 });
 // Support geometry is independent of the filament's temperature/flow preset.
 static bool QuickTrees(JsonNode? project,bool selected)=>
  selected && Plate.IsAD5X(project.Str("printer_model")) && project.Yes("enable_support")
  && Scalar(project?["nozzle_diameter"],0)==.4;
 static void ContourTrees(ProcessStartInfo engine, bool manual=false){
  foreach(var (key,node) in EasyTrees.Value){
   string value=key=="support_type" && manual ? "tree(manual)" : node!.ToString();
   engine.ArgumentList.Add("--"+key.Replace('_','-')+"="+value);
  }
 }

 static void CheckQuickTrees(string path,bool manual){
  using var zip=System.IO.Compression.ZipFile.OpenRead(path);
  using var stream=zip.GetEntry("Metadata/project_settings.config")?.Open()
   ??throw new InvalidDataException("Missing support settings in sliced project.");
  var settings=JsonNode.Parse(stream)!.AsObject();
  foreach(var (key,value) in EasyTrees.Value){
   string expected=manual&&key=="support_type"?"tree(manual)":value!.ToString();
   if(!settings.Yes("enable_support")||First(settings[key])!=expected)
    throw new InvalidDataException($"Easy-release setting {key} was not applied. Slice held outside the queue.");
  }
 }

 // Work in mm before the preview's quantization. The distance between two
 // deposited lines is their segment distance less their two half-widths.
 internal sealed class Footprint {
  internal enum Kind { Other, Part, Brim, Support }
  internal readonly record struct Point(double X,double Y){
   public static Point operator -(Point a,Point b)=>new(a.X-b.X,a.Y-b.Y);
   public static Point operator +(Point a,Point b)=>new(a.X+b.X,a.Y+b.Y);
   public static Point operator *(Point a,double k)=>new(a.X*k,a.Y*k);
   public double Dot(Point v)=>X*v.X+Y*v.Y;
   public double Cross(Point v)=>X*v.Y-Y*v.X;
  }
  internal readonly record struct Stroke(Point A,Point B,double R,Kind Type){
   public Point Near(Point p){
    var v=B-A;
    return A+v*Math.Clamp((p-A).Dot(v)/Math.Max(1e-20,v.Dot(v)),0,1);
   }
   public bool In(double x,double y,double r)=>Math.Min(A.X,B.X)<=x+r+R&&Math.Max(A.X,B.X)>=x-r-R&&Math.Min(A.Y,B.Y)<=y+r+R&&Math.Max(A.Y,B.Y)>=y-r-R;
   public double Gap(Stroke other,out Point near){
    var v=B-A;var u=other.B-other.A;var ab=other.A-A;var det=v.Cross(u);
    if(Math.Abs(det)>1e-12&&ab.Cross(u)/det is >=0 and <=1&&ab.Cross(v)/det is >=0 and <=1){
     near=A+v*(ab.Cross(u)/det);return -R-other.R;
    }
    double best=double.PositiveInfinity;Point where=default;
    void Test(Point a,Point b){
     var d=a-b;double sq=d.Dot(d);
     if(sq<best){best=sq;where=(a+b)*.5;}
    }
    Test(A,other.Near(A));Test(B,other.Near(B));
    Test(other.A,Near(other.A));Test(other.B,Near(other.B));
    near=where;return Math.Sqrt(best)-R-other.R;
   }
  }
  readonly List<Stroke> first=[];
  bool limited;
  public Kind type;
  public void Add(double x,double y,double a,double b,double width){
   if(type==Kind.Other)return;
   if(first.Count>=120000){limited=true;return;}
   first.Add(new(new(x,y),new(a,b),width*.5,type));
  }
  public record Report(bool limited,double? gap,double? brim,double x,double y,double[][] lines);
  public Report? Measure(CancellationToken token){
   Report Incomplete()=>new(true,null,null,0,0,[]);
   if(limited)return Incomplete();
   if(!first.Any(s=>s.Type==Kind.Support)||!first.Any(s=>s.Type==Kind.Part))return null;
   var cells=new Dictionary<(int,int),List<int>>();
   static int Cell(double x)=>(int)Math.Floor(x/4);
   int budget=8000000;
   double gap=double.PositiveInfinity,brim=double.PositiveInfinity;
   Point center=default;
   var seen=new int[first.Count];
   for(int i=0;i<first.Count;i++){
    token.ThrowIfCancellationRequested();
    var s=first[i];if(s.Type==Kind.Support)continue;
    for(int x=Cell(Math.Min(s.A.X,s.B.X)-s.R);x<=Cell(Math.Max(s.A.X,s.B.X)+s.R);x++)
     for(int y=Cell(Math.Min(s.A.Y,s.B.Y)-s.R);y<=Cell(Math.Max(s.A.Y,s.B.Y)+s.R);y++){
      if(--budget<7000000)return Incomplete();
      if(!cells.TryGetValue((x,y),out var list))cells[(x,y)]=list=[];
      list.Add(i);
     }
   }
   // A 2 mm search radius bounds work on large plates. A null distance
   // means no deposit of that kind was found within the search radius.
   for(int i=0;i<first.Count;i++){
    var s=first[i];if(s.Type!=Kind.Support)continue;
    token.ThrowIfCancellationRequested();
    double r=2+s.R;
    for(int x=Cell(Math.Min(s.A.X,s.B.X)-r);x<=Cell(Math.Max(s.A.X,s.B.X)+r);x++)
     for(int y=Cell(Math.Min(s.A.Y,s.B.Y)-r);y<=Cell(Math.Max(s.A.Y,s.B.Y)+r);y++){
      if(--budget<0)return Incomplete();
      if(!cells.TryGetValue((x,y),out var list))continue;
      foreach(int j in list){
       if(--budget<0)return Incomplete();
       if(seen[j]==i+1)continue;
       seen[j]=i+1;
       var t=first[j];double d=s.Gap(t,out var at);
       if(t.Type==Kind.Brim){brim=Math.Min(brim,d);continue;}
       if(d<gap){gap=d;center=at;}
      }
     }
   }
   var detail=gap<=2?first.Where(s=>s.In(center.X,center.Y,4)).Take(3001)
    .Select(s=>new double[]{s.A.X,s.A.Y,s.B.X,s.B.Y,s.R*2,(int)s.Type}).ToArray():[];
   return new(false,gap<=2?gap:null,brim<=2?brim:null,center.X,center.Y,detail.Length>3000?[]:detail);
  }
 }
}
