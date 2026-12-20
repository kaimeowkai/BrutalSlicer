using System.Net.Http;
using System.Text.Json.Nodes;
using System.Security.Cryptography;
using System.Text;
using System.Globalization;
using System.Text.RegularExpressions;

record Observer(string id,string name,string driver,string ip,int port,string serial,string secret,bool tls){
 public object Describe()=>new{id,name,driver,ip,port,tls};
 public string Key()=>secret==""?"":Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(secret),null,DataProtectionScope.CurrentUser));
 public static Observer Create(JsonNode r){
  string name=r.Str("name").Trim(),ip=r.Str("ip").Trim(),key=r.Str("key").Trim(),driver=r.Str("driver"),serial=r.Str("serial").Trim();
  bool ff=driver=="Flashforge";
  if(driver is not ("Moonraker" or "OctoPrint" or "Flashforge")||!Lan.Local(ip)||name.Length is <1 or >48||!int.TryParse(r.Str("port"),out int port)||port<1||port>65535)
    throw new Exception("Choose a host type, name, private IPv4 address and port.");
  if(key.Length>256||key.Any(c=>c<33||c>126))throw new Exception("Check the host key.");
  if(ff&&(!Regex.IsMatch(serial,@"^[a-zA-Z0-9_-]{6,32}$")||!Regex.IsMatch(key,@"^[a-zA-Z0-9_-]{4,32}$")))throw new Exception("Check the Flashforge serial and LAN Printer ID.");
  var secret=key==""?"":Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(key),null,DataProtectionScope.CurrentUser));
  return new(Guid.NewGuid().ToString("N"),name,driver,ip,ff?8898:port,ff?serial:"",secret,!ff&&r.Yes("tls"));
 }
 public static object Decode(string driver,JsonNode result,string id){
  double? Read(JsonNode? x)=>double.TryParse(x?.ToString(),NumberStyles.Float,CultureInfo.InvariantCulture,out var n)&&double.IsFinite(n)?n:null;
  bool moon=driver=="Moonraker",ff=driver=="Flashforge";
  var data=moon?result["result"]?["status"]:ff?result["detail"]:result;
  var state=moon?data?["print_stats"].Str("state"):data.Str(ff?"status":"state");
  if(string.IsNullOrWhiteSpace(state))throw new Exception("No printer state returned by this host.");
  var job=moon?data?["print_stats"].Str("filename"):ff?data.Str("printFileName"):data?["job"]?["file"].Str("name");
  double? pct=moon?Read(data?["virtual_sdcard"]?["progress"])*100:ff?Read(data?["printProgress"])*100:Read(data?["progress"]?["completion"]);
  var nozzle=moon?Read(data?["extruder"]?["temperature"]):ff?Read(data?["rightTemp"]):null;
  var bed=moon?Read(data?["heater_bed"]?["temperature"]):ff?Read(data?["platTemp"]):null;
  return new{type="hostStatus",id,state,job,pct,nozzle,bed};
 }
 public async Task<object> Status(){
  if(!Lan.Local(ip))throw new Exception("Check this host's local address.");
  if(driver=="Flashforge"){
   var d=await Lan.Post(new Unit(name,ip,serial,secret),"detail");
   if(d["detail"].Str("serialNumber") is string sn&&sn!=""&&sn!=serial)throw new Exception("Printer identity changed.");
   return Decode(driver,d,id);
  }
  var query=driver=="Moonraker"?"/printer/objects/query?print_stats&virtual_sdcard&extruder&heater_bed":"/api/job";
  using var req=new HttpRequestMessage(HttpMethod.Get,$"{(tls?"https":"http")}://{ip}:{port}{query}");
  if(secret!="")req.Headers.Add("X-Api-Key",Key());
  using var cancel=new CancellationTokenSource(5500);
  using var response=await Lan.Client.SendAsync(req,cancel.Token);
  response.EnsureSuccessStatusCode();
  return Decode(driver,JsonNode.Parse(await response.Content.ReadAsStringAsync(cancel.Token))!,id);
 }
}
partial class Studio{
 readonly HashSet<string> readingHosts=[];
 void HostList()=>Send(new{type="hosts",list=prefs.hosts.Select(h=>h.Describe())});
 async Task HostAction(JsonNode r){
  var action=r.Str("action");var id=r.Str("id");
  if(action=="hostNew"){
   var h=Observer.Create(r);if(!readingHosts.Add("new"))return;
   try{
    var status=await h.Status();
    if(prefs.hosts.Any(x=>x.ip==h.ip&&x.port==h.port))throw new Exception("That address and port are already paired.");
    prefs.hosts.Add(h);Save();HostList();Send(status);Send(new{type="hostAdded"});
   }finally{readingHosts.Remove("new");}
   return;
  }
  var host=prefs.hosts.FirstOrDefault(x=>x.id==id);if(host==null)return;
  if(action=="hostForget"){prefs.hosts.Remove(host);Save();HostList();return;}
  if(!readingHosts.Add(id))return;
  try{var status=await host.Status();if(prefs.hosts.Contains(host))Send(status);}
  catch{Send(new{type="hostStatus",id,state="Unavailable"});}
  finally{readingHosts.Remove(id);}
 }
}
