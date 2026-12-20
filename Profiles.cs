using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Globalization;
using System.Text.RegularExpressions;

partial class Studio {
 static readonly Lazy<JsonArray> catalog=new(()=>JsonNode.Parse(File.ReadAllText(Path.Combine(presetDir,"profiles.json")))!.AsArray());
 static readonly Lazy<JsonObject> tested=new(()=>JsonNode.Parse(File.ReadAllText(Path.Combine(presetDir,"checks.json")))!.AsObject());
 static string Installed(string target){
  string[] locations=target switch{
   "flash"=>[@"Flashforge\Flash Studio Desktop\flash studio.exe",@"Flashforge\Orca-Flashforge\orca-flashforge.exe"],
   "bambu"=>[@"Bambu Studio\bambu-studio.exe",@"Bambu Studio\BambuStudio.exe"],
   "legacy"=>[@"FlashForge\FlashPrint 5\FlashPrint.exe",@"FlashForge\FlashPrint 5\FlashPrint5.exe"],
   _=>[]
  };
  return locations.SelectMany(l=>new[]{Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolder.ProgramFilesX86,Environment.SpecialFolder.LocalApplicationData}.Select(f=>Path.Combine(Environment.GetFolderPath(f),l))).FirstOrDefault(File.Exists)??"";
 }
 void Editor(JsonNode req){
  string target=req.Str("target");
  string file=Installed(target);
  if(target!="orca"&&file=="")throw new Exception("The selected editor wasn't found in its standard install location. Export the model to use a different editor.");
  var a=target=="orca"?Orca():new ProcessStartInfo(file){UseShellExecute=false};
  if(req["stl"]!=null){
   var dir=Path.Combine(home,"Models");Directory.CreateDirectory(dir);
   string path=Path.Combine(dir,ModelName(req.Str("name"))+" "+DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")+".stl");
   File.WriteAllBytes(path,MeshData(req));a.ArgumentList.Add(path);
  }else if(req.Str("hash")!=""){
   var p=plates.Single(p=>p.hash==req.Str("hash"));
   if(target=="bambu"&&!p.machine.StartsWith("Bambu Lab ")||target=="flash"&&!p.machine.StartsWith("Flashforge ",StringComparison.OrdinalIgnoreCase))throw new Exception("Wrong editor for this plate.");
   using var f=File.OpenRead(p.path);
   if(Convert.ToHexString(SHA256.HashData(f))!=p.hash)throw new Exception("Reimport the changed plate.");
   a.ArgumentList.Add(p.path);
  }
  Process.Start(a);
 }
 void ExportGcode(string hash){
  var p=plates.Single(t=>t.hash==hash);
  using var dlg=new SaveFileDialog{Filter="G-code|*.gcode",FileName=ModelName(p.name)+".gcode",RestoreDirectory=true};
  if(dlg.ShowDialog(this)!=DialogResult.OK)return;
  if(!dlg.FileName.EndsWith(".gcode",StringComparison.OrdinalIgnoreCase))throw new Exception("Use a .gcode extension.");
  using var f=File.OpenRead(p.path);
  if(Convert.ToHexString(SHA256.HashData(f))!=hash)throw new Exception("Reimport the changed plate.");
  f.Position=0;using var z=new ZipArchive(f,ZipArchiveMode.Read);
  var e=z.Entries.Single(e=>e.Name.EndsWith(".gcode",StringComparison.OrdinalIgnoreCase));
  e.ExtractToFile(dlg.FileName,true);Log("Exported G-code for "+p.machine);
 }
 static JsonObject ReadPreset(ZipArchive zip,JsonNode row,string kind,string id){
  static JsonObject CheckedJson(byte[] bytes,string key){
   if(Convert.ToHexStringLower(SHA256.HashData(bytes))!=key)throw new InvalidDataException("Profile checksum mismatch.");
   return JsonNode.Parse(bytes)!.AsObject();
  }
  JsonObject Included(string key){
   var e=zip.GetEntry(key+".json")??throw new InvalidDataException("Incomplete profile pack.");
   using var s=e.Open();using var mem=new MemoryStream();s.CopyTo(mem);return CheckedJson(mem.ToArray(),key);
  }
  if(kind!="filament"||row["externalBase"]==null)return Included(id);
  string suffix=row.Str("model") switch {
   "Flashforge Creator 5"=>"C5","Flashforge Creator 5 Pro"=>"C5P",_=>throw new InvalidDataException("Unsupported external profile.")
  };
  string parent="Flashforge PLA Basic @FF "+suffix;
  string local=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
    @"Flashforge\Flash Studio Desktop\resources\profiles\Flashforge\filament",parent+" 0.25 nozzle.json");
  var s=Included(row.Str("externalBase"));
  if(!File.Exists(local)||new FileInfo(local).Length>500000)throw new InvalidDataException("Local Flash Studio material is unavailable.");
  var leaf=CheckedJson(File.ReadAllBytes(local),id);
  if(s.Str("name")!=parent||leaf.Str("inherits")!=parent||leaf["compatible_printers"]?[0]?.ToString()!=row.Str("name"))
   throw new InvalidDataException("Incompatible Flash Studio material.");
  foreach(var pair in leaf){
   if(pair.Key=="inherits")continue;
   if(pair.Key.Contains("gcode")||pair.Key.Contains("script")||pair.Key.Contains("post_process"))throw new InvalidDataException("Unexpected script.");
   s[pair.Key]=pair.Value?.DeepClone();
  }
  return s;
 }
 async Task ProfileSlice(JsonNode r){
  if(slicing)throw new Exception("Wait for the active slice to finish.");
  BeginSlice();
  try{
   if(r.Yes("groupCopies")){await GroupCopies(r);return;}
   if(r.Yes("compareFaces")){await CompareFaces(r);return;}
   bool compare=r.Yes("compareTower");
   bool noTower=r.Str("towerMode") is "off" or "inside";
   Stage(compare?"Standard tower":"Preparing toolpaths",1,compare?4:1);
   var normal=await SliceRun(r,!compare&&noTower,!compare&&r.Str("towerMode")=="inside");
   if(!compare){
    bool single=r.Yes("checkSingle");
    if(single){
     var stop=sliceStop!.Token;
     await Task.Run(()=>Paths.CheckSingle(normal,r,stop),stop);
    }
    QueueResults(normal);Send(new{type="sliced",hash=normal.hash,single});return;
   }
   Stage("Without a tower",2,4);
   var less=await SliceRun(r,true);
   Stage("Infill first",3,4);
   var infill=await SliceRun(r,true,true);
   Stage("Reading tool changes",4,4);
   var token=sliceStop!.Token;
   var summary=await Task.Run(()=>new[]{normal,less,infill}.Select(p=>Paths.Compare(p,token)).ToArray(),token);
   QueueResults(normal,less,infill);
   Send(new{type="towerReport",standard=normal.hash,noTower=less.hash,infill=infill.hash,summary});
  }catch(OperationCanceledException)when(sliceStop?.IsCancellationRequested==true){}finally{EndSlice();}
 }
 async Task<Plate> SliceRun(JsonNode r,bool towerless,bool inside=false,BedFace? face=null,CopyGrid? grid=null){
  var row=catalog.Value.Single(x=>x.Str("machine")==r.Str("machine"))!;
  if(!tested.Value.Yes(row.Str("machine")))throw new Exception("Use Advanced for this unverified preset.");
  string model=row.Str("model");
  string Match(string k)=>row[k]!.AsArray().Single(x=>x![1]!.ToString()==r.Str(k))![1]!.ToString();
  var settings=new[]{("machine",row.Str("machine")),("process",Match("process")),("filament",Match("filament"))};
  string dir=Path.Combine(home,"Slices","Profile "+DateTime.Now.ToString("yyyyMMdd-HHmmss-fff"));
  var title=ModelName(r.Str("name"))+(grid!=null?" - "+grid.count+" copies - "+face!.label+" down":face!=null?" - "+face.label+" down":"")+" - "+ModelName(model)+".gcode.3mf";
  if(r.Yes("compareTower")||towerless)title=Path.GetFileNameWithoutExtension(Path.GetFileNameWithoutExtension(title))+(inside?" - Infill first":towerless?" - No tower":" - Tower")+".gcode.3mf";
  string output=Path.Combine(dir,title);
  var bodies=r["bodies"]?.AsArray();
  int count=bodies?.Count??1;
  bool h2c=model=="Bambu Lab H2C";
  bool dual=model is "Bambu Lab H2D" or "Bambu Lab H2D Pro" or "Bambu Lab X2D";
  bool creator=model is "Flashforge Creator 5" or "Flashforge Creator 5 Pro";
  bool ad=Plate.IsAD5X(model);
  if((towerless||r.Yes("compareTower"))&&(!ad||count<2))throw new Exception("Compare towers on a multicolor AD5X design.");
  bool manual=count>1&&(dual||h2c)&&r.Yes("manualTools");
  var heads=bodies?.Select(o=>(int)Scalar(o?["head"],0)).ToArray()??[];
  if(manual&&heads.Any(n=>n<1||n>(dual?2:7)))throw new Exception("Check the selected tool numbers.");
  if(count<1||count>1&&!(count<=4&&(ad||creator||model.StartsWith("Bambu Lab "))||h2c&&count<=7))throw new Exception("For this printer, export aligned parts and assign tools in the printer editor.");
  if(count>1&&bodies!.Any(b=>b.Str("nozzle")!=row.Str("nozzle")))throw new Exception("Match the selected nozzle for every color.");
  var stl=MeshData(r);face?.Rotate(stl);if(grid!=null)stl=grid.Tile(stl,sliceStop!.Token);
  JsonNode machine=null!;
  double[] delta=[];
  var filamentPaths=new List<string>();
  var assembled=new List<object>();
  var expectedColors=new List<string>();var chosenStock=new List<JsonNode>();
  {
   Directory.CreateDirectory(dir);
   using(var zip=ZipFile.OpenRead(Path.Combine(presetDir,"presets.zip"))){
    foreach(var (kind,id) in settings){
     JsonNode config=ReadPreset(zip,row,kind,id);
     if(config.Str("type")!=kind||config["post_process"] is JsonArray pp&&pp.Count>0)throw new Exception("Unsupported profile.");
     if(kind=="machine"){
      machine=config;
      if(config.Str("printer_model")!=model)throw new Exception("Machine mismatch.");
      var poly=Plate.Area(config);var x0=poly.Min(v=>v[0]);var y0=poly.Min(v=>v[1]);var x1=poly.Max(v=>v[0]);var y1=poly.Max(v=>v[1]);
      double height=double.Parse(config.Str("printable_height"),CultureInfo.InvariantCulture);
      double[] lo=[double.MaxValue,double.MaxValue,double.MaxValue],hi=[double.MinValue,double.MinValue,double.MinValue];
      for(int k=84;k<stl.Length;k+=50)for(int t=0;t<3;t++)for(int n=0;n<3;n++){
       var val=BitConverter.ToSingle(stl,k+12+12*t+4*n);
       lo[n]=Math.Min(val,lo[n]);hi[n]=Math.Max(val,hi[n]);
      }
      face?.Measure(stl,lo,hi);
      if(hi[0]-lo[0]>x1-x0+.001||hi[1]-lo[1]>y1-y0+.001||hi[2]-lo[2]>height+.001)throw new Exception("The design is larger than this printer. Choose a larger preset or resize it.");
      delta=[(x1+x0-hi[0]-lo[0])/2,(y1+y0-hi[1]-lo[1])/2,-lo[2]];
      for(int k=84;k<stl.Length;k+=50)for(int t=0;t<3;t++)for(int n=0;n<3;n++){
       var span=stl.AsSpan(k+12+12*t+4*n,4);
       BitConverter.TryWriteBytes(span,(float)(BitConverter.ToSingle(span)+delta[n]));
      }
     }
     if(kind!="filament"&&r["overrides"] is JsonObject ov)ApplyRecipe(ov,config,kind,machine);
     if(count>1&&kind=="process"){
      config["enable_prime_tower"]=towerless?"0":"1";
      if(inside)config["is_infill_first"]="1";
     }
     if(kind=="filament"){
      for(int index=0;index<count;index++){
       var selected=ChannelStock(zip,row,r,machine,bodies?[index],id,count);
       chosenStock.Add(selected);
       if(bodies!=null)expectedColors.Add(Colour(bodies[index]));
       string fil="filament"+index+".json";filamentPaths.Add(fil);
       File.WriteAllBytes(Path.Combine(dir,fil),JsonSerializer.SerializeToUtf8Bytes(selected));
      }
     }else File.WriteAllBytes(Path.Combine(dir,kind+".json"),JsonSerializer.SerializeToUtf8Bytes(config));
    }
   }
   string bed=r.Str("bed");
   if(bed!=row.Str("bed")&&bed is not ("Textured PEI Plate" or "High Temp Plate" or "Cool Plate" or "Engineering Plate"))throw new Exception("Select a compatible bed.");
   File.WriteAllBytes(Path.Combine(dir,"model.stl"),stl);
   if(count>1){
    for(int i=0;i<count;i++){
     var data=MeshData(bodies![i]!);face?.Rotate(data);if(grid!=null)data=grid.Tile(data,sliceStop!.Token);
     for(int k=84;k<data.Length;k+=50)for(int t=0;t<3;t++)for(int n=0;n<3;n++){
      var span=data.AsSpan(k+12+t*12+n*4,4);
      var value=(float)(BitConverter.ToSingle(span)+delta[n]);
      if(value<-.001||value>Scalar(row["size"]![n],0)+.001)throw new Exception("Part outside the selected bed.");
      BitConverter.TryWriteBytes(span,value);
     }
     string path="tool"+i+".stl";
     File.WriteAllBytes(Path.Combine(dir,path),data);
     assembled.Add(new{path,count=1,filaments=new[]{i+1},assemble_index=new[]{1}});
    }
    File.WriteAllText(Path.Combine(dir,"plate.json"),JsonSerializer.Serialize(new{plates=new[]{new{plate_name="Color assembly",need_arrange=false,objects=assembled}}}));
   }
   var a=Orca();a.WorkingDirectory=dir;a.CreateNoWindow=true;a.WindowStyle=ProcessWindowStyle.Hidden;
   a.RedirectStandardOutput=true;a.RedirectStandardError=true;
   foreach(var arg in new[]{"--slice","1","--load-settings","machine.json;process.json","--load-filaments",string.Join(";",filamentPaths),"--outputdir",dir,"--export-3mf",title,"--curr-bed-type",bed})a.ArgumentList.Add(arg);
   foreach(string arg in count>1?new[]{"--load-assemble-list","plate.json"}:new[]{"--arrange","0","--orient","0","model.stl"})a.ArgumentList.Add(arg);
   if(manual){
    a.ArgumentList.Add("--filament-map-mode");a.ArgumentList.Add(h2c?"Nozzle Manual":"Manual");
    a.ArgumentList.Add("--filament-map");a.ArgumentList.Add(string.Join(",",heads.Select(n=>Math.Min(2,n))));
    if(h2c){
     a.ArgumentList.Add("--extruder-nozzle-stats");a.ArgumentList.Add("Standard#1;Standard#6");
     a.ArgumentList.Add("--filament-nozzle-map");a.ArgumentList.Add(string.Join(",",heads));
     a.ArgumentList.Add("--filament-volume-map");a.ArgumentList.Add(string.Join(",",heads.Select(_=>0)));
    }
   }
   var (exit,report)=await EngineTask(a);
   File.WriteAllText(output+".log",report);
   if(exit!=0&&report.Contains("Grouping error:",StringComparison.OrdinalIgnoreCase))throw new Exception("The slicer rejected the head assignment. Check nozzle diameter, supported materials and channel routing in Filament by color.");
   if(exit!=0&&report.Contains("nozzle temperatures are incompatible",StringComparison.OrdinalIgnoreCase))throw new Exception("The PLA presets have incompatible temperatures. Review Filament by color.");
   if(exit!=0||!File.Exists(output)||Regex.IsMatch(report,@"(?i)error:|critical: 1"))throw new Exception("This combination failed. Check the slice log or use the full editor.");
   var result=await Task.Run(()=>Plate.Load(output));
   if(result.machine!=model)throw new Exception("The output printer differs from the selected preset.");
   if(count>1&&(result.tools.Length!=count||expectedColors.Where((color,i)=>!result.tools.Any(t=>t.id==i&&color.Equals(t.color,StringComparison.OrdinalIgnoreCase))).Any()))
    throw new Exception("A color was missing or reordered. Check for thin or overlapping parts before retrying.");
   if(manual){
    var routes=result.tools.OrderBy(t=>t.id).ToArray();
    for(int i=0;i<count;i++){
     if(routes[i].extruder!=Math.Min(heads[i],2)||routes[i].group<0)throw new Exception("The slicer did not preserve the requested extruder.");
     for(int j=0;j<i;j++)if((heads[i]==heads[j])!=(routes[i].group==routes[j].group))throw new Exception("The nozzle groups differ from the material plan.");
    }
   }
   if(count>1&&result.tools.Any(t=>Math.Abs(t.diameter-Scalar(row["nozzle"],0))>.0001))throw new Exception("Unexpected nozzle diameter in the sliced file.");
   if(grid!=null||face!=null||towerless||r.Yes("compareTower")||bodies!=null&&bodies.Any(b=>b?["stock"]!=null)){
    using var check=ZipFile.OpenRead(output);using var data=check.GetEntry("Metadata/project_settings.config")!.Open();
    var verified=JsonNode.Parse(data);
    if(bodies!=null)VerifyStock(verified!,bodies,chosenStock);
    if(inside&&verified.Str("is_infill_first")!="1")throw new Exception("Could not confirm infill order.");
    if((grid!=null||face!=null||towerless||r.Yes("compareTower"))&&verified.Str("enable_prime_tower")!=(towerless?"0":"1"))throw new Exception("Could not verify tower configuration.");
   }
   return result;
  }
 }
 static readonly Lazy<JsonObject> controls=new(()=>JsonNode.Parse(File.ReadAllText(Path.Combine(presetDir,"controls.json")))!.AsObject());
 static string First(JsonNode? n)=>n is JsonArray a?a.FirstOrDefault()?.ToString()??"":n?.ToString()??"";
 static double Scalar(JsonNode? n,double fallback)=>double.TryParse(First(n),NumberStyles.Float,CultureInfo.InvariantCulture,out var d)&&double.IsFinite(d)?d:fallback;
 static void ApplyRecipe(JsonObject changes,JsonNode config,string kind,JsonNode machine){
  foreach(var (key,node) in changes){
   var rule=controls.Value[key]??throw new Exception("Unknown process option.");
   if(rule.Str("kind")!=kind)continue;
   string value=node?.ToString().Trim()??"",type=rule.Str("typ");
   var fail=new Exception("Check "+rule.Str("label")+" ("+key+").");
   if(type=="Enum"){
    if(!rule["choices"]!.AsArray().Any(v=>v!.ToString()==value))throw fail;
   }else if(type.StartsWith("Bool")){
    if(value is not ("1" or "0"))throw fail;
   }else{
    bool percent=value.EndsWith('%');
    if(percent&&!type.Contains("Percent"))throw fail;
    if(percent)value=value[..^1];
    if(!double.TryParse(value,NumberStyles.AllowDecimalPoint|NumberStyles.AllowLeadingSign,CultureInfo.InvariantCulture,out var n)||!double.IsFinite(n)||n<Scalar(rule["min"],0)||n>Scalar(rule["max"],100000)||type.StartsWith("Int")&&n!=Math.Truncate(n))throw fail;
    if(key.StartsWith("machine_max_")&&(n<=0||n>Scalar(machine[key],0)))throw new Exception("Machine limits can only be lowered from the selected profile.");
    if(key is "layer_height" or "initial_layer_print_height"){
     double max=Scalar(machine["max_layer_height"],0);
     if(n<Scalar(machine["min_layer_height"],.01)||n>(max>0?max:Scalar(machine["nozzle_diameter"],.4)*.8))throw new Exception("Layer height is outside this nozzle profile's supported range.");
    }
    if(key.StartsWith("nozzle_temperature")&&(n<Scalar(config["nozzle_temperature_range_low"],100)||n>Scalar(config["nozzle_temperature_range_high"],300)))throw new Exception("Temperature outside the selected filament range.");
    if(key.Contains("plate_temp")&&n>120||key.StartsWith("chamber_")&&n>80)throw fail;
    if(type.StartsWith("Percent")||percent)value+="%";
   }
   if(config[key] is JsonArray nums&&nums.Count>0){
    for(int i=0;i<nums.Count;i++){
     if(key.StartsWith("machine_max_")&&i>0&&Scalar(nums[i],0)<Scalar(JsonValue.Create(value),0))continue;
     nums[i]=value;
    }
   }else if(type is "Ints" or "Floats" or "FloatsOrPercents" or "Percents" or "Bools")config[key]=new JsonArray(JsonValue.Create(value));
   else config[key]=value;
  }
 }
 void ShowValues(JsonNode r){
  var row=catalog.Value.Single(x=>x.Str("machine")==r.Str("machine"))!;
  var values=new Dictionary<string,string>();
  using var zip=ZipFile.OpenRead(Path.Combine(presetDir,"presets.zip"));
  foreach(string kind in new[]{"machine","process","filament"}){
   var id=r.Str(kind);
   if(kind!="machine"&&!row[kind]!.AsArray().Any(q=>q![1]!.ToString()==id))continue;
   JsonObject d;
   try{d=ReadPreset(zip,row,kind,id);}catch(Exception)when(row["externalBase"]!=null&&kind=="filament"){
    Send(new{type="missingStock",ticket=r.Str("ticket")});return;
   }
   foreach(var (k,v) in d)if(controls.Value[k].Str("kind")==kind||k is "min_layer_height" or "max_layer_height" or "filament_type" or "nozzle_temperature_range_low" or "nozzle_temperature_range_high" or "filament_diameter")values[k]=First(v);
  }
  Send(new{type="presetValues",ticket=r.Str("ticket"),values,stockList=ChannelOptions(zip,row)});
 }
 static string Colour(JsonNode? part){
  var hex=part.Str("color");
  return Regex.IsMatch(hex,"^#[A-Fa-f0-9]{6}$")?hex:throw new Exception("Invalid tool color.");
 }
 void ExportParts(JsonNode r){
  var parts=r["bodies"]!.AsArray();
  if(parts.Count is <1 or >24)throw new Exception("Select up to 24 materials.");
  using var dlg=new SaveFileDialog{FileName=ModelName(r.Str("name"))+" - parts.zip",Filter="Aligned parts|*.zip",RestoreDirectory=true};
  if(dlg.ShowDialog(this)!=DialogResult.OK)return;
  if(!dlg.FileName.EndsWith(".zip",StringComparison.OrdinalIgnoreCase))throw new Exception("Use a .zip extension.");
  var data=parts.Select(p=>(mesh:MeshData(p!),color:Colour(p),number:int.Parse(p.Str("number")))).ToList();
  using var file=File.Create(dlg.FileName);using var archive=new ZipArchive(file,ZipArchiveMode.Create);
  var list=new List<string>{"File,Design channel,Color,Tool,Nozzle mm"};
  for(int i=0;i<parts.Count;i++){
   var part=parts[i]!;var name=$"Part-{i+1:D2}.stl";using var entry=archive.CreateEntry(name).Open();entry.Write(data[i].mesh);
   var tool=Math.Clamp((int)Scalar(part["head"],1),1,24);
   var nozzle=Scalar(part["nozzle"],.4).ToString(CultureInfo.InvariantCulture);
   list.Add($"{name},{data[i].number},{data[i].color},{tool},{nozzle}");
  }
  using var output=new StreamWriter(archive.CreateEntry("Tool plan.csv").Open());
  foreach(var s in list)output.WriteLine(s);
  Log("Exported aligned parts. Import them together as one multipart model and assign the physical tools in the printer editor.");
 }
}
