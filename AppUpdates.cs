using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

partial class Studio {
 const string releaseBase="https://github.com/kaimeowkai/BrutalSlicer/releases/";
 const string verificationKey="MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEKoHYfrrCrQMsZTaAeKQpZR3ZuF7gbJqAo0hT708ppqA9kxsbJdvB/JB+FY2Rn04xLPhVK3/hHly6AXsaS4xH6Q==";
 static readonly Version installedVersion=typeof(Studio).Assembly.GetName().Version!;
 record ReleaseInfo(string version,long size,string sha256,string signature);
 static string UpdatesPath=>Path.Combine(home,"Updates");
 static ReleaseInfo ReadManifest(byte[] data){
  var info=JsonSerializer.Deserialize<ReleaseInfo>(data)??throw new InvalidDataException();
  if(!Regex.IsMatch(info.version,@"\A[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}\z")||info.size is <1 or >400000000||
     !Regex.IsMatch(info.sha256,@"\A[A-F0-9]{64}\z"))throw new InvalidDataException();
  using var signer=ECDsa.Create();
  signer.ImportSubjectPublicKeyInfo(Convert.FromBase64String(verificationKey),out _);
  var payload=System.Text.Encoding.ASCII.GetBytes(FormattableString.Invariant($"BrutalSlicer-win-x64|{info.version}|{info.size}|{info.sha256}"));
  if(!signer.VerifyData(payload,Convert.FromBase64String(info.signature),HashAlgorithmName.SHA256))throw new InvalidDataException("Invalid signature.");
  return info;
 }
 static async Task<bool> FetchRelease(string name,Stream dst,long limit,CancellationToken stop){
  using var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){Timeout=TimeSpan.FromSeconds(45)};
  http.DefaultRequestHeaders.UserAgent.ParseAdd("BrutalSlicer-Updates/1");
  var uri=new Uri(releaseBase+name);
  for(int n=0;n<5&&ReleaseHost(uri);n++){
   using var response=await http.GetAsync(uri,HttpCompletionOption.ResponseHeadersRead,stop);
   if(response.StatusCode==HttpStatusCode.NotFound)return false;
   if((int)response.StatusCode is >=300 and <400 && response.Headers.Location is Uri next){uri=new Uri(uri,next);continue;}
   response.EnsureSuccessStatusCode();
   if(response.Content.Headers.ContentLength>limit)throw new InvalidDataException();
   using var input=await response.Content.ReadAsStreamAsync(stop);
   var buf=new byte[65536];
   for(;;){
    var got=await input.ReadAsync(buf,stop);if(got==0)return true;
    if(dst.Length+got>limit)throw new InvalidDataException();
    await dst.WriteAsync(buf.AsMemory(0,got),stop);
   }
  }
  throw new InvalidDataException();
 }
 CancellationTokenSource? appFetch;
 bool closingApp;
 string updateNote="";
 ReleaseInfo? pendingRelease;
 MemoryStream? pendingPackage;
 readonly System.Windows.Forms.Timer daily=new(){Interval=86400000};
 void UpdateNotice(string? text=null){
  if(text!=null)updateNote=text;
  Send(new{type="appUpdate",enabled=prefs.automaticUpdates,staged=pendingRelease!=null,busy=appFetch!=null,
   message=updateNote.Length>0?updateNote:prefs.automaticUpdates?"Automatic updates enabled.":"Automatic updates disabled. Check manually at any time."});
 }
 void WatchUpdates(){
  if(test)return;
  daily.Tick+=async(_,_)=>{if(prefs.automaticUpdates)await CheckRelease();};
  daily.Start();
  if(prefs.automaticUpdates)_=CheckRelease();
 }
 void SetUpdates(bool enabled){
  if(enabled==prefs.automaticUpdates){UpdateNotice();return;}
  prefs.automaticUpdates=enabled;
  try{Save();}catch{prefs.automaticUpdates=!enabled;UpdateNotice("Could not save your preference.");return;}
  appFetch?.Cancel();pendingPackage?.Dispose();pendingPackage=null;pendingRelease=null;
  UpdateNotice(enabled?"Automatic updates enabled.":"Automatic updates disabled. No automatic install is pending.");
  if(enabled)_=CheckRelease();
 }
 static void ValidateBundle(Stream src,ReleaseInfo r){
  src.Position=0;
  if(src.Length!=r.size||Convert.ToHexString(SHA256.HashData(src))!=r.sha256)throw new InvalidDataException("Incorrect download.");
  src.Position=0;
 }
 async Task CheckRelease(){
  if(test){UpdateNotice("Offline test mode.");return;}
  if(appFetch!=null||pendingRelease!=null){UpdateNotice();return;}
  using var source=appFetch=new CancellationTokenSource(TimeSpan.FromMinutes(6));
  var stop=source.Token;
  UpdateNotice("Checking signed releases on GitHub…");
  try{
   using var doc=new MemoryStream();
   if(!await FetchRelease("latest/download/BrutalSlicer-win-x64.json",doc,4096,stop)){
    updateNote="No signed release is available on this channel.";return;
   }
   var info=ReadManifest(doc.ToArray());
   if(Version.Parse(info.version+".0")<=installedVersion){updateNote="No newer signed release.";return;}
   if(!prefs.automaticUpdates){updateNote="Version "+info.version+" available. Enable automatic updates to install on exit.";return;}
   UpdateNotice("Downloading "+info.version+"…");
   var file=new MemoryStream((int)info.size);
   if(!await FetchRelease("download/v"+info.version+"/BrutalSlicer-win-x64.zip",file,info.size,stop))throw new InvalidDataException();
   await Task.Run(()=>ValidateBundle(file,info),stop);
   stop.ThrowIfCancellationRequested();
   if(!prefs.automaticUpdates||closingApp)return;
   pendingRelease=info;pendingPackage=file;
   updateNote="Version "+info.version+" verified. It will install after you close the app.";
  }catch(OperationCanceledException){if(prefs.automaticUpdates)updateNote="Update check timed out. Try again later.";}
  catch(HttpRequestException){updateNote="GitHub is unavailable. You can keep working offline.";}
  catch{updateNote="Could not verify or stage the update. Your current version is unchanged.";}
  finally{appFetch=null;if(!closingApp)UpdateNotice();}
 }
 static void CheckFolder(string folder){
  for(var d=new DirectoryInfo(folder);d!=null;d=d.Parent)
   if(d.Exists&&(d.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException("Redirected folder.");
 }
 static bool AppEntry(string name){
  string[] segments=name.Split('/');
  if(segments.Any(s=>s.Length==0||s is "." or ".."||s.EndsWith('.')||s.EndsWith(' ')||s.IndexOfAny(Path.GetInvalidFileNameChars())>=0))return false;
  return name is "Brutal Slicer.exe" or "Start here.txt" or "Source.zip" || (segments.Length>1&&segments[0] is "ui" or "Notices");
 }
 static void UnpackApp(Stream stream,string dest){
  using var zip=new ZipArchive(stream,ZipArchiveMode.Read,true);
  var paths=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
  long remain=800000000;
  foreach(var entry in zip.Entries){
   string n=entry.FullName;
   if(!AppEntry(n)||!paths.Add(n)||paths.Count>10000||entry.Length>remain)throw new InvalidDataException("Invalid application entry.");
   remain-=entry.Length;
   var target=Path.GetFullPath(n,dest);
   if(!target.StartsWith(Path.TrimEndingDirectorySeparator(dest)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
   Directory.CreateDirectory(Path.GetDirectoryName(target)!);entry.ExtractToFile(target);
  }
  foreach(string n in new[]{"Brutal Slicer.exe","ui/index.html","ui/studio.js","ui/workshop/index.html","ui/app.js","Source.zip"})
   if(!paths.Contains(n))throw new InvalidDataException("Incomplete package.");
 }
 static void ReplaceApp(string install,string stage,string backup){
  CheckFolder(install);CheckFolder(backup);CheckFolder(stage);
  var swapped=new Stack<Action>();
  try{
   foreach(string n in new[]{"ui","Notices","Source.zip","Start here.txt","Brutal Slicer.exe"}){
    string from=Path.Combine(stage,n),to=Path.Combine(install,n),old=Path.Combine(backup,n);
    if(Directory.Exists(from)){
     CheckFolder(to);
     if(Directory.Exists(to)){Directory.Move(to,old);swapped.Push(()=>Directory.Move(old,to));}
     Directory.Move(from,to);swapped.Push(()=>Directory.Move(to,from));
    }else if(File.Exists(from)){
     if(File.Exists(to)){File.Move(to,old);swapped.Push(()=>File.Move(old,to));}
     File.Move(from,to);swapped.Push(()=>File.Move(to,from));
    }
   }
  }catch{while(swapped.TryPop(out var undo))undo();throw;}
 }
 // Called after Application.Run exits, while the single-instance mutex is
 // still held. Rename the old image into a backup on the same volume.
 void FinishAppUpdate(){
  closingApp=true;daily.Stop();appFetch?.Cancel();
  if(test||!prefs.automaticUpdates||pendingRelease==null||pendingPackage==null)return;
  try{
   var info=pendingRelease;
   if(Path.GetFileName(Environment.ProcessPath)!="Brutal Slicer.exe")throw new InvalidDataException();
   ValidateBundle(pendingPackage,info);
   CheckFolder(UpdatesPath);
   var stage=Directory.CreateDirectory(Path.Combine(UpdatesPath,"new-"+Guid.NewGuid())).FullName;
   UnpackApp(pendingPackage,stage);
   if(FileVersionInfo.GetVersionInfo(Path.Combine(stage,"Brutal Slicer.exe")).FileVersion!=info.version+".0")throw new InvalidDataException();
   var backup=Directory.CreateDirectory(Path.Combine(UpdatesPath,"previous-"+Guid.NewGuid())).FullName;
   ReplaceApp(root,stage,backup);
  }catch(Exception e){MessageBox.Show("App update failed. Check the app directory and Local\\Updates before retrying.\n"+e.Message);}
 }
}
