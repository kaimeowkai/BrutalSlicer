using Android.App;
using Android.OS;
using Android.Content;
using Android.Content.PM;
using Android.Webkit;
using Android.Views;
using System.Text.Json;
using System.Text.Json.Nodes;
using Uri=Android.Net.Uri;
using View=Android.Webkit.WebView;
using Path=System.IO.Path;

[Activity(Label="Brutal Slicer",MainLauncher=true,Exported=true,LaunchMode=LaunchMode.SingleTask,
 ConfigurationChanges=ConfigChanges.ScreenSize|ConfigChanges.Orientation|ConfigChanges.KeyboardHidden|ConfigChanges.UiMode)]
public class MainActivity:Activity {
 internal View web=null!;
 Studio studio=null!;
 internal WebMessagePort? port;
 internal IValueCallback? chooser;
 internal TaskCompletionSource<string>? pick;
 internal string? export;
 protected override void OnCreate(Bundle? state){
  base.OnCreate(state);
#if DEBUG
  View.SetWebContentsDebuggingEnabled(true);
#endif
  web=new View(this);
  web.SetBackgroundColor(Android.Graphics.Color.Rgb(18,20,24));
  var holder=new Android.Widget.FrameLayout(this);holder.AddView(web);holder.SetOnApplyWindowInsetsListener(new Insets());
  SetContentView(holder);
  studio=new Studio(this);
  var settings=web.Settings;
  settings.JavaScriptEnabled=true;settings.DomStorageEnabled=true;
  settings.AllowFileAccess=false;settings.AllowContentAccess=false;
  settings.MediaPlaybackRequiresUserGesture=false;
  settings.MixedContentMode=MixedContentHandling.NeverAllow;
  settings.SetSupportMultipleWindows(true);
  web.SetWebViewClient(new Local(this,studio));web.SetWebChromeClient(new Chrome(this));
  web.LoadUrl("https://studio.invalid/index.html");
 }
 class Insets:Java.Lang.Object,Android.Views.View.IOnApplyWindowInsetsListener{
  public WindowInsets OnApplyWindowInsets(Android.Views.View? v,WindowInsets? w){
   if(w!=null)v?.SetPadding(w.SystemWindowInsetLeft,w.SystemWindowInsetTop,w.SystemWindowInsetRight,w.SystemWindowInsetBottom);
   return w!;
  }
 }
 class Messages(Studio studio):WebMessagePort.WebMessageCallback{
  public override void OnMessage(WebMessagePort? port,WebMessage? message){if(message?.Data is string data)studio.Receive(data);}
 }
 class Local(MainActivity a,Studio host):WebViewClient{
  public override bool ShouldOverrideUrlLoading(View? v,IWebResourceRequest? request)=>true;
  public override void OnPageFinished(View? v,string? url){
   if(url!="https://studio.invalid/index.html"||a.port!=null)return;
   var pair=v!.CreateWebMessageChannel()!;
   a.port=pair[0];a.port.SetWebMessageCallback(new Messages(host));
   v.PostWebMessage(new WebMessage("brutal-port",[pair[1]]),Uri.Parse("https://studio.invalid")!);
  }
  public override WebResourceResponse? ShouldInterceptRequest(View? v,IWebResourceRequest? request){
   var u=request?.Url;
   if(u?.Scheme=="https"&&u.Host is "studio.invalid" or "workshop.invalid"&&u.Path is string path&&!path.Contains("..")&&!path.Contains('\\')){
    string file=(u.Host=="workshop.invalid"?"ui/workshop":"ui")+path;
    string mime=Path.GetExtension(path).ToLowerInvariant() switch{
     ".html"=>"text/html",".css"=>"text/css",".js" or ".mjs"=>"application/javascript",".json"=>"application/json",".wasm"=>"application/wasm",".png"=>"image/png",".svg"=>"image/svg+xml",".ttf"=>"font/ttf",".woff2"=>"font/woff2",_=>"application/octet-stream"
    };
    try{
     var stream=path.StartsWith("/job/")&&u.Host=="studio.invalid"?host.ReadJob(path):a.Assets!.Open(file);
     return new WebResourceResponse(mime,null,200,"OK",new Dictionary<string,string>{{"Cache-Control","no-store"},{"X-Content-Type-Options","nosniff"}},stream);
    }catch{}
   }
   return new WebResourceResponse("text/plain","UTF-8",404,"Unavailable",null,new MemoryStream());
  }
 }
 class Chrome(MainActivity a):WebChromeClient{
  public override bool OnShowFileChooser(View? web,IValueCallback? cb,FileChooserParams? param){
   if(a.chooser!=null){cb?.OnReceiveValue(null);return true;}
   a.chooser=cb;a.Open(101,param?.Mode==ChromeFileChooserMode.OpenMultiple);return true;
  }
  public override bool OnConsoleMessage(ConsoleMessage? msg){
#if DEBUG
   Android.Util.Log.Info("BrutalApp",msg?.SourceId()+":"+msg?.LineNumber()+" "+msg?.Message()?.Take(240).Aggregate("",(s,c)=>s+c));
#endif
   return true;
  }
 }
 internal void Open(int id,bool multi=false){
  var intent=new Intent(Intent.ActionOpenDocument);intent.AddCategory(Intent.CategoryOpenable);
  intent.SetType("*/*");intent.PutExtra(Intent.ExtraAllowMultiple,multi);StartActivityForResult(intent,id);
 }
 internal void Export(string file){
  if(export!=null)throw new Exception("Finish saving the previous file.");
  export=file;var intent=new Intent(Intent.ActionCreateDocument);intent.AddCategory(Intent.CategoryOpenable);
  intent.SetType("application/octet-stream");intent.PutExtra(Intent.ExtraTitle,Path.GetFileName(file));StartActivityForResult(intent,103);
 }
 protected override async void OnActivityResult(int code,Result result,Intent? data){
  base.OnActivityResult(code,result,data);
  var uri=result==Result.Ok?data?.Data:null;
  if(code==101){
   var cb=chooser;chooser=null;
   var selected=new List<Uri>();
   if(result==Result.Ok&&data?.ClipData is {} clip)
    for(int i=0;i<clip.ItemCount;i++){if(clip.GetItemAt(i)?.Uri is { Scheme:"content" } item)selected.Add(item);}
   else if(uri?.Scheme=="content")selected.Add(uri);
   cb?.OnReceiveValue(selected.Count==0?null:Java.Lang.Object.FromArray(selected.ToArray()));return;
  }
  if(code==102){
   var source=pick;pick=null;
   if(uri?.Scheme!="content"){source?.TrySetResult("");return;}
   try{
    var file=Path.Combine(Studio.home,"Import-"+Guid.NewGuid().ToString("N")[..8]+".3mf");
    using(var input=ContentResolver!.OpenInputStream(uri)!)
    using(var output=File.Create(file)){await input.CopyToAsync(output);}
    source?.TrySetResult(file);
   }catch(Exception e){source?.TrySetException(e);}
  }
  if(code==103&&export is string path){
   export=null;
   try{
    if(uri?.Scheme!="content")return;
    using(var input=File.OpenRead(path))
    using(var output=ContentResolver!.OpenOutputStream(uri,"wt")!){await input.CopyToAsync(output);}
    studio.Send(new{type="note",text="Saved "+Path.GetFileName(path)});
   }catch(Exception e){studio.Send(new{type="error",text=e.Message});}
  }
 }
 public override void OnBackPressed()=>web.EvaluateJavascript("window.mobileBack()",null);
 protected override void OnDestroy(){studio.Shutdown();port?.Close();web.Destroy();base.OnDestroy();}
}
partial class Studio {
 internal static string root=>Android.App.Application.Context.FilesDir!.AbsolutePath;
 internal static string home=>Path.Combine(root,"Local");
 static string config=>Path.Combine(home,"studio.json");
 readonly MainActivity activity;
 internal Studio(MainActivity a){
  activity=a;Directory.CreateDirectory(home);Directory.CreateDirectory(presetDir);
  foreach(var f in new[]{"profiles.json","controls.json","checks.json","presets.zip","machine.json","process.json","filament.json"}){
   var dst=Path.Combine(presetDir,f);
   if(File.Exists(dst)&&File.Exists(Path.Combine(presetDir,"pack1")))continue;
   using var src=a.Assets!.Open("ui/"+f);using var output=File.Create(dst);src.CopyTo(output);
  }
  File.WriteAllText(Path.Combine(presetDir,"pack1"),"1");
  if(File.Exists(config))prefs=JsonSerializer.Deserialize<Settings>(File.ReadAllText(config))??new();
 }
 string? receiving;
 long receivedBytes;
 async Task ImportPlate(JsonNode r){
  var id=Guid.Parse(r.Str("id")).ToString("N");
  var dir=Path.Combine(home,"Imports",id);
  if(receiving!=id){Directory.CreateDirectory(dir);receivedBytes=0;receiving=id;}
  var path=Path.Combine(dir,ModelName(Path.GetFileNameWithoutExtension(r.Str("name")))+".3mf");
  var chunk=Convert.FromBase64String(r.Str("chunk"));receivedBytes+=chunk.Length;
  if(receivedBytes>128000000)throw new Exception("Plate exceeds 128 MB.");
  using(var file=new FileStream(path,FileMode.Append,FileAccess.Write))file.Write(chunk);
  if(!r.Yes("done"))return;
  receiving=null;
  await Add(path);Send(new{type="plateOpened",hash=plates.Last().hash});
 }
 internal void Shutdown(){foreach(var c in feeds.Values)c.Cancel();sliceStop?.Cancel();ReleaseLayers();}
 internal async void Receive(string data){
  try{
   var r=JsonNode.Parse(data)!;
   if(r.Str("action")=="background"){activity.MoveTaskToBack(true);return;}
   if(r.Str("action")=="importPlate"){await ImportPlate(r);return;}
   if(r.Str("action")=="engine"){ReceiveEngine(r);return;}
   await Dispatch(r);
  }catch(Exception ex){Send(new{type="error",text=Explain(ex)});}
 }
 internal void Send(object m){
  if(activity.IsDestroyed)return;
  var json=JsonSerializer.Serialize(m);
  activity.RunOnUiThread(()=>{if(!activity.IsDestroyed)activity.port?.PostMessage(new WebMessage(json));});
 }
 Task<string> Pick(string filter){
  if(activity.pick!=null)throw new Exception("Finish choosing a file.");
  activity.pick=new(TaskCreationOptions.RunContinuationsAsynchronously);activity.Open(102);return activity.pick.Task;
 }
 enum DialogResult {OK}
 sealed class SaveFileDialog:IDisposable {
  public string FileName="",DefaultExt="",Filter="";
  public bool RestoreDirectory;
  Studio? owner;
  public DialogResult ShowDialog(Studio studio){
   owner=studio;var dir=Path.Combine(studio.activity.CacheDir!.AbsolutePath,Guid.NewGuid().ToString("N"));Directory.CreateDirectory(dir);
   FileName=Path.Combine(dir,Path.GetFileName(FileName));return DialogResult.OK;
  }
  public void Dispose(){if(File.Exists(FileName))owner!.activity.Export(FileName);}
 }
}
