using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;

partial class Studio{
 static string presetDir=>Path.Combine(root,"ui");
 static string ModelName(string name){
  var clean=Regex.Replace(name,"[^a-zA-Z0-9 _-]+","").Trim();
  if(clean.Length==0)return "Part";return clean[..Math.Min(48,clean.Length)];
 }
 static byte[] MeshData(JsonNode r){
  var b=Convert.FromBase64String(r.Str("stl"));
  if(b.Length<284||b.Length>95000000||84L+BitConverter.ToUInt32(b,80)*50L!=b.Length)throw new Exception("Invalid binary STL. Check the model.");
  for(int k=84;k<b.Length;k+=50)for(int m=0;m<12;m++){
   float f=BitConverter.ToSingle(b,k+m*4);
   if(!float.IsFinite(f)||Math.Abs(f)>5000)throw new Exception("Invalid vertex in STL.");
  }
  return b;
 }
 void SaveDesign(JsonNode r){
  bool mesh=r.Yes("mesh");string ext=mesh?"stl":"brutal";
  using var dlg=new SaveFileDialog{Filter=mesh?"STL mesh|*.stl":"Brutal design|*.brutal",DefaultExt=ext,FileName=ModelName(r.Str("name"))+"."+ext,RestoreDirectory=true};
  if(dlg.ShowDialog(this)!=DialogResult.OK)return;
  if(Path.GetExtension(dlg.FileName).ToLowerInvariant()!="."+ext)throw new Exception("Keep the original file extension.");
  if(mesh)File.WriteAllBytes(dlg.FileName,MeshData(r));else{
   var text=r["design"]!.ToJsonString();
   if(System.Text.Encoding.UTF8.GetByteCount(text)>128000000)throw new Exception("Design exceeds 128 MB. Save fewer plates together.");
   File.WriteAllText(dlg.FileName,text);
  }
  Log("Saved "+Path.GetFileName(dlg.FileName));
 }
 void ExportPlate(string hash){
  var p=plates.Single(p=>p.hash==hash);
  using var dlg=new SaveFileDialog{Filter="Sliced 3MF|*.3mf",FileName=ModelName(p.name)+".gcode.3mf",RestoreDirectory=true};
  if(dlg.ShowDialog(this)!=DialogResult.OK)return;
  if(!dlg.FileName.EndsWith(".3mf",StringComparison.OrdinalIgnoreCase))throw new Exception("Save as a 3MF file.");
  using var f=File.OpenRead(p.path);
  if(Convert.ToHexString(SHA256.HashData(f))!=hash)throw new Exception("File changed. Import it again.");
  f.Position=0;using var output=File.Create(dlg.FileName);f.CopyTo(output);Log("Saved sliced plate • "+p.name);
 }
 async Task ModelSlice(JsonNode r){
  if(slicing)throw new Exception("A slice is running. Wait for it to finish.");
  var opts=r["settings"]??throw new Exception("Missing slicing settings.");
  string Num(string k,double min,double max){
   if(!double.TryParse(opts.Str(k),NumberStyles.Float,CultureInfo.InvariantCulture,out double n)||!double.IsFinite(n)||n<min||n>max)
    throw new Exception("Check "+k+" in the slice settings.");
   return n.ToString("0.###",CultureInfo.InvariantCulture);
  }
  string pattern=opts.Str("pattern");
  if(pattern is not ("gyroid" or "grid" or "rectilinear" or "honeycomb" or "cubic"))throw new Exception("Select an infill pattern.");
  var name=ModelName(r.Str("name"));var dir=Path.Combine(home,"Slices","Part "+DateTime.Now.ToString("yyyyMMdd-HHmmss-fff"));
  var a=Orca();a.WindowStyle=ProcessWindowStyle.Hidden;a.CreateNoWindow=true;
  a.RedirectStandardOutput=true;a.RedirectStandardError=true;
  var stl=Path.Combine(dir,"model.stl");var filename=name+".gcode.3mf";var resultPath=Path.Combine(dir,filename);
  string Profile(string key)=>Path.Combine(presetDir,key+".json");
  var flags=new[]{"--slice","1","--load-settings",Profile("machine")+";"+Profile("process"),"--load-filaments",Profile("filament"),
   "--arrange","0","--orient","0","--outputdir",dir,"--export-3mf",filename,
   "--curr-bed-type","Textured PEI Plate","--layer-height",Num("layer",.1,.28),"--initial-layer-print-height","0.2",
   "--wall-loops",Num("walls",1,12),"--sparse-infill-density",Num("infill",0,100)+"%","--sparse-infill-pattern",pattern,
   "--enable-support="+(opts.Yes("support")?"1":"0"),
   "--brim-type",opts.Yes("brim")?"outer_only":"no_brim","--brim-width","5",
   "--nozzle-temperature",Num("nozzle",190,230),"--nozzle-temperature-initial-layer",Num("first",190,230),
   "--textured-plate-temp",Num("bed",40,65),"--textured-plate-temp-initial-layer",Num("bed",40,65),
   "--outer-wall-speed",Num("outer",10,250),"--inner-wall-speed",Num("inner",10,300),
   "--top-shell-layers",Num("top",2,15),"--bottom-shell-layers",Num("bottom",2,15)};
  foreach(var f in flags)a.ArgumentList.Add(f);
  if(opts.Yes("support")&&opts.Yes("tree"))ContourTrees(a);
  else {a.ArgumentList.Add("--support-type");a.ArgumentList.Add(opts.Yes("tree")?"tree(auto)":"normal(auto)");}
  ApplyAcceleration(a);a.ArgumentList.Add(stl);
  var b=MeshData(r);
  double low=double.MaxValue;
  for(int k=84;k<b.Length;k+=50)for(int v=0;v<3;v++)for(int m=0;m<3;m++){
   float value=BitConverter.ToSingle(b,k+12+v*12+m*4);
   if(value<-.001||value>220.001)throw new Exception("Move the model inside the 220 mm build volume.");
   if(m==2)low=Math.Min(value,low);
  }
  if(low>.01)throw new Exception("Place the model on the bed before slicing.");
  BeginSlice();
  try{
   Directory.CreateDirectory(dir);await File.WriteAllBytesAsync(stl,b);
   Stage("Slicing design");
   var (exit,report)=await EngineTask(a);
   await File.WriteAllTextAsync(resultPath+".log",report);
   if(exit!=0||!File.Exists(resultPath)||Regex.IsMatch(report,@"(?i)error:|critical: 1"))
    throw new Exception("Slice held for review. "+report.Split('\n',StringSplitOptions.RemoveEmptyEntries).Select(t=>t.Trim()).FirstOrDefault(t=>t.Length>0)+" Check the local slice log.");
   Stage("Checking plate");var plate=await Task.Run(()=>Plate.Load(resultPath));QueueResults(plate);
   Send(new{type="sliced",hash=plate.hash});
  }catch(OperationCanceledException)when(sliceStop?.IsCancellationRequested==true){}finally{EndSlice();}
 }
}
