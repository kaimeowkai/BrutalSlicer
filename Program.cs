using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using System.Text.RegularExpressions;

record EventItem(string time,string text);
record Settings{
 public bool automaticUpdates{get;set;}
 public List<Observer> hosts{get;set;}=[];
 public Unit[] units{get;set;}=[new("Printer 1","",""),new("Printer 2","","")];
 public List<string> files{get;set;}=[];
 public HashSet<string> stars{get;set;}=[];
 public List<SentPlate> sent{get;set;}=[];
 public bool queueUpgraded{get;set;}
 public List<EventItem> events{get;set;}=[];
 public string style{get;set;}="{}";
}
partial class Studio:Form{
 static readonly string root=AppContext.BaseDirectory;
 static readonly string home=Path.Combine(root,Environment.GetCommandLineArgs().Contains("--verify")?"Verification":"Local");
 static readonly string config=Path.Combine(home,"studio.json");
 static string Engine=>Path.Combine(root,"Orca","orca-slicer.exe");
 readonly WebView2 web=new(){Dock=DockStyle.Fill};
 Settings prefs=new();
 readonly List<Plate> plates=[];
 readonly string?[] lastState=new string?[2];
 readonly HashSet<int> busy=[];
 readonly HashSet<int> polling=[];
 readonly Dictionary<int,CancellationTokenSource> feeds=[];
 bool scanning,slicing,loading;
 readonly DateTime[] cooldown=[DateTime.MinValue,DateTime.MinValue];
 CoreWebView2Frame? cadFrame;
 readonly bool test;
 [STAThread] static void Main(string[] args){
  ApplicationConfiguration.Initialize();
  using var mutex=new Mutex(true,"Local\\BrutalSlicerDesk2026"+(args.Contains("--verify")?"Test":""),out bool first);
  if(!first){MessageBox.Show("Brutal Slicer is already running. Select it on the taskbar.");return;}
  var app=new Studio(args.Contains("--verify"));
  Application.Run(app);
  app.FinishAppUpdate();
 }
 public Studio(bool verify){
  test=verify;Text="Brutal Slicer   /   Multi-printer workspace";BackColor=Color.FromArgb(19,21,25);
  StartPosition=FormStartPosition.CenterScreen;Size=new Size(1410,920);MinimumSize=new Size(940,680);
  if(File.Exists(Path.Combine(root,"ui","app.ico")))Icon=new Icon(Path.Combine(root,"ui","app.ico"));
  if(test){ShowInTaskbar=false;StartPosition=FormStartPosition.Manual;Location=new Point(-5000,0);}
  Controls.Add(web);
  Shown+=async(_,_)=>{try{await Init();}catch(Exception ex){if(test)File.WriteAllText(Path.Combine(root,"failure.txt"),ex.ToString());else MessageBox.Show(ex.Message,"Startup");Close();}};
  FormClosing+=(_,e)=>{if(prepCancel!=null){prepCancel.Cancel();e.Cancel=true;return;}if((slicing||busy.Count!=0)&&!test){e.Cancel=true;MessageBox.Show("Please wait for the current operation to finish.");return;}foreach(var c in feeds.Values)c.Cancel();ReleaseLayers();};
 }
 async Task Init(){
  Directory.CreateDirectory(home);
  if(File.Exists(config))prefs=JsonSerializer.Deserialize<Settings>(File.ReadAllText(config))??new();
  var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(home,"View"),new CoreWebView2EnvironmentOptions("--disable-background-networking"));
  await web.EnsureCoreWebView2Async(env);
  var core=web.CoreWebView2;
  core.Settings.AreDefaultContextMenusEnabled=false;core.Settings.AreDevToolsEnabled=false;core.Settings.IsPasswordAutosaveEnabled=false;core.Settings.IsGeneralAutofillEnabled=false;
  core.SetVirtualHostNameToFolderMapping("studio.invalid",Path.Combine(root,"ui"),CoreWebView2HostResourceAccessKind.Deny);
  core.SetVirtualHostNameToFolderMapping("workshop.invalid",Path.Combine(root,"ui","workshop"),CoreWebView2HostResourceAccessKind.DenyCors);
  if(test)core.FrameCreated+=(_,e)=>cadFrame=e.Frame;
  core.FrameNavigationStarting+=(_,e)=>e.Cancel=e.Uri!="https://workshop.invalid/index.html"&&e.Uri!="https://workshop.invalid/index.html?part=1"&&e.Uri!="about:blank";
  core.NavigationStarting+=(_,e)=>e.Cancel=e.Uri!="https://studio.invalid/index.html";
  core.NewWindowRequested+=(_,e)=>e.Handled=true;
  core.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;
  core.WebMessageReceived+=async(_,e)=>{
   if(e.Source!="https://studio.invalid/index.html")return;
   try{await Dispatch(JsonNode.Parse(e.WebMessageAsJson)!);}catch(Exception ex){Send(new{type="error",text=Explain(ex)});}
  };
  core.Navigate("https://studio.invalid/index.html");
 }
 static string Explain(Exception e)=>e switch{
  TaskCanceledException or HttpRequestException=>"No local reply. Check Wi-Fi, the IP address and LAN Only mode. A timed-out command may still have arrived.",
  System.Security.Cryptography.CryptographicException=>"Enter the LAN Printer ID again under your Windows account.",
  _=>e.Message
 };
 void Send(object m){if(!IsDisposed&&!Disposing&&web.CoreWebView2!=null)web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(m));}
 void Save(){if(test)return;File.WriteAllText(config+".tmp",JsonSerializer.Serialize(prefs));File.Move(config+".tmp",config,true);}
 void Log(string text){
  prefs.events.Insert(0,new(DateTime.Now.ToString("MMM d  •  h:mm:ss tt"),text));prefs.events=prefs.events.Take(200).ToList();Save();
  Send(new{type="history",events=prefs.events});Send(new{type="note",text});
 }
 void Devices()=>Send(new{type="devices",units=prefs.units.Select(u=>u.Public()),style=prefs.style});
 void Queue()=>Send(new{type="queue",plates,prefs.stars,sent=prefs.sent.Select(x=>new{x.hash,x.name,x.printer,x.time,x.start}),loading});
 void Stop(int i){if(feeds.Remove(i,out var c)){c.Cancel();}Send(new{type="stopped",i});}
 async Task Watch(int i,Unit p){
  if(feeds.Remove(i,out var previous))previous.Cancel();var c=new CancellationTokenSource();feeds[i]=c;
  while(!c.IsCancellationRequested&&!IsDisposed){
   try{
    await Lan.Frames(p,data=>{if(!c.IsCancellationRequested&&WindowState!=FormWindowState.Minimized)Send(new{type="frame",i,image=Convert.ToBase64String(data)});},c.Token);
   }catch{if(!c.IsCancellationRequested){Send(new{type="videoError",i});await Task.Delay(5000);}}
  }
  c.Dispose();
 }
 async Task Poll(int i){
  var p=prefs.units[i];if(p.key==""||busy.Contains(i)||!polling.Add(i))return;
  try{var d=await Lan.Detail(p);if(prefs.units[i]==p&&!busy.Contains(i)){
    var state=d.Str("status");
    if(lastState[i]!=state){
     if(lastState[i]!=null)Log(p.name+" • "+state+" • "+d.Str("printFileName"));
     lastState[i]=state;
    }
    Send(new{type="detail",i,data=Lan.Status(d)});
   }}
  catch(Exception ex){if(prefs.units[i]==p)Send(new{type="offline",i,text=Explain(ex)});}
  finally{polling.Remove(i);}
 }
 async Task Find(bool initial){
  if(scanning)return;scanning=true;
  try{
   var found=await Lan.Discover();
   foreach(var p in prefs.units.ToArray()){
    int i=Array.IndexOf(prefs.units,p);
    if(i>=0&&!busy.Contains(i)&&found.TryGetValue(p.serial,out var match)&&match.ip!=p.ip){
     Stop(i);prefs.units[i]=p with {ip=match.ip};Save();
    }
   }
   Devices();Send(new{type="found",items=found.Select(kv=>new{serial=kv.Key,ip=kv.Value.ip,label=kv.Value.label})});
   if(!initial)Log(found.Count==0?"No discovery replies. Enter the address manually.":$"Wi-Fi discovery found {found.Count} printer(s).");
  }finally{scanning=false;Send(new{type="scanEnd"});}
 }
 async Task Add(string path,bool silent=false){
  var plate=await Task.Run(()=>Plate.Load(path));plates.RemoveAll(p=>p.hash==plate.hash||p.path==path);plates.Add(plate);
  if(!silent){prefs.files=plates.Select(p=>p.path).ToList();Log("Added "+plate.name+" to the local queue.");}
  Queue();
 }
 string Pick(string filter){
  using var dlg=new OpenFileDialog{Filter=filter,CheckFileExists=true,RestoreDirectory=true};
  return dlg.ShowDialog(this)==DialogResult.OK?dlg.FileName:"";
 }
 static void ApplyAcceleration(ProcessStartInfo a){
  foreach(var v in new[]{"--default-acceleration=4500","--outer-wall-acceleration=2550","--inner-wall-acceleration=2550","--bridge-acceleration=500","--sparse-infill-acceleration=500","--internal-solid-infill-acceleration=3500","--initial-layer-acceleration=250","--initial-layer-travel-acceleration=500","--top-surface-acceleration=500","--travel-acceleration=4500","--accel-to-decel-enable=0"})a.ArgumentList.Add(v);
 }
 ProcessStartInfo Orca(){
  if(!File.Exists(Engine))throw new Exception("Keep the Orca folder beside Brutal Slicer.");
  Directory.CreateDirectory(Path.Combine(home,"OrcaProfiles"));
  var a=new ProcessStartInfo(Engine){WorkingDirectory=home,UseShellExecute=false};
  a.ArgumentList.Add("--datadir");a.ArgumentList.Add(Path.Combine(home,"OrcaProfiles"));return a;
 }
 async Task Slice(int plate,bool defaults,bool contour){
  if(slicing||plate<1||plate>36)return;
  var path=Pick("Trusted Orca project (*.3mf)|*.3mf");if(path=="")return;
  bool ad5x=false,useTrees=false,manual=false;
  using(var zip=System.IO.Compression.ZipFile.OpenRead(path)){
   var ent=zip.GetEntry("Metadata/project_settings.config");
   if(ent==null||ent.Length>5000000)throw new Exception("Open the file in OrcaSlicer and save with complete machine, process and filament presets.");
   using var stream=ent.Open();var j=JsonNode.Parse(stream);
   ad5x=Plate.IsAD5X(j.Str("printer_model"));
   useTrees=contour&&ad5x&&j.Yes("enable_support")&&Scalar(j?["nozzle_diameter"],0)==.4
    &&j?["filament_type"] is JsonArray materials&&materials.Count>0&&materials.All(t=>t?.ToString()=="PLA");
   manual=j.Str("support_type").EndsWith("(manual)",StringComparison.Ordinal);
   if(string.IsNullOrWhiteSpace(j.Str("printer_model"))||j?["post_process"]?.ToString().Trim(' ','[',']','\r','\n','"') is {Length:>0})throw new Exception("Quick slice requires a trusted printer project without post-processing scripts.");
  }
  BeginSlice();
  try{
   var pathOut=Path.Combine(home,"Slices");Directory.CreateDirectory(pathOut);
   var name=Path.GetFileNameWithoutExtension(path)+$" P{plate} {DateTime.Now:yyyyMMdd-HHmmss}.gcode.3mf";
   var a=Orca();a.CreateNoWindow=true;a.WindowStyle=ProcessWindowStyle.Hidden;
   a.RedirectStandardOutput=true;a.RedirectStandardError=true;
   foreach(string arg in new[]{"--slice",plate.ToString(),"--outputdir",pathOut,"--export-3mf",name})a.ArgumentList.Add(arg);
   if(defaults&&ad5x)ApplyAcceleration(a);
   if(useTrees)ContourTrees(a,manual);
   a.ArgumentList.Add(path);
   Stage(useTrees?"Shaping hollow tree bases around the first layer":"Slicing project");
   var (exit,result)=await EngineTask(a);
   File.WriteAllText(Path.Combine(pathOut,name+".log"),result);
   var sliced=Path.Combine(pathOut,name);
   if(exit!=0||!File.Exists(sliced))throw new Exception("Slice failed. Check the plate number or open the project in OrcaSlicer. See Local\\Slices.");
   if(Regex.IsMatch(result,@"(?i)error:|critical: 1"))throw new Exception("Orca reported a slicing error. Inspect the supports in OrcaSlicer. Output held in Local\\Slices, outside the queue.");
   Stage("Checking plate");QueueResults(await Task.Run(()=>Plate.Load(sliced)));
  }catch(OperationCanceledException)when(sliceStop?.IsCancellationRequested==true){}finally{EndSlice();}
 }
 async Task Dispatch(JsonNode r){
  string action=r.Str("action");int i=int.TryParse(r.Str("i"),out int x)?x:0;
  if(i<0||i>1)return;
  var u=prefs.units[i];
  if(action=="appUpdateStatus"){UpdateNotice();return;}
  if(action=="appUpdatePreference"){SetUpdates(r.Yes("enable"));return;}
  if(action=="appUpdateCheck"){await CheckRelease();return;}
  if(action=="cancelLocal"){CancelLocal(r);return;}
  if(action=="letterPaths"){
   int t=(int)Scalar(r["ticket"],0);
   try{var result=await Task.Run(()=>LetterPaths(r));Send(new{type="letterPaths",ticket=t,result});}
   catch(Exception e){Send(new{type="letterPaths",ticket=t,text=Explain(e)});}
   return;
  }
  if(action=="readModel"){
   int t=(int)Scalar(r["ticket"],0);
   try{
    var data=r.Str("data");
    if(data.Length>44739244)throw new InvalidDataException("Choose a 3MF smaller than 32 MB.");
    var result=await Task.Run(()=>{using var stream=new MemoryStream(Convert.FromBase64String(data));return new ModelReader().Read(stream);});
    Send(new{type="importMesh",ticket=t,result});
   }catch(Exception e){Send(new{type="importMesh",ticket=t,text="3MF import failed. "+Explain(e)});}
   return;
  }
  if(action=="brandIcon"){SetBrand(r);return;}
  if(action=="init"){
   Devices();HostList();Send(new{type="history",events=prefs.events});
   if(test){try{await Verify();}catch(Exception e){File.WriteAllText(Path.Combine(root,"failure.txt"),e.ToString());}finally{Close();}return;}
   if(Environment.GetCommandLineArgs().Contains("--workshop"))Send(new{type="openWorkshop"});
   WatchUpdates();
   loading=true;try{foreach(var f in prefs.files.ToArray())try{await Add(f,true);}catch(Exception ex){Log("Unavailable plate • "+Path.GetFileName(f)+" • "+Explain(ex));}}finally{loading=false;}
   UpgradeQueue();Queue();await Find(true);await Task.WhenAll(Poll(0),Poll(1));return;
  }
  if(action=="modelSlice"&&(!test||Environment.GetEnvironmentVariable("BRUTAL_TEST_CAD")=="1")){
   try{await ModelSlice(r);}catch(Exception ex){Send(new{type="designError",text=Explain(ex)});if(test)File.WriteAllText(Path.Combine(root,"cadFailure.txt"),ex.ToString());}return;
  }
  if(action=="profileSlice" && (!test||Environment.GetEnvironmentVariable("BRUTAL_TEST_CAD")=="1")){
   try{await ProfileSlice(r);}catch(Exception ex){Send(new{type="designError",text=Explain(ex)});if(test)File.WriteAllText(Path.Combine(root,"profileFailure.txt"),ex.ToString());}return;
  }
  if(action is "comparePreset" or "validatePreset" or "writePreset"){
   var ticket=action=="writePreset"?"export":r.Str("ticket");
   try{
    if(action=="writePreset"){if(!test)SavePreset(r);return;}
    ValidPreset(r);
    if(action=="comparePreset")ShowValues(r);else Send(new{type="presetValid",ticket});
   }catch(Exception ex){Send(new{type="presetProblem",text=Explain(ex),ticket});}
   return;
  }
  if(action=="values"){ShowValues(r);return;}
  if(action=="starPlate"){StarPlate(r.Str("hash"),r.Yes("keep"));return;}
  if(action=="restorePlate"){await RestorePlate(r.Str("hash"));return;}
  if(test&&action is not ("earlyTrace" or "pairPage" or "motion" or "transition" or "moves" or "layers" or "unload"))return;
  switch(action){
   case "modCheck":case "modGuide":case "modPrepare":case "modFolder":case "modStop":await ModPreparation(action);return;
   case "hostNew":case "hostPoll":case "hostForget":await HostAction(r);return;
   case "saveAssembly":SaveAssembly(r);return;
   case "exportParts":ExportParts(r);return;
   case "openEditor":Editor(r);return;
   case "gcodeExport":ExportGcode(r.Str("hash"));return;
   case "exportGeometry":{
    var format=r.Str("format");
    if(format is not ("off" or "obj" or "amf" or "ply" or "step" or "svg" or "dxf" or "glb" or "gltf" or "stl"))throw new InvalidDataException();
    byte[] content=Convert.FromBase64String(r.Str("bytes"));
    if(content.Length is <1 or >100000000)throw new InvalidDataException("Choose a smaller model.");
    using var dlg=new SaveFileDialog{FileName=ModelName(r.Str("name"))+"."+format,DefaultExt=format,RestoreDirectory=true,Filter=format.ToUpperInvariant()+"|*."+format};
    if(dlg.ShowDialog(this)!=DialogResult.OK)return;
    if(!Path.GetExtension(dlg.FileName).Equals("."+format,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("Keep the selected file extension.");
    File.WriteAllBytes(dlg.FileName,content);Log("Exported "+Path.GetFileName(dlg.FileName));return;
   }
   case "designSave":SaveDesign(r);return;
   case "layers":await LoadLayers(r.Str("hash"),int.Parse(r.Str("ticket")));return;
   case "earlyTrace":if(paths?.hash==r.Str("hash")&&paths.ticket==int.Parse(r.Str("ticket")))Send(paths.Trace(r));return;
   case "pairPage":if(paths?.hash==r.Str("hash")&&paths.ticket==int.Parse(r.Str("ticket")))Send(paths.BrowsePair(r));return;
   case "motion":if(paths?.hash==r.Str("hash")&&paths.ticket==int.Parse(r.Str("ticket")))Send(paths.MotionPage(int.Parse(r.Str("layer")),int.Parse(r.Str("offset"))));return;
   case "transition":if(paths?.hash==r.Str("hash")&&paths.ticket==int.Parse(r.Str("ticket")))Send(paths.Transition(int.Parse(r.Str("index")),Scalar(r["distance"],0),Scalar(r["blend"],0)));return;
   case "moves":if(paths?.hash==r.Str("hash")&&paths.ticket==int.Parse(r.Str("ticket")))Send(paths.Chunk(int.Parse(r.Str("offset")),int.Parse(r.Str("limit"))));return;
   case "unload":ReleaseLayers();return;
   case "exportPlate":ExportPlate(r.Str("hash"));return;
   case "discover":await Find(false);return;
   case "redetect":await Find(true);return;
   case "refresh":await Poll(i);return;
   case "style":prefs.style=r["prefs"]!.ToJsonString();Save();return;
   case "folder":Process.Start(new ProcessStartInfo("explorer.exe"){ArgumentList={home}});return;
   case "orca":case "edit":{
    var a=Orca();if(action=="edit"){var path=Pick("Projects and models|*.3mf;*.stl;*.step;*.stp;*.obj;*.amf");if(path=="")return;a.ArgumentList.Add(path);}
    Process.Start(a);return;}
   case "slice":await Slice(int.Parse(r.Str("plate")),r.Yes("defaults"),r.Yes("contour"));return;
   case "add":if(!loading){var path=Pick("Sliced plate|*.3mf");if(path!="")await Add(path);}return;
   case "remove":if(!loading&&busy.Count==0){plates.RemoveAll(p=>p.hash==r.Str("hash"));prefs.stars.Remove(r.Str("hash"));prefs.files=plates.Select(p=>p.path).ToList();Save();Queue();}return;
   case "stop":Stop(i);return;
   case "watch":Lan.Check(u);_=Watch(i,u);return;
  }
  if(!busy.Add(i))return;
  Send(new{type="busy",i,value=true});
  try{
   if(action=="pair"){
    string serial=r.Str("serial").Trim(),name=r.Str("name").Trim(),code=r.Str("code").Trim();
    if(name.Length is <1 or >36)throw new Exception("Give this printer a short name.");
    if(prefs.units[1-i].serial==serial||prefs.units[1-i].ip==r.Str("ip"))throw new Exception("This printer is already assigned to the other panel.");
    if(code!=""&&(code.Equals(serial,StringComparison.OrdinalIgnoreCase)||code.Equals(name,StringComparison.OrdinalIgnoreCase)||code==serial[^Math.Min(serial.Length,4)..]))
     throw new Exception("Use the LAN Printer ID on the Network Mode screen, separate from the name and serial number.");
    if(string.IsNullOrEmpty(code)&&u.key=="")throw new Exception("Enter the Printer ID shown below LAN Only on this printer.");
    var fresh=new Unit(name,r.Str("ip").Trim(),serial).Protect(code==""&&serial==u.serial&&r.Str("ip").Trim()==u.ip?u.Code():code);
    var detail=await Lan.Detail(fresh);
    Stop(i);lastState[i]=null;prefs.units[i]=fresh;Save();Devices();Send(new{type="paired",i,data=Lan.Status(detail)});Log(name+" connected locally.");return;
   }
   if(action=="name"){
    string label=r.Str("name").Trim();
    if(label.Length is <1 or >36)throw new Exception("Name must have 1-36 characters.");
    prefs.units[i]=u with {name=label};Save();Devices();Log("Panel renamed to "+label);return;
   }
   if(action=="forget"){Stop(i);prefs.units[i]=u with{key=""};Save();Devices();return;}
   var d=await Lan.Detail(u);
   if(action=="upload"){
    if(loading)throw new Exception("Wait for the queue to finish loading.");
    if(cooldown[i]>DateTime.Now)throw new Exception("Check the printer for the previous transfer before sending again.");
    var p=plates.SingleOrDefault(t=>t.hash==r.Str("hash"))??throw new Exception("Plate left the queue. Reopen it from Sent if needed.");
    cooldown[i]=DateTime.Now.AddSeconds(45);
    await SendPlate(p,u,d,r);cooldown[i]=DateTime.Now.AddSeconds(45);
   }else{
    if(action is not ("on" or "off" or "enableCamera")&&(r.Str("job")!=d.Str("printFileName")||r.Str("state")!=d.Str("status")))throw new Exception("Job changed. Review the new status.");
    var payload=Lan.Payload(action,int.TryParse(r.Str("value"),out int value)?value:-1,d.Str("status"));
    await Lan.Post(u,"control",payload);await Task.Delay(850);
    var after=await Lan.Detail(u);Send(new{type="detail",i,data=Lan.Status(after)});
    if(action is "on" or "off"&&after.Str("lightStatus")!=(action=="on"?"open":"close"))throw new Exception("Light state not confirmed. Check the LED and refresh.");
    Log(u.name+" • "+(action is "on" or "off"?"Light "+action+" confirmed":action+" requested. Check the live status."));
   }
  }catch(Exception e){Log(u.name+" • "+Explain(e));Send(new{type="error",i,text=Explain(e)});}
  finally{busy.Remove(i);Send(new{type="busy",i,value=false});await Poll(i);}
 }
}

