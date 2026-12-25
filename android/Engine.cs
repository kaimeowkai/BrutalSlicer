using System.Diagnostics;
using System.Text.Json.Nodes;
using System.Text.Json;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Xml.Linq;
using System.Globalization;
using System.Collections.Concurrent;
partial class Studio {
 readonly ConcurrentDictionary<string,string> filesForEngine=new();
 string engineId="";
 TaskCompletionSource<JsonNode>? result;
 MemoryStream[]? buffers;
 internal Stream ReadJob(string url)=>File.OpenRead(filesForEngine[url]);
 void ReceiveEngine(JsonNode r){
  if(result==null||engineId!=r.Str("id")||result.Task.IsCompleted)return;
  try{
   if(r["error"]!=null)throw new Exception(r.Str("error"));
   if(r["chunk"]!=null){
    var stream=buffers![int.Parse(r.Str("index"))];
    if(stream.Length>160_000_000)throw new Exception("This plate is too large for mobile. Split the plate.");
    stream.Write(Convert.FromBase64String(r.Str("chunk")));return;
   }
   if(r["stage"]!=null){Stage(r.Str("stage"));return;}
   result.TrySetResult(r["stats"]??throw new Exception("No slice results."));
  }catch(Exception ex){result.TrySetException(ex);}
 }
 async Task<(int exit,string report)> EngineTask(ProcessStartInfo a){
  var token=sliceStop!.Token;token.ThrowIfCancellationRequested();
  var args=a.ArgumentList.ToList();
  string Arg(string key)=>args[args.IndexOf("--"+key)+1];
  string Full(string f)=>Path.IsPathRooted(f)?f:Path.Combine(a.WorkingDirectory,f);
  var save=Path.Combine(Arg("outputdir"),Arg("export-3mf"));
  var id=engineId=Guid.NewGuid().ToString("N");
  var input=new List<string>();
  bool native=args.Last().EndsWith(".3mf",StringComparison.OrdinalIgnoreCase);
  JsonObject opt=new();
  if(native){
   input.Add(args.Last());
   using var z=ZipFile.OpenRead(input[0]);
   if(z.Entries.Sum(e=>e.Length)>200_000_000)throw new Exception("Unpacked project exceeds 200 MB.");
   using var f=z.GetEntry("Metadata/project_settings.config")!.Open();
   var j=JsonNode.Parse(f);
   var header=j.Str("file_start_gcode").Trim();
   if(header.StartsWith("; estimated printing time")&&!header.Contains('\n'))opt["file_start_gcode"]="";
   if(Plate.IsAD5X(j.Str("printer_model")))opt["machine_start_gcode"]=FrontStart(j.Str("machine_start_gcode"));
  }else{
   foreach(var f in Arg("load-settings").Split(';')){
    var data=JsonNode.Parse(File.ReadAllText(Full(f)))!.AsObject();
    foreach(var (k,v) in data)opt[k]=v?.DeepClone();
   }
   var fil=Arg("load-filaments").Split(';').Select(f=>JsonNode.Parse(File.ReadAllText(Full(f)))!.AsObject()).ToArray();
   foreach(var (k,v) in fil[0]){
    if(fil.Length>1&&v is JsonArray array&&array.Count==1&&fil.All(x=>x[k] is JsonArray ar&&ar.Count==1))
     opt[k]=new JsonArray(fil.Select(x=>x[k]![0]?.DeepClone()).ToArray());
    else opt[k]=v?.DeepClone();
   }
   if(Plate.IsAD5X(opt.Str("printer_model")))opt["machine_start_gcode"]=FrontStart(opt.Str("machine_start_gcode"));
   if(fil.Length==1)input.Add(Full(args.Last()));
   else{
    if(args.Contains("--filament-map"))throw new Exception("Manual multi-head routing requires the desktop engine.");
    // The portable Orca runtime requires both arrays even when the IFS handles purging.
    // Provide 140 mm³ per direction. An embedded 3MF retains its own transition values.
    int count=fil.Length;
    opt["flush_volumes_matrix"]=new JsonArray(Enumerable.Range(0,count*count)
     .Select(k=>JsonValue.Create(k/count==k%count?"0":"280")).ToArray());
    opt["flush_volumes_vector"]=new JsonArray(Enumerable.Range(0,count*2).Select(_=>JsonValue.Create("140")).ToArray());
    opt["flush_multiplier"]=new JsonArray(JsonValue.Create("1"));
    for(int i=0;i<fil.Length;i++)input.Add(Full("tool"+i+".stl"));
   }
  }
  var skip=new[]{"slice","load-settings","load-filaments","outputdir","export-3mf","arrange","orient","load-assemble-list"};
  for(int i=0;i<args.Count;i++){
   if(!args[i].StartsWith("--"))continue;
   var kv=args[i][2..].Split('=',2);var key=kv[0];
   var val=kv.Length>1?kv[1]:args[++i];if(skip.Contains(key))continue;
   key=key.Replace('-','_');opt[key]=opt[key] is JsonArray?new JsonArray(JsonValue.Create(val)):JsonValue.Create(val);
  }
  if(opt.Str("file_start_gcode").Trim().StartsWith("; estimated printing time")&&!opt.Str("file_start_gcode").Trim().Contains('\n'))opt["file_start_gcode"]="";

  if(input.Sum(f=>new FileInfo(f).Length)>95_000_000)throw new Exception("Model too large for mobile.");
  var urls=input.Select((f,i)=>{var u="/job/"+id+"/"+i;filesForEngine[u]=f;return u;}).ToArray();
  using var g=new MemoryStream();using var model=new MemoryStream();
  buffers=[g,model];result=new(TaskCreationOptions.RunContinuationsAsynchronously);
  activity.Window!.AddFlags(Android.Views.WindowManagerFlags.KeepScreenOn);
  try{
   Send(new{type="runEngine",id,urls,native,opt,plate=int.Parse(Arg("slice"))});
   var stats=await result.Task.WaitAsync(TimeSpan.FromMinutes(45),token);
   Stage("Validating the sliced plate");
   await Task.Run(()=>Pack(save,stats,g,model),token);
   return (0,"OrcaWasm 2.4.2 · sliced locally");
  }finally{
   activity.Window!.ClearFlags(Android.Views.WindowManagerFlags.KeepScreenOn);
   Send(new{type="endEngine",id});filesForEngine.Clear();result=null;buffers=null;
  }
 }
 static void Pack(string save,JsonNode stats,MemoryStream g,MemoryStream model){
  if(g.Length<200||model.Length<150)throw new Exception("The engine produced an empty plate.");
  model.Position=0;using var src=new ZipArchive(model,ZipArchiveMode.Read);
  using var settings=src.GetEntry("Metadata/project_settings.config")!.Open();
  var j=JsonNode.Parse(settings)!;
  var p=stats["plateResults"]!.AsArray().Single()!;
  var summary=p["statistics"]!;var fil=summary["filament"]!;
  var masses=fil["massGByExtruder"]!.AsArray();
  var config=new XElement("config",new XElement("header",new XElement("header_item",new XAttribute("key","OrcaSlicer-Version"),new XAttribute("value","2.4.2"))));
  var plate=new XElement("plate");config.Add(plate);
  void Meta(string k,object v)=>plate.Add(new XElement("metadata",new XAttribute("key",k),new XAttribute("value",v)));
  Meta("index",1);Meta("prediction",(int)Math.Ceiling(Scalar(summary["timeSeconds"]?["normal"],0)));Meta("weight",Math.Round(Scalar(fil["totalMassG"],0),3));
  Meta("nozzle_diameters",First(j["nozzle_diameter"]));Meta("printer_model_id",j.Str("printer_model"));
  string At(JsonNode? arr,int i,string fallback="")=>arr is JsonArray a&&i<a.Count?a[i]?.ToString()??fallback:fallback;
  for(int i=0;i<masses.Count;i++){
   if(Scalar(masses[i],0)<=0)continue;
   plate.Add(new XElement("filament",new XAttribute("id",i+1),new XAttribute("type",At(fil["filamentTypesByExtruder"],i,At(j["filament_type"],i))),new XAttribute("color",At(j["filament_colour"],i,"#888888")),new XAttribute("used_g",Scalar(masses[i],0)),new XAttribute("used_m",Scalar(fil["lengthMmByExtruder"]?[i],0)/1000),new XAttribute("nozzle_diameter",First(j["nozzle_diameter"]))));
  }
  foreach(var list in new[]{stats["warnings"],p["warnings"]})if(list is JsonArray warnings)foreach(var w in warnings)
    plate.Add(new XElement("warning",new XAttribute("msg",w?.ToString()??"Check plate")));
  using var zip=ZipFile.Open(save,ZipArchiveMode.Create);
  foreach(var e in src.Entries){
   if(e.FullName=="Metadata/slice_info.config"||e.FullName.EndsWith(".gcode")||e.FullName.EndsWith(".gcode.md5"))continue;
   using var dest=zip.CreateEntry(e.FullName).Open();using var f=e.Open();f.CopyTo(dest);
  }
  using(var dest=new StreamWriter(zip.CreateEntry("Metadata/slice_info.config").Open()))config.Save(dest);
  g.Position=0;var digest=Convert.ToHexString(MD5.HashData(g));g.Position=0;
  using(var dest=zip.CreateEntry("Metadata/plate_1.gcode",CompressionLevel.Fastest).Open())g.CopyTo(dest);
  using(var dest=new StreamWriter(zip.CreateEntry("Metadata/plate_1.gcode.md5").Open()))dest.Write(digest);
 }
}
