using System.IO.Compression;
using System.Text.Json.Nodes;
using System.Globalization;

// Never use a caller-provided path for a material. Both the preset and the
// optional child profile must belong to the nozzle's verified local catalog.
partial class Studio {
 static readonly string[] StockKeys=[
  "nozzle_temperature","nozzle_temperature_initial_layer","filament_flow_ratio",
  "filament_max_volumetric_speed","fan_min_speed","fan_max_speed",
  "slow_down_layer_time","slow_down_min_speed","filament_cost","filament_density",
  "enable_pressure_advance","pressure_advance","close_fan_the_first_x_layers",
  "full_fan_speed_layer","overhang_fan_speed","additional_cooling_fan_speed",
  "filament_loading_speed","filament_unloading_speed"
 ];
 static string[] StockBounds=["nozzle_temperature_range_low","nozzle_temperature_range_high","filament_diameter"];
 static bool StockSupported(string model)=>Plate.IsAD5X(model)||model.StartsWith("Bambu Lab ",StringComparison.Ordinal)||model is "Flashforge Creator 5" or "Flashforge Creator 5 Pro";
 static object[] ChannelOptions(ZipArchive zip,JsonNode row){
  var list=new List<object>();
  if(!StockSupported(row.Str("model")))return [];
  foreach(var option in row["filament"]!.AsArray()){
   var id=option![1]!.ToString();
   var profile=ReadPreset(zip,row,"filament",id);
   if(First(profile["filament_type"])!="PLA")continue;
   list.Add(new{id,name=option[0]!.ToString(),values=StockKeys.Concat(StockBounds).ToDictionary(k=>k,k=>First(profile[k]))});
  }
  return list.ToArray();
 }
 static JsonNode ChannelStock(ZipArchive zip,JsonNode row,JsonNode request,JsonNode machine,JsonNode? part,string defaultId,int count){
  var selection=part?["stock"];
  string id=selection.Str("id");
  if(id=="")id=defaultId;
  if(selection!=null&&(!StockSupported(row.Str("model"))||selection.Str("machine")!=row.Str("machine")))throw new Exception("Check the nozzle used for the channel settings.");
  if(!row["filament"]!.AsArray().Any(q=>q![1]!.ToString()==id))throw new Exception("This material does not belong to the selected nozzle.");
  var config=ReadPreset(zip,row,"filament",id);
  if(config.Str("type")!="filament"||config["post_process"] is JsonArray pp&&pp.Count>0||config["post_process_script"]!=null)throw new Exception("Unsupported material profile.");
  if((count>1||selection!=null)&&First(config["filament_type"])!="PLA")throw new Exception("Choose PLA for each channel, including the default filament.");
  var local=selection?["edits"] as JsonObject;
  var merged=new JsonObject();
  if(request["overrides"] is JsonObject shared)
   foreach(var (k,v) in shared)if(controls.Value[k].Str("kind")=="filament")merged[k]=v?.DeepClone();
  if(local!=null){
   foreach(var (k,v) in local){
    if(!StockKeys.Contains(k,StringComparer.Ordinal))throw new Exception("Unknown channel setting.");
    merged[k]=v?.DeepClone();
   }
  }
  try{
   ApplyRecipe(merged,config,"filament",machine);
   if(selection!=null){
    if(Scalar(config["fan_min_speed"],0)>Scalar(config["fan_max_speed"],100))throw new Exception("Minimum fan speed exceeds maximum.");
    if(Scalar(config["filament_density"],1.24)<=0)throw new Exception("Density must be positive.");
    if(Scalar(config["filament_cost"],0)<0)throw new Exception("Cost cannot be negative.");
    if(Math.Abs(Scalar(config["filament_diameter"],1.75)-1.75)>.01)throw new Exception("Use compatible 1.75 mm PLA.");
   }
  }catch(Exception e){throw new Exception("Channel "+(part.Str("number") is ""?"1":part.Str("number"))+" · "+e.Message);}
  if(part!=null){
   string color=Colour(part);
   config["filament_colour"]=new JsonArray(JsonValue.Create(color));
   config["default_filament_colour"]=new JsonArray(JsonValue.Create(color));
  }
  return config;
 }
 // Per-filament properties may be grouped by hotend variant in Orca's output.
 internal static int[] ValuesForChannel(JsonNode? config,string key,int channel){
  if(channel<0||config?[key] is not JsonArray arr)return [];
  if(config["filament_self_index"] is JsonArray map&&map.Count==arr.Count){
   return Enumerable.Range(0,map.Count).Where(i=>Scalar(map[i],-1)==channel+1).ToArray();
  }
  return channel<arr.Count?[channel]:[];
 }
 static void VerifyStock(JsonNode result,JsonArray bodies,List<JsonNode> stock){
  foreach(var (i,part) in bodies.Select((b,i)=>(i,b))){
   if(part?["stock"] is not JsonObject settings)continue;
   var expected=stock[i];
   string label="Channel "+part.Str("number");
   if(result["filament_settings_id"] is not JsonArray names||names.Count<=i||First(names[i])!=expected.Str("name"))throw new Exception(label+" material changed during slicing. Check the selected preset.");
   if(settings["edits"] is not JsonObject edits)continue;
   foreach(var (key,_) in edits){
    var used=result[key] as JsonArray;
    var n=Scalar(expected[key],double.NaN);
    var indices=ValuesForChannel(result,key,i);
    if(used==null||indices.Length==0||!double.IsFinite(n)||indices.Any(q=>!(Math.Abs(n-Scalar(used[q],double.NaN))<=Math.Max(1e-5,Math.Abs(n)*.00001))))
     throw new Exception(label+" · the slicer did not preserve "+key.Replace('_',' ')+". Check the printer profile.");
   }
  }
 }
}
