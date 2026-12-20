using System.Globalization;
using System.IO.Compression;
using System.Numerics;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

// Geometry-only 3MF reader. No extraction, remote references, printer scripts,
// command streams, post-processing instructions or executable attachments.
sealed class ModelReader {
 readonly Dictionary<string,ZipArchiveEntry> entries=new(StringComparer.OrdinalIgnoreCase);
 readonly Dictionary<string,Document> docs=new(StringComparer.OrdinalIgnoreCase);
 readonly Dictionary<string,XElement> settings=[];
 readonly Dictionary<(string id,int sequence),int> plates=[];
 readonly Dictionary<int,string> plateNames=[];
 readonly Dictionary<int,(int channel,int tool,string nozzle)> plan=[];
 readonly List<Imported> parts=[];
 readonly HashSet<string> warnings=[];
 readonly List<string> palette=[];
 int triangles,walks;
 long xmlLeft=85000000;
 public sealed record Imported(string name,int plate,string color,int channel,int head,string nozzle,bool cut,int faces,float[] low,float[] high,string data);
 public sealed record Result(List<Imported> parts,Dictionary<int,string> plates,HashSet<string> warnings);
 sealed record Document(string path,XElement root,float unit,Dictionary<string,XElement> objects,Dictionary<string,string[]> colors);
 static IEnumerable<XElement> Elements(XElement? p,string local)=>p?.Elements().Where(t=>t.Name.LocalName==local)??Enumerable.Empty<XElement>();
 static XElement? Child(XElement? p,string local)=>Elements(p,local).FirstOrDefault();
 static string Attribute(XElement? p,string name)=>p?.Attributes().FirstOrDefault(a=>a.Name.LocalName==name)?.Value??"";
 static string Meta(XElement? p,string key)=>Attribute(Elements(p,"metadata").FirstOrDefault(t=>Attribute(t,"key")==key),"value");
 static int Int(string s,int fallback=-1)=>int.TryParse(s,NumberStyles.None,CultureInfo.InvariantCulture,out int v)?v:fallback;
 static float Real(string s)=>float.TryParse(s,NumberStyles.Float,CultureInfo.InvariantCulture,out float n)&&float.IsFinite(n)&&MathF.Abs(n)<1e8f?n:throw new InvalidDataException("Invalid model coordinate.");
 static string Hex(string s)=>Regex.IsMatch(s,"^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$")?s[..7]:"";
 static string Name(string value,string fallback){
  if(string.IsNullOrWhiteSpace(value))value=fallback;
  value=value.Replace('\\','/').Split('/').Last().Trim();
  return value[..Math.Min(70,value.Length)];
 }
 static string PackagePath(string name,string? relative=null){
  var s=Uri.UnescapeDataString(name.Replace('\\','/'));
  if(s.Contains(':')||s.Contains('\0')||s.StartsWith("//"))throw new InvalidDataException("External model references cannot be imported.");
  if(!s.StartsWith('/')&&relative!=null)s=relative[..(relative.LastIndexOf('/')+1)]+s;
  var segs=new List<string>();
  foreach(var segment in s.Split('/')){
   if(segment==""||segment==".")continue;
   if(segment==".."){
    if(segs.Count==0)throw new InvalidDataException("Invalid model reference.");
    segs.RemoveAt(segs.Count-1);
   }else segs.Add(segment);
  }
  return string.Join('/',segs);
 }
 XElement Xml(string name,long max){
  if(!entries.TryGetValue(name,out var file)||file.Length<3||file.Length>max||file.Length>xmlLeft)throw new InvalidDataException("Missing or oversized 3MF component.");
  xmlLeft-=file.Length;
  using var stream=file.Open();
  using var reader=XmlReader.Create(stream,new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=max,IgnoreComments=true,IgnoreWhitespace=true});
  return XElement.Load(reader);
 }
 Document Load(string path){
  if(docs.TryGetValue(path,out var cached))return cached;
  if(docs.Count>=250||!path.EndsWith(".model",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("Unsupported model package.");
  var root=Xml(path,80000000);
  if(root.Name.LocalName!="model")throw new InvalidDataException("Missing 3MF model.");
  float unit=Attribute(root,"unit").ToLowerInvariant() switch{
   "" or "millimeter"=>1,"micron"=>.001f,"centimeter"=>10,"meter"=>1000,"inch"=>25.4f,"foot"=>304.8f,
   _=>throw new InvalidDataException("Unsupported model units.")
  };
  var resources=Child(root,"resources");
  var objects=Elements(resources,"object").ToDictionary(o=>Attribute(o,"id"));
  var colors=new Dictionary<string,string[]>();
  foreach(var table in Elements(resources,"basematerials").Concat(Elements(resources,"colorgroup"))){
   colors[Attribute(table,"id")]=table.Elements().Select(c=>Hex((string?)c.Attribute("displaycolor")??Attribute(c,"color"))).ToArray();
  }
  return docs[path]=new Document(path,root,unit,objects,colors);
 }
 static Matrix4x4 Matrix(XElement e){
  var value=Attribute(e,"transform");if(value.Length==0)return Matrix4x4.Identity;
  var n=value.Split((char[]?)null,StringSplitOptions.RemoveEmptyEntries).Select(Real).ToArray();
  if(n.Length!=12)throw new InvalidDataException("Invalid 3MF transformation.");
  var m=new Matrix4x4(n[0],n[1],n[2],0,n[3],n[4],n[5],0,n[6],n[7],n[8],0,n[9],n[10],n[11],1);
  if(!Matrix4x4.Invert(m,out _))throw new InvalidDataException("A part has a zero scale.");
  return m;
 }
 void ReadMetadata(){
  const string cfg="Metadata/model_settings.config",prefs="Metadata/project_settings.config",tools="Metadata/ToolPlan.csv";
  if(entries.ContainsKey(cfg)){
   var xml=Xml(cfg,8000000);
   foreach(var o in Elements(xml,"object"))settings[Attribute(o,"id")]=o;
   foreach(var plate in Elements(xml,"plate")){
    var id=Int(Meta(plate,"plater_id"),plateNames.Count+1);
    if(id<1||id>10000)continue;
    plateNames[id]=Name(Meta(plate,"plater_name"),"Plate "+id);
    foreach(var item in Elements(plate,"model_instance"))plates[(Meta(item,"object_id"),Int(Meta(item,"instance_id"),0))]=id;
   }
  }
  if(entries.TryGetValue(prefs,out var js)&&js.Length<=5000000){
   try{
    using var stream=js.Open();
    if(JsonNode.Parse(stream)?["filament_colour"] is JsonArray colors)
     foreach(var c in colors.Take(64))palette.Add(Hex(c?.ToString()??""));
   }catch(System.Text.Json.JsonException){warnings.Add("The filament palette could not be read.");}
  }
  if(entries.TryGetValue(tools,out var csv)&&csv.Length<=12000){
   using var reader=new StreamReader(csv.Open());
   while(reader.ReadLine() is string line){
    var p=line.Split(',');if(p.Length!=5)continue;
    int k=Int(p[0]),n=Int(p[1]),h=Int(p[3]);
    if(k is >=1 and <=24&&n is >=1 and <=24&&h is >=1 and <=24&&p[4] is "0.2" or "0.25" or "0.3" or "0.4" or "0.5" or "0.6" or "0.8" or "1")plan[k]=(n,h,p[4]);
   }
  }
  if(entries.Keys.Any(k=>k.EndsWith(".gcode",StringComparison.OrdinalIgnoreCase)))warnings.Add("Embedded toolpaths are ignored. Slice the imported geometry again.");
 }
 void Walk(Document parent,XElement link,Matrix4x4 outer,string top,int plate,int depth,int inherited){
  if(depth>28||++walks>4000)throw new InvalidDataException("The 3MF component tree is too deep or contains a cycle.");
  string id=Attribute(link,"objectid"),path=Attribute(link,"path");
  var doc=path==""?parent:Load(PackagePath(path,parent.path));
  if(doc.unit!=parent.unit)throw new InvalidDataException("Mixed model units within one assembly are unsupported.");
  if(!doc.objects.TryGetValue(id,out var obj))throw new InvalidDataException("Missing 3MF object "+id[..Math.Min(id.Length,20)]+".");
  if(Attribute(link,"printable") is "0" or "false"){warnings.Add("Non-printable objects were skipped.");return;}
  var source=settings.GetValueOrDefault(top);
  var info=Elements(source,"part").FirstOrDefault(p=>Attribute(p,"id")==id);
  var kind=Attribute(info,"subtype").ToLowerInvariant();
  if(kind is not ("" or "normal_part" or "model_part" or "negative_part")||Attribute(obj,"type") is "support" or "solidsupport" or "surface"){
   warnings.Add("Support geometry, blockers and modifiers were skipped. Check support settings before slicing.");return;
  }
  var world=Matrix(link)*outer;
  int channel=Int(Meta(info,"extruder"),inherited);
  if(channel<=0)channel=inherited;
  if(Child(obj,"components") is XElement assembly){
   foreach(var child in Elements(assembly,"component"))Walk(doc,child,world,top,plate,depth+1,channel);
   return;
  }
  var mesh=Child(obj,"mesh")??throw new InvalidDataException("This object has no triangle mesh.");
  if(parts.Count>=200)throw new InvalidDataException("Import at most 200 mesh instances at a time.");
  var vertices=Elements(Child(mesh,"vertices"),"vertex").Take(1400001).Select(v=>Vector3.Transform(new Vector3(Real(Attribute(v,"x")),Real(Attribute(v,"y")),Real(Attribute(v,"z"))),world)).ToArray();
  if(vertices.Length>1400000)throw new InvalidDataException("This mesh has too many vertices.");
  var faces=Elements(Child(mesh,"triangles"),"triangle").ToArray();
  if(faces.Length==0||(triangles+=faces.Length)>700000)throw new InvalidDataException("Use a 3MF with 1 to 700,000 triangles after instancing.");
  bool mirror=world.GetDeterminant()<0;
  var lo=new Vector3(float.MaxValue);var hi=new Vector3(float.MinValue);
  var data=new float[faces.Length*9];int pos=0;
  void Add(string index){
   int j=Int(index);if(j<0||j>=vertices.Length)throw new InvalidDataException("A triangle references a missing vertex.");
   var v=vertices[j];lo=Vector3.Min(lo,v);hi=Vector3.Max(hi,v);
   data[pos++]=v.X;data[pos++]=v.Y;data[pos++]=v.Z;
  }
  string pid=Attribute(obj,"pid");int material=Int(Attribute(obj,"pindex"),-1);
  foreach(var t in faces){
   Add(Attribute(t,"v1"));Add(Attribute(t,mirror?"v3":"v2"));Add(Attribute(t,mirror?"v2":"v3"));
   if(t.Attribute("paint_color")!=null||t.Attribute("paint_supports")!=null||t.Attribute("paint_seam")!=null)warnings.Add("Vendor triangle painting is not editable here. Only whole-part colors were imported.");
   var p=Attribute(t,"pid");if(p=="")p=pid;
   var p1=Int(Attribute(t,"p1"),material);
   if(pid=="")pid=p;if(material<0)material=p1;
   if(p!=pid||p1!=material||Int(Attribute(t,"p2"),p1)!=p1||Int(Attribute(t,"p3"),p1)!=p1)warnings.Add("A mesh has mixed face colors. Its first base material was used.");
  }
  var size=hi-lo;
  if(!float.IsFinite(lo.LengthSquared()+hi.LengthSquared())||Math.Min(size.X,Math.Min(size.Y,size.Z))<.01||Math.Max(size.X,Math.Max(size.Y,size.Z))>5000)
   throw new InvalidDataException("Every part must have a nonzero printable volume within 5000 mm.");
  for(int i=0;i<data.Length;i+=3){
   data[i]=(data[i]-lo.X)/size.X-.5f;data[i+1]=(data[i+1]-lo.Y)/size.Y-.5f;data[i+2]=(data[i+2]-lo.Z)/size.Z-.5f;
  }
  string color=channel>0&&channel<=palette.Count?palette[channel-1]:"";
  if(doc.colors.TryGetValue(pid,out var colors)&&material>=0&&material<colors.Length&&colors[material]!="")color=colors[material];
  int head=1;string nozzle="";
  if(plan.TryGetValue(material+1,out var requested)){channel=requested.channel;head=requested.tool;nozzle=requested.nozzle;}
  bool cut=kind=="negative_part";
  if(cut)warnings.Add("Negative parts cut all overlapping solids in this workspace.");
  var title=Name(Meta(info,"name"),Name(Attribute(obj,"name"),Name(Meta(source,"name"),"Part "+(parts.Count+1))));
  parts.Add(new Imported(title,plate,color,channel,head,nozzle,cut,faces.Length,[lo.X,lo.Y,lo.Z],[hi.X,hi.Y,hi.Z],Convert.ToBase64String(MemoryMarshal.AsBytes(data.AsSpan()))));
 }
 public Result Read(Stream stream){
  using var zip=new ZipArchive(stream,ZipArchiveMode.Read,true);
  if(zip.Entries.Count>4500)throw new InvalidDataException("Too many files in 3MF.");
  foreach(var entry in zip.Entries){
   if(entry.Name=="")continue;
   string key=PackagePath(entry.FullName);
   if(!entries.TryAdd(key,entry))throw new InvalidDataException("Ambiguous entries in 3MF.");
  }
  string main="3D/3dmodel.model";
  if(entries.ContainsKey("_rels/.rels")){
   var rel=Elements(Xml("_rels/.rels",1000000),"Relationship").FirstOrDefault(t=>Attribute(t,"Type").EndsWith("/3dmodel",StringComparison.Ordinal));
   if(rel!=null)main=PackagePath(Attribute(rel,"Target"));
  }
  ReadMetadata();var doc=Load(main);
  var indices=new Dictionary<string,int>();
  foreach(var link in Elements(Child(doc.root,"build"),"item")){
   string top=Attribute(link,"objectid");
   int index=indices.GetValueOrDefault(top);indices[top]=index+1;
   int plate=plates.GetValueOrDefault((top,index),plates.Count>0?0:1);
   if(!plateNames.ContainsKey(plate))plateNames[plate]=plate==0?"Unassigned":"Plate "+plate;
   Walk(doc,link,Matrix4x4.CreateScale(doc.unit),top,plate,0,Int(Meta(settings.GetValueOrDefault(top),"extruder")));
  }
  if(!parts.Any(p=>!p.cut))throw new InvalidDataException("No printable mesh found. Open a model 3MF with build items.");
  return new(parts,plateNames,warnings);
 }
}
