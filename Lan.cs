using System.Net;
using System.Net.Http.Headers;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Security.Cryptography;

record Unit(string name,string ip,string serial,string key=""){
 public string Code()=>string.IsNullOrEmpty(key)?"":Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(key),null,DataProtectionScope.CurrentUser));
 public Unit Protect(string code)=>this with {key=Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(code),null,DataProtectionScope.CurrentUser))};
 public object Public()=>new{name,ip,serial,paired=!string.IsNullOrEmpty(key)};
}
static class Lan {
 public static HttpClient Client=new(new SocketsHttpHandler{UseProxy=false,AllowAutoRedirect=false,ConnectTimeout=TimeSpan.FromSeconds(4),PooledConnectionLifetime=TimeSpan.FromSeconds(40)}){Timeout=Timeout.InfiniteTimeSpan,MaxResponseContentBufferSize=1024*1024};
 public static bool Local(string ip){
  if(!IPAddress.TryParse(ip,out var a)||a.AddressFamily!=AddressFamily.InterNetwork||a.ToString()!=ip)return false;
  var b=a.GetAddressBytes();return b[0]==10||b[0]==192&&b[1]==168||b[0]==172&&b[1]>=16&&b[1]<=31;
 }
 public static async Task<Dictionary<string,(string ip,string label)>> Discover(){
  var found=new Dictionary<string,(string ip,string label)>();
  using var socket=new UdpClient(AddressFamily.InterNetwork){EnableBroadcast=true};
  socket.Client.SetSocketOption(SocketOptionLevel.Socket,SocketOptionName.ReuseAddress,true);
  socket.Client.Bind(new IPEndPoint(IPAddress.Any,18007));
  var targets=new HashSet<IPAddress>{IPAddress.Broadcast};
  foreach(var net in NetworkInterface.GetAllNetworkInterfaces().Where(n=>n.OperationalStatus==OperationalStatus.Up&&(OperatingSystem.IsAndroid()||n.GetIPProperties().GatewayAddresses.Count>0)))
   foreach(var ip in net.GetIPProperties().UnicastAddresses.Where(a=>Local(a.Address.ToString()))) {
    var bytes=ip.Address.GetAddressBytes();var mask=ip.IPv4Mask.GetAddressBytes();
    for(int i=0;i<4;i++)bytes[i]|=(byte)~mask[i];targets.Add(new IPAddress(bytes));
   }
  var packet=Convert.FromHexString("7777772E757372226536C0000000000000000000");
  foreach(var t in targets)try{await socket.SendAsync(packet,new IPEndPoint(t,48899));}catch(SocketException){}
  using var timeout=new CancellationTokenSource(2600);
  try{while(true){
   var r=await socket.ReceiveAsync(timeout.Token);var ip=r.RemoteEndPoint.Address.ToString();
   if(r.Buffer.Length<196||!Local(ip))continue;
   var serial=Encoding.ASCII.GetString(r.Buffer,146,32).Split('\0')[0].Trim();
   if(Regex.IsMatch(serial,"^[A-Za-z0-9_-]{6,32}$"))found[serial]=(ip,Encoding.UTF8.GetString(r.Buffer,0,32).Split('\0')[0].Trim());
  }}catch(OperationCanceledException){}
  return found;
 }
 public static string Str(this JsonNode? n,string k)=>n?[k]?.ToString()??"";
 public static bool Yes(this JsonNode? n,string k)=>n.Str(k).ToLowerInvariant() is "true" or "1";
 public static void Check(Unit p){
  if(!Local(p.ip)||!Regex.IsMatch(p.serial,"^[A-Za-z0-9_-]{6,32}$")||!Regex.IsMatch(p.Code(),"^[a-zA-Z0-9_-]{4,32}$"))throw new Exception("Enter the local IPv4 address, serial number and LAN Printer ID from this AD5X.");
 }
 public static JsonNode Parse(string body){
  var j=JsonNode.Parse(body)??throw new Exception("Empty printer response.");
  var code=j.Str("code");if(code=="")code=j.Str("err");
  if(code=="1"){
   // Classify only. Do not copy raw device responses or credentials to the log.
   string message=(j.Str("message")+" "+j.Str("msg")).Trim();
   if(Regex.IsMatch(message,@"(?i)\bsn\b|serial\s*(number|no)|序列号"))
    throw new Exception("Serial mismatch. The responding printer rejected the serial number. Use Find printers and select the matching name and serial ending.");
   if(Regex.IsMatch(message,@"(?i)(access|check|verify|verification|pairing|registration|printer)[\s_-]*(code|id)|验证码|校验码|连接码|配对码"))
    throw new Exception("LAN ID mismatch. This printer rejected the access code. Use the current Printer ID on its Network Mode screen. Match capitalization and leading zeroes.");
   throw new Exception("Pairing refused (1). The printer did not specify the field. Confirm its serial ending and current LAN Printer ID under Network Mode.");
  }
  if(code=="2")throw new Exception("Printer is busy. Wait for Ready.");
  if(code=="-1")throw new Exception("Printer rejected the request format. Check firmware compatibility.");
  if(code!=""&&code!="0")throw new Exception(code=="-2"?"Enable LAN Only on the printer after it is idle.":$"Printer rejected the request ({code}). Check the Printer ID and serial number.");
  if(code==""&&j["detail"]==null&&j["status"]==null)throw new Exception("Unexpected reply from printer.");
  return j;
 }
 public static async Task<JsonNode> Post(Unit p,string path,object? payload=null,HttpContent? file=null){
  Check(p);
  using var stop=new CancellationTokenSource(file==null?5500:300000);
  using var content=file??(payload==null?JsonContent.Create(new{serialNumber=p.serial,checkCode=p.Code()}):JsonContent.Create(new{serialNumber=p.serial,checkCode=p.Code(),payload}));
  if(file==null){content.Headers.ContentType=new("application/json");await content.LoadIntoBufferAsync();}
  using var r=await Client.PostAsync($"http://{p.ip}:8898/{path}",content,stop.Token);
  r.EnsureSuccessStatusCode();return Parse(await r.Content.ReadAsStringAsync(stop.Token));
 }
 public static async Task<JsonNode> Detail(Unit p){
  var j=await Post(p,"detail");var d=j["detail"]??j;
  if(d.Str("status")=="")throw new Exception("No status in response.");
  if(d.Str("serialNumber") is string sn&&sn!=""&&sn!=p.serial)throw new Exception("Serial number mismatch. Rediscover this printer.");
  if(d.Str("pid") is not ("" or "0026" or "38" or "0x26"))throw new Exception("This device did not identify as an AD5X.");
  return d;
 }
 static JsonNode? Station(JsonNode d)=>d["matlStationInfo"]??d["MatlStationInfo"];
 static bool? Sensor(JsonNode? n,string key)=>n.Str(key).ToLowerInvariant() switch{
  "1" or "true"=>true,"0" or "false"=>false,_=>null
 };
 public static JsonArray Slots(JsonNode d){
  var m=Station(d);
  if(Sensor(d,"hasMatlStation")==false||m is not JsonObject)return new();
  return (m["slotInfos"]??m["SlotInfos"]) as JsonArray??new();
 }
 static object Feed(JsonNode d){
  var m=Station(d) as JsonObject;
  int Number(string key)=>int.TryParse(m.Str(key),out var v)?v:0;
  return new{connected=Sensor(d,"hasMatlStation"),current=Number("currentSlot"),
   loading=Number("currentLoadSlot"),action=Number("stateAction"),atHead=Sensor(d,"hasRightFilament"),
   unknown=Slots(d).Where(s=>Sensor(s,"hasFilament")==null).Select(s=>s.Str("slotId"))};
 }
 public static object Info(JsonNode d)=>Slots(d).Select(s=>new{id=s.Str("slotId"),loaded=s.Yes("hasFilament"),material=s.Str("materialName"),color=s.Str("materialColor")}).ToArray();
 public static string Signature(JsonNode d)=>Convert.ToHexString(SHA256.HashData(System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(Info(d))));
 public static object Status(JsonNode d)=>new{label=d.Str("name"),state=d.Str("status"),job=d.Str("printFileName"),progress=d.Str("printProgress"),eta=d.Str("estimatedTime"),elapsed=d.Str("printDuration"),layer=d.Str("printLayer"),layers=d.Str("targetPrintLayer"),nozzle=d.Str("rightTemp"),hot=d.Str("rightTargetTemp"),bed=d.Str("platTemp"),platform=d.Str("platTargetTemp"),light=d.Str("lightStatus"),speed=d.Str("printSpeedAdjust"),fan=d.Str("coolingFanSpeed"),error=d.Str("errorCode"),firmware=d.Str("firmwareVersion"),camera=d.Str("cameraStreamUrl")!="",feed=Feed(d),slots=Info(d),signature=Signature(d)};
 public static object Payload(string action,int value,string state){
  object Body(string cmd,object args)=>new{cmd,args};
  bool running=state=="printing",paused=state is "pause" or "paused";
  return action switch{
   "on" or "off"=>Body("lightControl_cmd",new{status=action=="on"?"open":"close"}),
   "enableCamera"=>Body("streamCtrl_cmd",new{action="open"}),
   "pause" when running=>Body("jobCtl_cmd",new{jobID="",action}),
   "continue" when paused=>Body("jobCtl_cmd",new{jobID="",action}),
   "cancel" when running||paused||state=="heating"=>Body("jobCtl_cmd",new{jobID="",action}),
   "speed" when running&&value is >=50 and <=125=>Body("printerCtl_cmd",new{speed=value}),
   "fan" when running&&value is >=0 and <=100=>Body("printerCtl_cmd",new{coolingFan=(int)Math.Round(value*2.55)}),
   "nozzle" when running&&value is >=180 and <=230=>Body("temperatureCtl_cmd",new{rightNozzle=value}),
   "bed" when running&&value is >=40 and <=70=>Body("temperatureCtl_cmd",new{platform=value}),
   _=>throw new Exception("That control is unavailable for this printer state or setting.")};
 }
 public static async Task Frames(Unit p,Action<byte[]> show,CancellationToken token){
  Check(p);
  // Watch may own the camera's only MJPEG socket. Read its local desktop feed
  // when the configured host matches this paired device. Never send its key to the printer.
  var path=Path.Combine(AppContext.BaseDirectory,"Local","watch.path");
  if(File.Exists(path)){
   bool received=false;
   try{
    string config=File.ReadAllText(path).Trim();
    if(Path.IsPathFullyQualified(config)&&!config.StartsWith(@"\\")&&File.Exists(config)){
     var cfg=JsonNode.Parse(File.ReadAllText(config));
     if(cfg.Str("camera_host")==p.ip&&cfg.Str("port")=="18754"&&cfg.Str("phone_token")!=""){
      const string origin="http://127.0.0.1:18754";
      using var c=CancellationTokenSource.CreateLinkedTokenSource(token);c.CancelAfter(1800);
      using var health=await Client.GetAsync(origin+"/health",c.Token);
      if(health.IsSuccessStatusCode&&health.Headers.Server.ToString().Contains("AD5XWatch/")&&JsonNode.Parse(await health.Content.ReadAsStringAsync(c.Token)).Yes("running")){
       while(!token.IsCancellationRequested){
        using var limit=CancellationTokenSource.CreateLinkedTokenSource(token);limit.CancelAfter(2400);
        using var req=new HttpRequestMessage(HttpMethod.Get,origin+"/camera/frame");
        req.Headers.Authorization=new AuthenticationHeaderValue("Bearer",cfg.Str("phone_token"));
        using var res=await Client.SendAsync(req,limit.Token);res.EnsureSuccessStatusCode();
        var jpg=await res.Content.ReadAsByteArrayAsync(limit.Token);
        if(res.Content.Headers.ContentType?.MediaType!="image/jpeg"||jpg.Length<10||jpg[0]!=255||jpg[1]!=216||jpg[^2]!=255||jpg[^1]!=217)throw new InvalidDataException();
        show(jpg);received=true;await Task.Delay(235,token);
       }
       return;
      }
     }
    }
   }catch when(!token.IsCancellationRequested&&!received){}
  }
  using var socket=new TcpClient();
  using var connect=CancellationTokenSource.CreateLinkedTokenSource(token);connect.CancelAfter(4500);
  await socket.ConnectAsync(IPAddress.Parse(p.ip),8080,connect.Token);
  using var stream=socket.GetStream();
  await stream.WriteAsync(Encoding.ASCII.GetBytes($"GET /?action=stream HTTP/1.0\r\nHost: {p.ip}:8080\r\n\r\n"),token);
  await ReadFrames(stream,show,token);
 }
 public static async Task ReadFrames(Stream stream,Action<byte[]> show,CancellationToken token){
  var b=new byte[32768];using var frame=new MemoryStream();int prev=0;long last=-1000;long start=Environment.TickCount64;
  while(true){
   using var c=CancellationTokenSource.CreateLinkedTokenSource(token);c.CancelAfter(6500);
   int n=await stream.ReadAsync(b,c.Token);if(n==0)throw new EndOfStreamException();
   for(int i=0;i<n;i++){
    int v=b[i];if(prev==255&&v==216){frame.SetLength(0);frame.WriteByte(255);}
    if(frame.Length>0)frame.WriteByte((byte)v);
    if(prev==255&&v==217&&frame.Length>0){
     start=Environment.TickCount64;
     if(start-last>=100){show(frame.ToArray());last=start;}
     frame.SetLength(0);
    }
    prev=v;
   }
   if(frame.Length>5000000||Environment.TickCount64-start>9000)throw new Exception("Invalid camera stream.");
  }
 }
}
