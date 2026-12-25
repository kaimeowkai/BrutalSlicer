using System.IO.Compression;
using System.Xml.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Globalization;

record Tool(int id,string type,string color,double grams,int group=-1,int extruder=-1,double diameter=0,string preset="",double temperature=0,double flow=0,double speed=0,double kg=-1);
record Plate(string path,string hash,string name,string image,string nozzle,string weight,string time,Tool[] tools,string[] warnings,string machine,double[][] area,double height){
 public static bool IsAD5X(string m)=>m.Trim().Equals("Flashforge AD5X",StringComparison.OrdinalIgnoreCase)||m.Trim().Equals("AD5X",StringComparison.OrdinalIgnoreCase);
 public bool direct=>IsAD5X(machine);
 public static double[][] Area(JsonNode? j){
  var pts=j?["printable_area"] is JsonArray arr?arr.Select(o=>o?.ToString()??"").ToArray():j.Str("printable_area").Split(',');
  if(pts.Length is <3 or >1024)throw new Exception("Missing printable area. Re-export the project with its printer preset.");
  return pts.Select(t=>{
   var q=t.Split('x');
   if(q.Length!=2)throw new Exception("Invalid printer bed shape.");
   return q.Select(t=>double.TryParse(t,NumberStyles.Float,CultureInfo.InvariantCulture,out double v)&&double.IsFinite(v)&&Math.Abs(v)<=5000?v:throw new Exception("Invalid bed limits.")).ToArray();
  }).ToArray();
 }
 public static Plate Load(string path){
  using var f=File.OpenRead(path);using var z=new ZipArchive(f,ZipArchiveMode.Read,true);
  ZipArchiveEntry Entry(string key,long max){
   var e=z.GetEntry("Metadata/"+key);
   if(e==null||e.Length>max)throw new Exception("Missing or oversized "+key+". Export a sliced plate from OrcaSlicer.");
   return e;
  }
  byte[] Data(string key,int max=5000000){using var m=new MemoryStream();using var s=Entry(key,max).Open();s.CopyTo(m);return m.ToArray();}
  string Read(string key)=>Encoding.UTF8.GetString(Data(key));
  if(z.Entries.Count(e=>e.Name.EndsWith(".gcode",StringComparison.OrdinalIgnoreCase))!=1)throw new Exception("Choose one sliced 3MF plate. Open unsliced projects in OrcaSlicer first.");
  var j=JsonNode.Parse(Read("project_settings.config"));
  string model=j.Str("printer_model");
  if(string.IsNullOrWhiteSpace(model))throw new Exception("Missing printer model.");
  var area=Area(j);bool isAD5X=IsAD5X(model);
  if(isAD5X&&(area.Length!=4||area.Any(a=>a.Any(x=>x!=0&&x!=220))||area.Select(a=>(a[0],a[1])).Distinct().Count()!=4))throw new Exception("AD5X bed mismatch. Verify the machine profile.");
  var xml=XDocument.Parse(Read("slice_info.config"));var p=xml.Descendants("plate").Single();
  string Meta(string k)=>p.Elements("metadata").FirstOrDefault(x=>(string?)x.Attribute("key")==k)?.Attribute("value")?.Value??"";
  if(Meta("outside")=="true")throw new Exception("The plate has objects outside the build area.");
  var gcode=Entry("plate_"+Meta("index")+".gcode",2000000000);
  using(var g=gcode.Open()){
   if(!Convert.ToHexString(MD5.HashData(g)).Equals(Read(gcode.Name+".md5").Trim(),StringComparison.OrdinalIgnoreCase))throw new Exception("G-code checksum failed. Slice again.");
  }
  int Group(XElement e)=>int.TryParse((string?)e.Attribute("group_id"),out var g)&&g>=0&&g<64?g:-1;
  int Extruder(XElement e)=>int.TryParse((string?)p.Elements("nozzle").FirstOrDefault(n=>(string?)n.Attribute("id")==Group(e).ToString())?.Attribute("extruder_id"),out var id)&&id>0&&id<=64?id:-1;
  string Value(XElement e,string key){
   var id=(int)e.Attribute("id")!-1;
   if(j?[key] is not JsonArray arr)return "";
   var slots=Studio.ValuesForChannel(j,key,id);
   if(slots.Length==0)return "";
   if(slots.Length>1&&j?["filament_extruder_variant"] is JsonArray variants&&variants.Count==arr.Count){
    var extruder=Extruder(e)-1;
    string drive=j["extruder_type"] is JsonArray types&&extruder>=0&&extruder<types.Count?types[extruder]?.ToString()??"":"";
    string variant=(drive+" "+((string?)e.Attribute("volume_type")??"Standard")).Trim();
    foreach(var pos in slots)if(variants[pos]?.ToString()==variant)return arr[pos]?.ToString()??"";
    if(slots.Select(index=>arr[index]?.ToString()).Distinct().Count()>1)return "";
   }
   return arr[slots[0]]?.ToString()??"";
  }
  double Numeric(XElement e,string key)=>double.TryParse(Value(e,key),NumberStyles.Float,CultureInfo.InvariantCulture,out var n)&&double.IsFinite(n)?n:0;
  var tools=p.Elements("filament").Select(e=>new Tool((int)e.Attribute("id")!-1,(string?)e.Attribute("type")??"",(string?)e.Attribute("color")??"",(double?)e.Attribute("used_g")??0,Group(e),Extruder(e),double.TryParse((string?)e.Attribute("nozzle_diameter"),NumberStyles.Float,CultureInfo.InvariantCulture,out var dia)&&dia>0&&dia<=5?dia:0,Value(e,"filament_settings_id"),Numeric(e,"nozzle_temperature"),Numeric(e,"filament_flow_ratio"),Numeric(e,"filament_max_volumetric_speed"),double.TryParse(Value(e,"filament_cost"),NumberStyles.Float,CultureInfo.InvariantCulture,out var kg)&&kg>=0&&kg<=100000?kg:-1)).Where(t=>double.IsFinite(t.grams)&&t.grams>0).ToArray();
  if(tools.Length<1||tools.Length>(isAD5X?4:64)||tools.Any(t=>t.id<0||t.id>=(isAD5X?4:64)||string.IsNullOrEmpty(t.type))||tools.Select(t=>t.id).Distinct().Count()!=tools.Length)throw new Exception("Invalid or missing tool assignments. Re-export the plate.");
  var warnings=p.Elements("warning").Select(e=>((string?)e.Attribute("msg")??"Review warnings in OrcaSlicer").Replace('_',' ')).ToArray();
  if(isAD5X&&Studio.FrontStart(j.Str("machine_start_gcode"))!=j.Str("machine_start_gcode"))
   warnings=[..warnings,"Older purge line location. Use Quick Slice on the original project to move the line to the front."];
  if(isAD5X&&tools.Length>1&&j.Str("enable_prime_tower")=="0")warnings=[..warnings,"No prime tower. IFS still purges. Check color bleed and underextrusion on a test print first."];
  if(path.StartsWith(Path.Combine(AppContext.BaseDirectory,"Local","Slices")+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)&&File.Exists(path+".log")){
   warnings=warnings.Concat(File.ReadLines(path+".log").Where(l=>l.Contains("warning:",StringComparison.OrdinalIgnoreCase)).Take(8)).ToArray();
  }
  string image="";if(z.GetEntry("Metadata/plate_"+Meta("index")+".png")!=null)image="data:image/png;base64,"+Convert.ToBase64String(Data("plate_"+Meta("index")+".png"));
  f.Position=0;var hash=Convert.ToHexString(SHA256.HashData(f));
  return new(path,hash,Path.GetFileNameWithoutExtension(path).Replace(".gcode",""),image,Meta("nozzle_diameters"),Meta("weight"),Meta("prediction"),tools,warnings,model,area,double.TryParse(j.Str("printable_height"),NumberStyles.Float,CultureInfo.InvariantCulture,out double ph)&&ph>0&&ph<=5000?ph:5000);
 }
 public object[] Map(JsonNode detail,int[] ids){
  if(!direct)throw new Exception("Only AD5X jobs can map to an AD5X.");
  if(ids.Length!=tools.Length)throw new Exception("Map every filament first.");
  var slots=Lan.Slots(detail);
  return tools.Select((t,i)=>{
   var s=slots.FirstOrDefault(s=>s.Str("slotId")==ids[i].ToString());
   if(ids[i]<1||ids[i]>4||!s.Yes("hasFilament")||!t.type.Equals(s.Str("materialName"),StringComparison.OrdinalIgnoreCase))throw new Exception("Slot empty or material mismatch. Check the IFS mapping.");
   return (object)new{toolId=t.id,slotId=ids[i],materialName=t.type,toolMaterialColor=t.color,slotMaterialColor=s.Str("materialColor")};
  }).ToArray();
 }
 public string UploadName(){
  string safe=Regex.Replace(name,"[^a-zA-Z0-9_-]+","_");
  return safe[..Math.Min(42,safe.Length)]+"_"+hash[..6]+".3mf";
 }
 public async Task Upload(Unit u,JsonNode d,JsonNode req){
  if(!direct)throw new Exception("The selected machine requires its own transfer workflow.");
  if(d.Str("status")!="ready"||d.Str("errorCode") is not ("" or "0" or "00000000"))throw new Exception("Printer must report Ready with no faults.");
  if(!req.Yes("confirmed"))throw new Exception("Review the build plate first.");
  var now=req.Yes("start");var mapping=Map(d,req["slots"]!.Deserialize<int[]>()!);
  if(req.Str("slotSignature")!=Lan.Signature(d))throw new Exception("IFS information changed. Refresh and review.");
  using var file=File.OpenRead(path);
  if(Convert.ToHexString(await SHA256.HashDataAsync(file))!=hash)throw new Exception("The file changed. Add it to the queue again.");
  file.Position=0;
  Studio.CheckFrontPath(this,file);
  file.Position=0;
  string safe=UploadName();
  using var body=new MultipartFormDataContent();
  var part=new StreamContent(file);part.Headers.ContentType=new("application/octet-stream");
  body.Add(part,"gcodeFile",safe);
  void Header(string k,object value)=>body.Headers.Add(k,value is bool b?(b?"true":"false"):value.ToString());
  Header("serialNumber",u.serial);Header("checkCode",u.Code());Header("fileSize",file.Length);Header("printNow",now);
  Header("levelingBeforePrint",req.Yes("level"));Header("flowCalibration",false);Header("firstLayerInspection",false);Header("timeLapseVideo",req.Yes("timelapse"));
  Header("useMatlStation",true);Header("gcodeToolCnt",tools.Length);Header("materialMappings",Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(mapping)));
  var reply=await Lan.Post(u,"uploadGcode",file:body);
  if((reply.Str("code")!="0"&&reply.Str("err")!="0")||reply.Str("err") is not ("" or "0"))
   throw new Exception("Transfer unconfirmed. Check the printer before retrying.");
 }
}
