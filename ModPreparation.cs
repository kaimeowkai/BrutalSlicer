using System.Diagnostics;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json.Nodes;

// Optional PC-only download. No device, USB, installer, factory-image or
// extraction code. A newer or replaced release requires a new reviewed pin.
partial class Studio {
 const string modGuide="https://github.com/ghzserg/zmod/blob/main/docs/en/Setup.md";
 const string modApi="https://api.github.com/repos/ghzserg/zmod/releases/latest";
 const string modVersion="1.7.8",modName="AD5X-zmod-"+modVersion+".tgz";
 const string modUrl="https://github.com/ghzserg/zmod/releases/download/"+modVersion+"/"+modName;
 const long modSize=134174720;
 const string modSha="85e03e8e0d6e2cd4d58f5a41de71db74991aa8fce19f6984ac94b6b204a3e8dd";
 CancellationTokenSource? prepCancel;
 static void ValidateRelease(JsonNode? meta){
  if(meta is null||meta.Str("tag_name")!=modVersion||meta["prerelease"]?.GetValue<bool>()!=false||meta["draft"]?.GetValue<bool>()!=false)
   throw new InvalidDataException("The release has changed. Stop here and review the current project guide.");
  var assets=meta["assets"]?.AsArray().Where(a=>a.Str("name")==modName).ToList();
  if(assets?.Count!=1||assets[0].Str("browser_download_url")!=modUrl||assets[0].Str("digest")!="sha256:"+modSha||Scalar(assets[0]?["size"],0)!=modSize)
   throw new InvalidDataException("The AD5X archive no longer matches the expected release. No file was prepared.");
 }
 static string PrepFolder(){
  var folder=Path.GetFullPath(Path.Combine(home,"AD5X preparation",modVersion));
  var rootDir=Path.GetPathRoot(folder);
  if(rootDir==null||folder.StartsWith(@"\\")||new DriveInfo(rootDir).DriveType!=DriveType.Fixed)
   throw new InvalidOperationException("File preparation is available on a local fixed drive only.");
  for(var d=new DirectoryInfo(folder);d!=null;d=d.Parent)
    if(d.Exists&&(d.Attributes&FileAttributes.ReparsePoint)!=0)
     throw new InvalidOperationException("File preparation requires a local folder without redirects.");
  return folder;
 }
 static bool ReleaseHost(Uri u)=>u.Scheme=="https"&&u.IsDefaultPort&&u.UserInfo.Length==0&&
  u.Host is "github.com" or "release-assets.githubusercontent.com" or "objects.githubusercontent.com";
 static async Task<HttpResponseMessage> GetArchive(HttpClient http,CancellationToken stop){
  var url=new Uri(modUrl);
  for(int i=0;i<5;i++){
   if(!ReleaseHost(url))throw new InvalidDataException("Unexpected release location.");
   var res=await http.GetAsync(url,HttpCompletionOption.ResponseHeadersRead,stop);
   if(res.StatusCode==HttpStatusCode.OK)return res;
   using(res){
    if((int)res.StatusCode is not (301 or 302 or 303 or 307 or 308)||res.Headers.Location is not Uri next)
     throw new HttpRequestException("The project download was unavailable.");
    url=new Uri(url,next);
   }
  }
  throw new HttpRequestException("Too many redirects.");
 }
 static async Task CheckBytes(Stream source,Stream target,long length,string sha,CancellationToken token,IProgress<int>? status=null){
  var data=new byte[131072];long used=0;int percent=-1;
  using var digest=IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
  while(true){
   int n=await source.ReadAsync(data.AsMemory(),token);
   if(n==0)break;
   if(used+n>length)throw new InvalidDataException("Archive failed the size check.");
   digest.AppendData(data,0,n);await target.WriteAsync(data.AsMemory(0,n),token);
   used+=n;int next=(int)(used*100/length);
   if(next!=percent){percent=next;status?.Report(next);}
  }
  token.ThrowIfCancellationRequested();
  if(used!=length||!Convert.ToHexString(digest.GetHashAndReset()).Equals(sha,StringComparison.OrdinalIgnoreCase))
   throw new InvalidDataException("File did not pass size and SHA-256 verification. An existing file will never be overwritten.");
 }
 async Task ModPreparation(string action){
  if(test)return;
  if(action=="modStop"){prepCancel?.Cancel();return;}
  if(action=="modGuide"){Process.Start(new ProcessStartInfo(modGuide){UseShellExecute=true});return;}
  if(prepCancel!=null)return;
  using var cancel=new CancellationTokenSource(TimeSpan.FromMinutes(8));prepCancel=cancel;
  var token=cancel.Token;
  void Report(string text,bool done=false,bool verified=false)=>Send(new{type="modReport",text,done,verified});
  try{
   var folder=PrepFolder();
   string target=Path.Combine(folder,modName);
   if(File.Exists(target)){
    if((File.GetAttributes(target)&FileAttributes.ReparsePoint)!=0)throw new InvalidDataException("The stored file is a redirect.");
    Report("Checking the stored archive…");
    await using var old=File.OpenRead(target);
    await CheckBytes(old,Stream.Null,modSize,modSha,token);
    if(action=="modFolder")Process.Start(new ProcessStartInfo(folder){UseShellExecute=true});
    Report("Verified the pinned file on this PC. No printer was changed.",true,true);return;
   }
   if(action!="modPrepare"){Report("No verified archive in this app’s local folder.",true);return;}
   Report("Checking the AD5X release on GitHub…");
   using var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){Timeout=TimeSpan.FromSeconds(50),MaxResponseContentBufferSize=1_000_000};
   http.DefaultRequestHeaders.UserAgent.ParseAdd("BrutalSlicer/0.7");
   var meta=JsonNode.Parse(await http.GetByteArrayAsync(modApi,token));
   ValidateRelease(meta);
   using var response=await GetArchive(http,token);
   if(response.Content.Headers.ContentLength is long size&&size!=modSize)throw new InvalidDataException("The release size changed.");
   Directory.CreateDirectory(folder);
   string tmp=Path.Combine(PrepFolder(),Guid.NewGuid().ToString("N")+".partial");
   bool created=false;
   try{
    await using var source=await response.Content.ReadAsStreamAsync(token);
    await using(var dest=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None,131072,true)){
     created=true;
     var progress=new Progress<int>(p=>{if(prepCancel==cancel)Report("Preparing the PC file · "+p+"%");});
     await CheckBytes(source,dest,modSize,modSha,token,progress);
    }
    token.ThrowIfCancellationRequested();PrepFolder();
    File.Move(tmp,target,false);created=false;
    Report("Verified and saved on this PC. Nothing was installed or copied to USB.",true,true);
   }finally{if(created&&File.Exists(tmp))File.Delete(tmp);}
  }catch(OperationCanceledException){Report("Canceled or timed out. No printer changes.",true);}
   catch(HttpRequestException){Report("GitHub did not return the expected release. Check your connection and try again.",true);}
   catch(InvalidDataException ex){Report(ex.Message,true);}
   catch(InvalidOperationException ex){Report(ex.Message,true);}
   catch(Exception){Report("Unable to verify or save the file. Check free space, local folders and permissions.",true);}
  finally{prepCancel=null;}
 }
}
