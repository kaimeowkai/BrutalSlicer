using System.IO.Compression;
using System.Text.Json.Nodes;
using System.Text;
partial class Studio {
 // Resolve only settings from the installed catalog. Never accept custom commands.
 JsonObject ValidPreset(JsonNode request){
  var row=catalog.Value.SingleOrDefault(v=>v.Str("machine")==request.Str("machine"))??throw new InvalidDataException("Select the matching printer and nozzle.");
  var mods=request["changes"]?.AsObject()??throw new InvalidDataException("Missing overrides.");
  var result=new JsonObject{["format"]="BrutalPreset1",["machine"]=row.Str("machine"),["changes"]=mods.DeepClone()};
  string bed=request.Str("bed");
  if(bed!=row.Str("bed")&&bed is not ("Textured PEI Plate" or "High Temp Plate" or "Cool Plate" or "Engineering Plate"))throw new InvalidDataException("Check the build plate type.");
  result["bed"]=bed;
  using var zip=ZipFile.OpenRead(Path.Combine(presetDir,"presets.zip"));
  var machine=ReadPreset(zip,row,"machine",row.Str("machine"));
  foreach(var key in new[]{"process","filament"}){
   string id=request.Str(key);
   if(!row[key]!.AsArray().Any(a=>a![1]!.ToString()==id))throw new InvalidDataException("This "+key+" preset does not match your selected nozzle.");
   result[key]=id;
   var config=ReadPreset(zip,row,key,id);
   ApplyRecipe(mods,config,key,machine);
  }
  ApplyRecipe(mods,machine.DeepClone(), "machine",machine);
  return result;
 }
 void SavePreset(JsonNode r){
  var body=ValidPreset(r).ToJsonString(new System.Text.Json.JsonSerializerOptions{WriteIndented=true});
  using var dlg=new SaveFileDialog{Filter="Brutal Slicer settings|*.brutalpreset",DefaultExt="brutalpreset",FileName=ModelName(r.Str("name"))+".brutalpreset",RestoreDirectory=true};
  if(dlg.ShowDialog(this)!=DialogResult.OK)return;
  if(!dlg.FileName.EndsWith(".brutalpreset",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("Keep the .brutalpreset extension.");
  File.WriteAllText(dlg.FileName,body,new UTF8Encoding(false));
  Send(new{type="presetWritten"});
 }
}

