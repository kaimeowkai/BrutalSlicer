using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using System.Text;
partial class Studio {
 class Sim : HttpMessageHandler{
  public int uploads;
  public bool start;
  public string response="""{"code":0}""";
  protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r,CancellationToken token){
   var c=r.Content!;
   if(r.RequestUri!.AbsolutePath=="/detail"){
    var detail=JsonNode.Parse(await c.ReadAsStringAsync(token))!;
    if(c.Headers.ContentType?.ToString()!="application/json"||detail.Str("serialNumber")!="TEST2249"||detail.Str("checkCode")!="00a78F0b")throw new Exception("ID round-trip mismatch");
    return new(System.Net.HttpStatusCode.OK){Content=new StringContent("""{"code":0,"detail":{"pid":"0026","status":"ready"}}""")};
   }
   if(r.RequestUri.AbsolutePath=="/uploadGcode"){
    if(c.Headers.GetValues("printNow").Single()!=(start?"true":"false")||c.Headers.GetValues("gcodeToolCnt").Single()!="1")throw new Exception("flags");
    var map=JsonNode.Parse(Convert.FromBase64String(c.Headers.GetValues("materialMappings").Single()))!;
    if(map[0]!.Str("slotId")!="2"||map[0]!.Str("toolId")!="0")throw new Exception("bad IFS mapping");
    if(c is not MultipartFormDataContent parts||parts.Single().Headers.ContentDisposition?.Name?.Trim('"')!="gcodeFile")throw new Exception("file part");
    uploads++;
    return new(System.Net.HttpStatusCode.OK){Content=new StringContent(response)};
   }else if(r.RequestUri.AbsolutePath=="/control"){
    var j=JsonNode.Parse(await c.ReadAsStringAsync(token))!;
    if(j["payload"].Str("cmd")!="lightControl_cmd"||j["payload"]?["args"].Str("status") is not ("open" or "close"))throw new Exception("bad light payload");
   }else throw new Exception("Unexpected endpoint");
   return new(System.Net.HttpStatusCode.OK){Content=new StringContent("{\"code\":0}")};
  }
 }
 sealed partial class Paths {
  internal static void TestTiming(Plate plate){
   using var ix=new Paths(plate,0);
   void Read(params string[] lines){foreach(string line in lines){ix.lineNo++;ix.Parse(line);}}
   static void Match(bool ok){if(!ok)throw new Exception("Timing regression");}
   Read("T0","M83","G0 X0 Y0",";LAYER_CHANGE",";TYPE:Outer wall","G1 X10 Y0 E8",";TYPE:Sparse infill","G1 X15 E5","G1 E-2","G1 E2",";LAYER_CHANGE",";TYPE:Sparse infill","G1 X20 E5","G1 E-2","T1","G1 E2",";TYPE:Sparse infill","G1 X24 E4",";TYPE:Internal solid infill","G1 X28 E4",";TYPE:Sparse infill","G1 X30 E2");
   var s=ix.swaps.Single();
   Match(s.insideHead==10&&s.insideTail==10);
   Match(s.amount==18&&s.tail==10&&s.hidden==4&&s.line==15&&s.layer==2&&ix.extraFeed==0);
   double area=ix.mm2[0];
   var coords=new[]{-12.0,-2.0,3.0}.Select(f=>JsonSerializer.SerializeToNode(ix.Locate(0,f*area))!).ToList();
   Match(Math.Abs(Scalar(coords[0]["x"],0)-7.5)<1e-5&&Scalar(coords[0]["layer"],0)==1&&Scalar(coords[1]["x"],0)==18&&Scalar(coords[2]["x"],0)==23);
   Match(ix.Locate(0,5*area,true)!=null&&ix.Locate(0,11*area,true)==null&&ix.Locate(0,5*area)==null&&ix.Locate(0,-19*area)==null);
   Read("M82","G92 E1","G1 X34 E5","G1 E3","G1 E5","T2",";TYPE:Sparse infill","G92 E0","G1 X39 E5",";TYPE:Support","G1 X41 E7",";TYPE:Sparse infill","G1 X43 E9","T0",";TYPE:Outer wall","G1 X45 E11");
   Match(ix.swaps[1].tail==6&&ix.swaps[1].hidden==5&&ix.swaps[2].tail==2&&ix.swaps[2].hidden==0);
   Match(!ix.opaqueFeed&&ix.extraFeed==0);
   Read("G1 E15","M221 S90");
   Match(ix.extraFeed==1&&ix.opaqueFeed);
   using var arc=new Paths(plate,1);
   foreach(string command in new[]{"M83","G0 X0 Y0","T0",";LAYER_CHANGE",";TYPE:Sparse infill","G3 X10 Y0 I5 J0 E10","T1","G1 X11 E1"}){
    arc.lineNo++;arc.Parse(command);
   }
   var point=JsonSerializer.SerializeToNode(arc.Locate(0,-5*area));
   Match(point!=null&&point.Yes("arc")&&Math.Abs(Scalar(point["x"],0)-5)<1e-5&&Math.Abs(Scalar(point["y"],0)+5)<1e-5);
   using var debt=new Paths(plate,2);
   foreach(string command in new[]{"M83","G0 X0 Y0","T0",";LAYER_CHANGE",";TYPE:Sparse infill","G1 E-1","G1 X10 Y0 E5","T1","G1 X15 E5"}){
    debt.lineNo++;debt.Parse(command);
   }
   var pay=JsonSerializer.SerializeToNode(debt.Locate(0,-2*area));
   Match(pay!=null&&Math.Abs(Scalar(pay["x"],0)-6)<1e-5&&debt.swaps[0].amount==4);
  }
 }
 async Task Verify(){
  var core=web.CoreWebView2;
  void Expect(bool pass,string msg){if(!pass)throw new Exception(msg);}
  async Task Check(string expr){
   var actual=await core.ExecuteScriptAsync(expr);
   if(actual!="true"){await Snap("problem");throw new Exception(expr+" returned "+actual);}
  }
  async Task Snap(string name){
   await Task.Delay(480);
   using var f=File.Create(Path.Combine(root,name+".png"));await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
  }
  if(Environment.GetEnvironmentVariable("BRUTAL_TEST_SIGNED_PACKAGE") is string folder){
   var bytes=File.ReadAllBytes(Path.Combine(folder,"BrutalSlicer-win-x64.json"));
   var info=ReadManifest(bytes);
   using var signedZip=File.OpenRead(Path.Combine(folder,"BrutalSlicer-win-x64.zip"));
   ValidateBundle(signedZip,info);
   try{ReadManifest(JsonSerializer.SerializeToUtf8Bytes(info with {version="97.0.0"}));throw new Exception("Tampered version accepted.");}
   catch(InvalidDataException){}
   try{ValidateBundle(signedZip,info with {sha256=new string('0',64)});throw new Exception("Tampered payload accepted.");}
   catch(InvalidDataException){}
   signedZip.Position=0;
   string Temp()=>Directory.CreateDirectory(Path.Combine(home,"Test-"+Guid.NewGuid())).FullName;
   string stage=Temp(),install=Temp(),backup=Temp();
   UnpackApp(signedZip,stage);
   Expect(System.Diagnostics.FileVersionInfo.GetVersionInfo(Path.Combine(stage,"Brutal Slicer.exe")).FileVersion==info.version+".0","Manifest version does not match the app");
   File.WriteAllText(Path.Combine(install,"Brutal Slicer.exe"),"old image");
   Directory.CreateDirectory(Path.Combine(install,"Local"));
   File.WriteAllText(Path.Combine(install,"Local","fixture.txt"),"intact");
   Directory.CreateDirectory(Path.Combine(install,"ui"));
   File.WriteAllText(Path.Combine(install,"ui","index.html"),"old UI");
   using(var locked=new FileStream(Path.Combine(install,"Brutal Slicer.exe"),FileMode.Open,FileAccess.Read,FileShare.None)){
    try{ReplaceApp(install,stage,backup);throw new Exception("Lock not enforced");}catch(IOException){}
    Expect(File.ReadAllText(Path.Combine(install,"ui","index.html"))=="old UI","Rollback failed");
   }
   ReplaceApp(install,stage,backup);
   Expect(File.ReadAllText(Path.Combine(install,"Local","fixture.txt"))=="intact"&&File.Exists(Path.Combine(install,"ui","workshop","index.html")),"Update staging failed");
   File.WriteAllText(Path.Combine(root,"updatePassed.txt"),"Verified signature, hash, extraction, rollback and replacement in a private fixture.");
   return;
  }
  if(Environment.GetEnvironmentVariable("BRUTAL_WORKSHOP_ONLY")=="1"){

   async Task WaitWorkshop(string js){
    for(int n=0;n<160;n++){if(await core.ExecuteScriptAsync(js)=="true")return;await Task.Delay(150);}
    await Snap("workshopProblem");
    throw new Exception(js+" timed out "+await core.ExecuteScriptAsync("[$('workshopInfo').textContent,$('modelHint').textContent,$('toast').textContent,window.cadError]"));
   }
   await WaitWorkshop("!!window.studioTest");
   await core.ExecuteScriptAsync("indexedDB.deleteDatabase('brutal-workbench').onsuccess=()=>switchTo('design')");
   await WaitWorkshop("window.cadReady===true && studioTest.solid");
   await Snap("workshopStart");
   await Check("$('plateByline').offsetWidth>0&&$('plateByline').textContent.includes('OrryZA1')&&$('plateByline').textContent.includes('jwapps-app')");
   foreach(var (i,heading,min) in new[]{(0,"Trays",6),(1,"Boxes & lids",8),(2,"Jigs & fixtures",9),(3,"Organizers",4),(4,"Components",6),(5,"Advanced tools",12)}){
    var point=JsonSerializer.Deserialize<double[]>(await core.ExecuteScriptAsync("(()=>{const r=document.querySelectorAll('#plateTools [data-kits]')["+i+"].getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()"))!;
    foreach(var kind in new[]{"mousePressed","mouseReleased"})
     await core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",JsonSerializer.Serialize(new{type=kind,x=point[0],y=point[1],button="left",buttons=kind=="mousePressed"?1:0,clickCount=1,pointerType="mouse"}));
    await Check("$('kitMenu').open&&$('kitHeading').textContent==='"+heading+"'&&$('kitGrid').children.length>="+min+"&&$('kitGrid').firstChild.offsetWidth>0&&($('kitPanel').hidden===("+i+"===5))");
    if(i<5)await Check("$('kitMenu').contains($('kitFields'))&&$('kitFields').querySelector('input').offsetWidth>0&&$('kitApply').offsetWidth>0&&!$('kitApply').disabled&&$('nativeInspector').offsetWidth>0&&$('kitCanvas').getContext('2d').getImageData(0,0,600,450).data.some(c=>c>0)");
    await Snap("menu"+i);
    await Check("$('kitCancel').click();!$('kitMenu').open&&$('kitPanel').hidden&&studioTest.snapshot().items.length===7");
   }
   await core.ExecuteScriptAsync("window.kitVol=studioTest.volume;document.querySelector('#plateTools [data-kits=tray]').click()");
   await Snap("inlineTray");
   var spin=JsonSerializer.Deserialize<double[]>(await core.ExecuteScriptAsync("(()=>{const c=$('kitCanvas'),r=c.getBoundingClientRect();window.trayView=c.toDataURL();return [r.x+r.width/2,r.y+r.height/2]})()"))!;
   foreach(var (eventName,dx) in new[]{("mousePressed",0),("mouseMoved",28),("mouseMoved",54),("mouseReleased",54)})
    await core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",JsonSerializer.Serialize(new{type=eventName,x=spin[0]+dx,y=spin[1],button="left",buttons=eventName=="mouseReleased"?0:1,clickCount=1,pointerType="mouse"}));
   await Check("window.trayView!==$('kitCanvas').toDataURL()&&studioTest.snapshot().items.length===7");
   await core.ExecuteScriptAsync("window.firstWidth=document.querySelector('#kitFields [data-param=width]');firstWidth.value='83';firstWidth.dispatchEvent(new Event('input'));$('kitTabs').children[2].click();$('kitTabs').children[0].click()");
   await Check("document.querySelector('#kitFields [data-param=width]').value==='83'&&$('kitMenu').open");

   await core.ExecuteScriptAsync("window.trayInput=document.querySelector('#kitFields [data-param=width]');trayInput.value='1';trayInput.dispatchEvent(new Event('input'))");
   await WaitWorkshop("$('kitNote').classList.contains('kitError')&&$('kitApply').disabled");
   await core.ExecuteScriptAsync("trayInput.value='80';trayInput.dispatchEvent(new Event('input'))");
   await WaitWorkshop("!$('kitApply').disabled");
   await Check("$('kitMenu').open&&!$('kitPanel').hidden&&$('nativeInspector').offsetWidth>0&&!$('kitApply').disabled&&!$('workshop').open");
   await Check("$('kitApply').click();studioTest.solid&&studioTest.snapshot().items.length===8&&$('kitEdit')!==null&&Math.abs(studioTest.volume-window.kitVol-20480)<1");
   await core.ExecuteScriptAsync("$('kitEdit').click();const field=document.querySelector('#kitFields [data-param=width]');field.value='76';field.dispatchEvent(new Event('input'))");
   await WaitWorkshop("!$('kitApply').disabled");
   await Check("$('kitApply').click();studioTest.snapshot().items[7].w===76&&studioTest.solid");
   await Check("$('kitLid').click();document.querySelector('#kitFields [data-param=width]').value==='76'&&!$('kitApply').disabled");
   await Check("$('kitApply').click();studioTest.solid&&studioTest.snapshot().items.length===9&&studioTest.snapshot().items[8].kit.kind==='lid'");
   await Snap("fittedPair");
   await Check("for(let i=0;i<3;i++)$('undoD').click();studioTest.snapshot().items.length===7&&Math.abs(studioTest.volume-window.kitVol)<1");
   foreach(var kind in new[]{"organizer","drill","pcb","cradle","comb","plug","guide","clamp","pogo","panel","enclosure"}){
    await core.ExecuteScriptAsync("document.querySelector('#plateTools [data-kits*=\""+kind+"\"]').click();document.querySelector('#kitGrid [data-kind=\""+kind+"\"]').click()");
    if((await core.ExecuteScriptAsync("$('kitApply').disabled"))=="true")throw new Exception(kind+" "+await core.ExecuteScriptAsync("$('kitNote').textContent"));
    if(kind=="organizer")await Snap("inlineOrganizer");
    await Check("$('kitApply').click();studioTest.solid&&studioTest.snapshot().items[7].kit.kind==='"+kind+"'");
    if(kind=="organizer"){
     await Check("$('kitLid').click();Number(document.querySelector('#kitFields [data-param=lipDepth]').value)<2&&!$('kitApply').disabled");
     await Check("$('kitCancel').click();$('kitPanel').hidden");
    }
    await Check("$('undoD').click();Math.abs(studioTest.volume-window.kitVol)<1");
   }
   await Check("document.querySelector('#plateTools [data-kits*=drill]').click();$('kitMenu').open&&$('kitGrid').children.length===9");
   await Snap("toolChoices");
   await Check("document.querySelector('#kitGrid [data-kind=pcb]').click();$('kitMenu').open&&$('kitTitle').textContent==='PCB holder'&&!$('kitApply').disabled");
   await core.ExecuteScriptAsync("$('kitCancel').click();$('saveSTL').click()");
   await Snap("exportFormats");
   foreach(string fmt in new[]{"ascii","obj","ply","off","amf","step","glb","gltf","svg","dxf"}){
    await core.ExecuteScriptAsync("window.outModel=null;studioTest.exportGeometry('"+fmt+"').then(async v=>{const b=new Blob([v]);const a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=24000)s+=String.fromCharCode(...a.subarray(i,i+24000));window.outModel=btoa(s)}).catch(e=>window.outModel='!'+e.message)");
    await WaitWorkshop("!!window.outModel");
    var encoded=JsonSerializer.Deserialize<string>(await core.ExecuteScriptAsync("window.outModel"))!;
    if(encoded.StartsWith('!'))throw new Exception(fmt+" "+encoded);
    File.WriteAllBytes(Path.Combine(root,"model."+(fmt=="ascii"?"stl":fmt)),Convert.FromBase64String(encoded));
   }
   await core.ExecuteScriptAsync("$('exportClose').click()");
   await WaitWorkshop("window.libraryReady===true");
   await core.ExecuteScriptAsync("switchTo('library');$('modelSearch').value='ad5m';$('modelSearch').oninput()");
   await Check("$('modelRows').children.length===2");
   await core.ExecuteScriptAsync("$('modelSearch').value='';$('modelSearch').oninput();$('storeRecipe').click();$('vpName').value='Test print profile';$('vpBrand').value='Test brand';$('vpTip').value='Ruby';$('vpType').value='PLA';$('vpSave').click();$('myProfiles').click()");
   await Check("$('vpBrand').value==='Test brand'&&$('vpTip').value==='Ruby'");
   await Snap("profileVault");
   await core.ExecuteScriptAsync("$('vpLoad').click()");
   await Check("!$('profileVault').open&&$('loadedRecipe').textContent.includes('Ruby')");
   await Snap("profileDesk");
   await core.ExecuteScriptAsync("$('updatesOpen').click()");
   await WaitWorkshop("$('noUpdates').checked");
   await Snap("updates");
   await core.ExecuteScriptAsync("$('noUpdates').click()");
   await WaitWorkshop("$('updateState').textContent.includes('test mode')");
   await core.ExecuteScriptAsync("$('noUpdates').click()");
   await WaitWorkshop("$('updateState').textContent.includes('disabled')");
   await core.ExecuteScriptAsync("$('updatesClose').click();switchTo('design')");
   Expect(!prefs.automaticUpdates&&!new Settings().automaticUpdates,"Update opt-in");
   Expect(!AppEntry("../Local/studio.json")&&!AppEntry("ui/../../file")&&!AppEntry("Local/file")&&AppEntry("ui/app.js"),"Update allowlist");
   await core.ExecuteScriptAsync("document.querySelector('#plateTools [data-kits*=drill]').click();document.querySelector('#kitGrid [data-action=pcb]').click();$('kitExtra').click()");
   await WaitWorkshop("$('workshop').open&&!$('workshopImport').disabled");
   await Task.Delay(600);
   if(cadFrame==null||await cadFrame.ExecuteScriptAsync("!!document.querySelector('.ad5x-workshop-simple input[aria-label*=Board]') || !!document.querySelector('.ad5x-workshop-simple input[aria-label*=PCB]')")!="true"){await Snap("missingPCB");throw new Exception("PCB holder did not open");}
   await Snap("pcbDialog");
   await core.ExecuteScriptAsync("$('workshopBack').click()");
   await Task.Delay(250);
   await core.ExecuteScriptAsync("document.querySelector('#plateTools [data-kits=advanced]').click();document.querySelector('#kitGrid [data-action=Shell]').click()");
   await Task.Delay(350);
   if(await cadFrame.ExecuteScriptAsync("document.querySelectorAll('[role=dialog]').length===1&&!!document.querySelector('[aria-label=\"Advanced Design tools\"]')")!="true"){await Snap("staleDialog");throw new Exception("Wrong tool after returning from a jig");}
   await cadFrame.ExecuteScriptAsync("document.querySelector('button[aria-label=\"Close advanced tools\"]').click()");
   await core.ExecuteScriptAsync("$('workshopBack').click()");
   await Task.Delay(250);
   await core.ExecuteScriptAsync("window.v0=studioTest.volume; $('workshopOpen').click()");
   await WaitWorkshop("$('workshop').open&&!$('workshopImport').disabled");
   await core.ExecuteScriptAsync("$('workshopImport').click()");
   await WaitWorkshop("$('workshopInfo').textContent.includes('one mesh')&&!$('workshopSelection').disabled");
   await Task.Delay(1800);
   await Snap("workshop");
   if(cadFrame==null)throw new Exception("No Workshop frame");
   string frameState=await cadFrame.ExecuteScriptAsync("JSON.stringify({overflow:document.documentElement.scrollWidth>innerWidth,requests:performance.getEntriesByType('resource').map(e=>e.name).filter(n=>!n.startsWith(location.origin+'/')&&!n.startsWith('blob:')&&!n.startsWith('data:')),buttons:document.querySelectorAll('.workshopTools button').length})");
   File.WriteAllText(Path.Combine(root,"offlineCheck.txt"),frameState);
   await cadFrame.ExecuteScriptAsync("document.querySelector('.workshopTools button').click()");
   await Snap("trayTools");
   if(await cadFrame.ExecuteScriptAsync("!!document.querySelector('.ad5x-workshop-simple')")!="true")throw new Exception("Tray dialog");
   await cadFrame.ExecuteScriptAsync("document.querySelector('.ad5x-workshop-simple button[aria-label*=Close]')?.click()");

   await core.ExecuteScriptAsync("$('workshopSelection').click()");
   await WaitWorkshop("!$('workshop').open");
   await Check("studioTest.solid && Math.abs(2*v0-studioTest.volume)<1 && studioTest.snapshot().items.length===8 && !studioTest.project().book?.others?.length");
   await Snap("workshopPlate");
   await Check("studioTest.snapshot().items[7].source.rootOrder.length===1");
   await core.ExecuteScriptAsync("$('advancedEdit').click()");
   await WaitWorkshop("$('workshop').open&&!$('workshopReplace').disabled");
   await Task.Delay(500);
   await Snap("editAdvanced");
   await core.ExecuteScriptAsync("$('workshopReplace').click()");
   await WaitWorkshop("!$('workshop').open");
   await Check("studioTest.solid&&studioTest.snapshot().items.length===8&&Math.abs(2*v0-studioTest.volume)<1");
   await Check("$('undoD').click();studioTest.snapshot().items.length===8&&Math.abs(2*v0-studioTest.volume)<1");

   await Check("$('undoD').click();document.querySelector('#plateTools [data-kits=tray]').click();$('kitApply').click();studioTest.snapshot().items.length===8 && studioTest.solid");
   await Snap("combinedPlate");
   await Check("$('plateCheckOpen').click();$('plateCheck').open&&$('plateCheckResult').textContent.includes('All bodies reach the bed')");
   await Snap("checkPlate");
   await core.ExecuteScriptAsync("$('plateCheckClose').click()");
   await core.ExecuteScriptAsync("window.reopened=false;window.oldConfirm=window.confirm;window.confirm=()=>true;studioTest.importFile(new File([JSON.stringify(studioTest.project())],'shared.brutal')).then(()=>window.reopened=true).finally(()=>window.confirm=window.oldConfirm)");
   await WaitWorkshop("window.reopened");
   await Check("document.querySelector('#parts [data-id=\"7\"]').click();$('kitEdit').click();$('kitMenu').open&&$('kitTitle').textContent.includes('Hollow tray')&&studioTest.snapshot().items[7].kit.params.width===80&&!$('kitApply').disabled");
   await core.ExecuteScriptAsync("$('kitCancel').click();$('advancedEdit').click()");
   await WaitWorkshop("$('workshop').open&&!$('workshopReplace').disabled");
   await core.ExecuteScriptAsync("$('workshopBack').click()");
   await WaitWorkshop("!$('workshop').open&&!$('partFrame')");
   await Check("studioTest.snapshot().items[7].kit.kind==='tray'&&studioTest.solid");
   await core.ExecuteScriptAsync("window.beforeDividers=studioTest.volume;document.querySelector('#plateTools [data-kits=tray]').click();document.querySelector('#kitGrid [data-action=Dividers]').click()");
   await WaitWorkshop("$('workshop').open&&!$('workshopReplace').disabled");
   await Task.Delay(450);
   await Snap("trayDivider");
   if(await cadFrame.ExecuteScriptAsync("!!document.querySelector('.design-advanced-apply')")!="true")throw new Exception("Divider dialog missing");
   await cadFrame.ExecuteScriptAsync("document.querySelector('.design-advanced-apply').click()");
   await Task.Delay(400);
   await Snap("trayDivided");
   await core.ExecuteScriptAsync("window.confirm=()=>true;$('workshopReplace').click()");
   await WaitWorkshop("!$('workshop').open");
   await Check("window.confirm=window.oldConfirm;studioTest.snapshot().items.length===8&&studioTest.solid&&studioTest.volume>window.beforeDividers+1000");
   await Snap("appliedGrid");
   await Check("$('undoD').click();studioTest.snapshot().items[7].kit.kind==='tray'&&Math.abs(studioTest.volume-window.beforeDividers)<1");
   await core.ExecuteScriptAsync("studioTest.slice()");
   await WaitWorkshop("window.studioTest.ready3");
   await Snap("workshopPaths");
   File.WriteAllText(Path.Combine(root,"workshopPassed.txt"),"Popup dimensions, rotation, input validation, switching tools, tray edits, plate copy, solid validation, undo and toolpaths passed.");
   return;
  }
  // Test the PC-preparation boundary using only local fixtures.
  {
   var meta=new JsonObject{
    ["tag_name"]=modVersion,["draft"]=false,["prerelease"]=false,
    ["assets"]=new JsonArray(new JsonObject{["name"]=modName,["size"]=modSize,
       ["browser_download_url"]=modUrl,["digest"]="sha256:"+modSha})
   };
   ValidateRelease(meta);
   void Reject(JsonNode m){
    try{ValidateRelease(m);}catch(InvalidDataException){return;}
    throw new Exception("Unsafe release metadata accepted.");
   }
   foreach(string k in new[]{"tag_name","draft","prerelease","assets"}){
    var bad=meta.DeepClone().AsObject();bad.Remove(k);Reject(bad);
   }
   foreach(string k in new[]{"name","size","browser_download_url","digest"}){
    var bad=meta.DeepClone();bad["assets"]![0]![k]="wrong";Reject(bad);
   }
   var twin=meta.DeepClone();twin["assets"]!.AsArray().Add(meta["assets"]![0]!.DeepClone());Reject(twin);
   Expect(ReleaseHost(new Uri(modUrl))&&!ReleaseHost(new Uri("http://github.com/test"))&&
    !ReleaseHost(new Uri("https://github.com.example.org/test"))&&!ReleaseHost(new Uri("https://example.org@github.com/test")),"Unexpected download host");
   byte[] data="abc"u8.ToArray();using var sink=new MemoryStream();
   const string hashABC="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
   await CheckBytes(new MemoryStream(data),sink,3,hashABC,CancellationToken.None);
   Expect(data.SequenceEqual(sink.ToArray()),"Verified data changed in transit");
   foreach(var bytes in new[]{"ab"u8.ToArray(),"abcd"u8.ToArray(),"abd"u8.ToArray()}){
    bool failed=false;
    try{await CheckBytes(new MemoryStream(bytes),Stream.Null,3,hashABC,CancellationToken.None);}catch(InvalidDataException){failed=true;}
    Expect(failed,"Damaged archive accepted");
   }
   bool aborted=false;
   try{await CheckBytes(new MemoryStream(data),Stream.Null,3,hashABC,new CancellationToken(true));}catch(OperationCanceledException){aborted=true;}
   Expect(aborted,"Preparation ignored cancellation");
  }

  var fakeMoon=Observer.Decode("Moonraker",JsonNode.Parse("""{"result":{"status":{"print_stats":{"state":"printing","filename":"sample.gcode"},"virtual_sdcard":{"progress":0.25},"heater_bed":{"temperature":50}}}}""")!,"test");
  var fakeOcto=Observer.Decode("OctoPrint",JsonNode.Parse("""{"state":"Printing","progress":{"completion":25},"job":{"file":{"name":"sample.gcode"}}}""")!,"test");
  var fakeFF=Observer.Decode("Flashforge",JsonNode.Parse("""{"detail":{"status":"printing","printFileName":"sample.gcode","printProgress":0.25}}""")!,"test");
  foreach(var decoded in new[]{fakeMoon,fakeOcto,fakeFF}){
   var data=JsonSerializer.SerializeToNode(decoded);
   Expect(data.Str("pct")=="25"&&data.Str("job")=="sample.gcode","Read-only monitor format");
  }
  var p=new Unit("AD5X OG","192.168.1.80","TEST2249").Protect("TEST123");
  foreach(var (msg,expected) in new[]{("SN is different","Serial mismatch"),("Access code is different","LAN ID mismatch"),("Unspecified","Pairing refused")}){
   try{Lan.Parse(JsonSerializer.Serialize(new{code=1,message=msg}));throw new Exception("API rejection ignored");}
   catch(Exception e){Expect(e.Message.StartsWith(expected),"Pairing diagnosis failed");}
  }
  var s=new Sim();Lan.Client=new HttpClient(s);
  Expect((await Lan.Detail(p.Protect("00a78F0b"))).Str("status")=="ready","pairing payload");
  Expect(p.Code()=="TEST123"&&!p.key.Contains("TEST123"),"ID protection");
  Expect(Lan.Local(p.ip)&&!Lan.Local("127.0.0.1")&&!Lan.Local("192.168.0.1/x")&&!Lan.Local("8.8.8.8"),"IP policy");
  foreach(var command in new[]{"on","off"})await Lan.Post(p,"control",Lan.Payload(command,0,"ready"));
  bool blocked=false;try{Lan.Payload("nozzle",290,"printing");}catch{blocked=true;}Expect(blocked,"out of bounds");
  blocked=false;try{Lan.Payload("cancel",0,"ready");}catch{blocked=true;}Expect(blocked,"idle cancel");
  byte[]? frame=null;
  using var jpg=new MemoryStream();using(var bmp=new Bitmap(100,80))bmp.Save(jpg,System.Drawing.Imaging.ImageFormat.Jpeg);
  using var stream=new MemoryStream([..new byte[32767],..jpg.ToArray(),13,10]);
  try{await Lan.ReadFrames(stream,b=>frame=b,CancellationToken.None);}catch(EndOfStreamException){}
  Expect(frame!=null&&frame.SequenceEqual(jpg.ToArray()),"JPEG boundaries");
  var d=JsonNode.Parse("""{"status":"ready","rightTemp":26,"platTemp":25,"lightStatus":"open","matlStationInfo":{"slotInfos":[{"slotId":1,"hasFilament":true,"materialName":"PETG","materialColor":"#dd5599"},{"slotId":2,"hasFilament":true,"materialName":"PLA","materialColor":"#909090"}]}}""")!;
  var file=Environment.GetEnvironmentVariable("BRUTAL_TEST_PLATE");
  var clearance=new Footprint{type=Footprint.Kind.Part};
  clearance.Add(0,0,10,0,.5);
  clearance.type=Footprint.Kind.Brim;clearance.Add(0,1.1,10,1.1,.5);
  clearance.type=Footprint.Kind.Support;clearance.Add(1,1.5,8,1.5,.5);
  var detail=clearance.Measure(default)!;
  Expect(detail.gap==1&&detail.brim<0&&detail.lines.Length==3,"Brim and part must have separate clearances");
  clearance.Add(5,-1,5,2,.5);
  Expect(clearance.Measure(default)!.gap<0,"Crossing support paths");
  if(Environment.GetEnvironmentVariable("BRUTAL_TEST_BASES") is string bases){
   async Task UntilBase(string expr){
    for(int j=0;j<210;j++){if(await core.ExecuteScriptAsync(expr)=="true")return;await Task.Delay(150);}
    await Check(expr);
   }
   await UntilBase("!!window.libraryReady && !!window.viewPlate && !$('runProfile').disabled");
   var savedTrees=JsonNode.Parse(File.ReadAllText(Path.Combine(presetDir,"easy-trees.json")))!.AsObject();
   Expect(JsonNode.DeepEquals(savedTrees,EasyTrees.Value),"Designer and library share tree defaults");
   var treeRecipe=new JsonObject();
   ApplyRecipe(savedTrees,treeRecipe,"process",new JsonObject());
   Expect(treeRecipe.Str("support_top_z_distance")=="0.24"&&treeRecipe.Str("support_object_first_layer_gap")=="0.2"&&treeRecipe.Str("support_interface_top_layers")=="2","Easy tree process overrides");
   var treeCommand=new System.Diagnostics.ProcessStartInfo();
   ContourTrees(treeCommand,true);
   Expect(treeCommand.ArgumentList.Contains("--support-type=tree(manual)")&&!treeCommand.ArgumentList.Any(x=>x.StartsWith("--enable-support")),"Keep manual support selection");
   await core.ExecuteScriptAsync("switchTo('library');$('resetChanges').click()");
   await Check("Object.entries("+savedTrees.ToJsonString()+").every(([k,v])=>plateProfiles.adRecipe().changes[k]===v&&plateProfiles.defaultAD().changes[k]===v)&&!plateProfiles.adRecipe().changes.enable_support&&$('treeGap').value==='0.2'");
   await core.ExecuteScriptAsync("$('treeGap').value='1';$('applyTrees').click()");
   await Check("plateProfiles.adRecipe().changes.support_object_first_layer_gap==='1'");
   await core.ExecuteScriptAsync("$('resetChanges').click();$('applyTrees').click()");
   await Check("plateProfiles.adRecipe().changes.support_object_first_layer_gap==='0.2'&&plateProfiles.adRecipe().changes.support_critical_regions_only==='1'");
   await Check("!$('treePreset').hidden&&plateProfiles.adRecipe().changes.support_base_pattern==='hollow'&&plateProfiles.adRecipe().changes.enable_support==='1'&&plateProfiles.adRecipe().changes.sparse_infill_pattern==='grid'");
   await Add(bases,true);
   await core.ExecuteScriptAsync("window.viewPlate(window.desk.plates()[0].hash)");
   await UntilBase("!$('footReview').hidden&&$('footLabel').textContent.includes('mm')");
   await core.ExecuteScriptAsync("$('footReview').open=true");
   await Check("!$('footMap').hidden");
   await Snap("tree-bases");
   File.WriteAllText(Path.Combine(root,"bases-result.txt"),await core.ExecuteScriptAsync("[$('footLabel').textContent,$('footNote').textContent]"));
   return;
  }
  prefs.units=[p with {key=""},new("AD5X","192.168.1.81","TEST2954")];Devices();
  Send(new{type="found",items=prefs.units.Select(u=>new{u.serial,u.ip,label=u.name})});
  if(!string.IsNullOrEmpty(file)){
   await Add(file,true);var plate=plates[0];
   var req=JsonNode.Parse("""{"confirmed":true,"slots":[2],"start":false,"level":true}""")!;
   req["slotSignature"]=Lan.Signature(d);
   await plate.Upload(p,d,req);Expect(s.uploads==1,"upload");
   blocked=false;try{plate.Map(d,[1]);}catch{blocked=true;}Expect(blocked,"mismatched material");
   d["status"]="printing";blocked=false;try{await plate.Upload(p,d,req);}catch{blocked=true;}Expect(blocked&&s.uploads==1,"busy interlock");d["status"]="ready";
   prefs.files=[plate.path];
   foreach(var response in new[]{"""{"code":2}""","""{"status":"unknown"}""","""{"code":0,"err":2}"""}){
    s.response=response;blocked=false;
    try{await SendPlate(plate,p,d,req);}catch{blocked=true;}
    Expect(blocked&&plates.Count==1&&prefs.sent.Count==0&&prefs.files.Count==1,"unconfirmed send changed queue");
   }
   s.response="""{"code":0}""";
   await SendPlate(plate,p,d,req);
   Expect(plates.Count==0&&prefs.files.Count==0&&!prefs.sent.Single().start&&File.Exists(file),"upload-only queue");
   await Task.Delay(150);
   await Check("switchTo('plates');$('sentHistory').open && !files.length && !q('#sentRows button').disabled");
   await Snap("sent");
   var saved=prefs.sent.Single();
   prefs.sent[0]=saved with {hash="wrong"};
   blocked=false;try{await RestorePlate("wrong");}catch{blocked=true;}
   Expect(blocked&&plates.Count==0,"changed file restored");
   prefs.sent[0]=saved;
   await core.ExecuteScriptAsync("q('#sentRows button').click()");
   for(int wait=0;wait<100&&plates.Count==0;wait++)await Task.Delay(50);
   await Task.Delay(150);
   await Check("q('#sentRows button').disabled && files.length===1 && q('#list .plateStar').ariaPressed==='false'");
   await core.ExecuteScriptAsync("q('#list .plateStar').click()");
   await Task.Delay(200);
   await Check("$('starOnly').click();!!q('#list .plateStar[aria-pressed=true]') && !!q('#short .plateStar[aria-pressed=true]')");
   var roundTrip=JsonSerializer.Deserialize<Settings>(JsonSerializer.Serialize(prefs))!;
   Expect(roundTrip.stars.Contains(plate.hash)&&roundTrip.sent.Single().hash==plate.hash,"remember star and sent");
   req["start"]=s.start=true;
   await SendPlate(plates[0],p,d,req);
   Expect(plates.Count==1&&prefs.files.Count==1&&prefs.sent.Single().start,"keep starred on start");
   await Snap("starQueue");
   StarPlate(plate.hash,false);
   await Task.Delay(150);
   await Check("!q('#list .plate');");
   await core.ExecuteScriptAsync("$('starOnly').click();switchTo('monitor')");
   await SendPlate(plates[0],p,d,req);
   Expect(plates.Count==0&&prefs.sent.Single().start,"remove unstarred on start");
   await RestorePlate(plate.hash);
   prefs.sent.Clear();
   var older=plate with {name="Earlier",hash="000000"+plate.hash,path="earlier.3mf"};
   var readded=plate with {name="Re-added",hash="111111"+plate.hash,path="readded.3mf"};
   plates.AddRange([older,readded]);
   prefs.events=[new("now","Added "+readded.name+" to the local queue.")];
   foreach(var job in new[]{plate,older,readded}){
    prefs.events.Add(new("now",p.name+" • printing • "+job.UploadName()));
    prefs.events.Add(new("then",p.name+" • Upload accepted with start requested • "+job.name));
   }
   UpgradeQueue();
   Expect(plates.Single()==readded&&prefs.sent.Count==2&&prefs.sent[0].hash==plate.hash,"legacy transfer order and re-add");
   plates.Clear();
   await RestorePlate(plate.hash);UpgradeQueue();
   Expect(plates.Count==1,"legacy replay");
   prefs.events.Clear();prefs.sent.Clear();Queue();
   s.start=false;
  }
  await Snap("dashboard");
  await Check("$('hostAdd').click();$('hostPort').value==='8898'&&$('hostKey').type==='password'");
  await core.ExecuteScriptAsync("$('modal').close()");
  await Task.Delay(80);

  await Check("document.querySelectorAll('.card').length===2 && document.body.scrollWidth<=innerWidth");
  await Check("pair(0);$('pin').type==='password' && $('name').value==='AD5X OG'");
  await Snap("pair");
  await core.ExecuteScriptAsync("$('modal').close()");
  var station=JsonNode.Parse("""{"status":"ready","hasMatlStation":true,"hasRightFilament":false,"matlStationInfo":{"currentSlot":1,"currentLoadSlot":1,"stateAction":4,"slotInfos":[{"slotId":1,"hasFilament":true,"materialName":"PLA","materialColor":"#BCBCBC"},{"slotId":2,"hasFilament":true,"materialName":"PLA","materialColor":"#bcbcbc"},{"slotId":3,"hasFilament":true,"materialName":"PLA","materialColor":"#BCBCBC"},{"slotId":4,"hasFilament":true,"materialName":"PLA-CF","materialColor":"#F72224"}]}}""")!;
  Send(new{type="detail",i=0,data=Lan.Status(station)});
  station["status"]="printing";station["hasRightFilament"]=true;station["matlStationInfo"]!["currentSlot"]=3;
  Lan.Slots(station)[2]!["materialColor"]="#FFFFFF";
  Send(new{type="detail",i=1,data=Lan.Status(station)});
  await Snap("liveIFS");
  await Check("q('#card0 .source em').textContent==='Selected' && document.querySelectorAll('#card0 .backup').length===2 && q('#card1 .source em').textContent==='In use' && !q('#card1 .backup') && q('#card1 .source code').textContent==='#FFFFFF'");
  await Check("refillHint(statusData[0],['1','2']).includes('→ 3')&&!refillHint(statusData[0],['1','2']).includes('→ 2')");
  if(plates.Count>0){
   await Check("review(0);q('.slotPick').value='1';q('.slotPick').dispatchEvent(new Event('change'));q('.refillHint').textContent.includes('2, 3')");
   await core.ExecuteScriptAsync("q('#body .plateStar').click()");
   await Task.Delay(200);
   await Check("q('#body .plateStar').ariaPressed==='true' && q('.slotPick').value==='1'");
   StarPlate(plates[0].hash,false);
   await core.ExecuteScriptAsync("$('modal').close()");
  }
  var stationInfo=station["matlStationInfo"]!;
  stationInfo["currentSlot"]=0;stationInfo["currentLoadSlot"]=2;
  Lan.Slots(station)[0]!["hasFilament"]=false;Lan.Slots(station)[3]!["hasFilament"]=null;
  Send(new{type="detail",i=1,data=Lan.Status(station)});
  await Task.Delay(120);
  await Check("!q('#card1 .source')&&!q('#card1 .backup')&&q('#card1 .feedSlot em').textContent==='Empty'&&q('#card1 .feedSlot:last-child em').textContent==='Unknown'");
  stationInfo["stateAction"]=1;Send(new{type="detail",i=1,data=Lan.Status(station)});
  await Task.Delay(120);await Check("q('#card1 .source em').textContent==='Loading'&&!q('#card1 .backup')");
  station["hasMatlStation"]=false;Send(new{type="detail",i=1,data=Lan.Status(station)});
  await Task.Delay(120);await Check("!q('#card1 .feedSlot')");
  Send(new{type="detail",i=0,data=Lan.Status(d)});
  d["status"]="printing";d["printProgress"]=.34;d["printLayer"]=42;d["targetPrintLayer"]=124;d["estimatedTime"]=4554;d["printFileName"]="Validation.3mf";
  Send(new{type="detail",i=1,data=Lan.Status(d)});
  await Snap("connected");
  await Check("!document.querySelector('#card1 [data-do=pause]').disabled&&document.querySelector('#card0 [data-do=pause]').disabled");
  if(plates.Count>0){
   await Check("review(0);$('target').value==='0'&&$('mode').value==='save'&&document.querySelector('.slotPick').options[1].disabled");
   await Snap("review");
   await Check("receive({type:'offline',i:0,text:'Validation'});!document.querySelector('[data-do=upload]') && $('target').selectedIndex===-1");
   d["status"]="ready";Send(new{type="detail",i=0,data=Lan.Status(d)});
   await Task.Delay(150);
   await Check("!$('target').options[0].disabled&&!document.querySelector('[data-do=upload]')");
   await core.ExecuteScriptAsync("$('modal').close()");
  }
  await Check("options();$('accent').type==='color'");
  await Check("document.querySelectorAll('[data-preset]').length===20&&document.querySelectorAll('[data-font]').length===20&&document.querySelectorAll('[data-shape-id]').length===12");
  await Snap("themes");
  await Check("getComputedStyle(document.querySelector('.brand i')).maskImage.includes('mark.svg')&&getComputedStyle(document.querySelector('.brand i')).backgroundColor==='rgb(255, 164, 100)'");
  Expect(brandColor.Equals("#ffa464",StringComparison.OrdinalIgnoreCase),"Default window badge");
  await core.ExecuteScriptAsync("""
    document.querySelector('[data-preset="19"]').click();
    document.querySelector('[data-tab="2"]').click();
    document.querySelector('[data-font="19"]').click();
    document.querySelector('[data-shape-id="9"]').click();
    $('size').value=120;$('size').oninput({target:$('size')});
    $('fade').value=45;$('fade').oninput({target:$('fade')});
    document.fonts.ready.then(()=>window.fontReady=[...document.fonts].filter(f=>f.status==='loaded').length);
  """);
  await Snap("themeControls");
  await Check("document.body.dataset.shape==='9'&&document.body.style.getPropertyValue('--size')==='1.2'&&document.body.style.getPropertyValue('--fill')==='55%'&&$('sampleName').textContent.includes('Audiowide')&&window.fontReady===10");
  await core.ExecuteScriptAsync("$('modal').close()");
  await Task.Delay(100);
  await Check("document.body.dataset.shape==='0'&&!$('modal').classList.contains('appearance')");
  await core.ExecuteScriptAsync("""
    options();
    document.querySelector('[data-preset="3"]').click();
    document.querySelector('[data-shape-id="3"]').click();
    document.querySelector('[data-font="16"]').click();
    $('second').value='#55aadd';$('second').dispatchEvent(new Event('input'));
    $('scale').value='115';$('scale').dispatchEvent(new Event('input'));
    $('size').value='130';$('size').dispatchEvent(new Event('input'));
    $('motion').click();$('price').value='26.5';$('price').dispatchEvent(new Event('input'));
    document.querySelector('[data-do="save"]').click();
  """);
  await Snap("brutalTheme");
  await Check("getComputedStyle(document.querySelector('.brand i')).backgroundColor!=='rgb(255, 164, 100)'");
  Expect(!brandColor.Equals("#ffa464",StringComparison.OrdinalIgnoreCase),"Recolored window badge");
  await Check("!$('modal').open&&style.shape===3&&style.theme===3&&style.font===16&&price===26.5&&document.body.classList.contains('spectrum')&&document.body.style.getPropertyValue('--second')==='#55aadd'");
  await Check("options();$('scale').value==='115'&&$('size').value==='130'&&$('price').value==='26.5'&&$('motion').checked&&$('second').value==='#55aadd'");
  await core.ExecuteScriptAsync("""
    $('defaultLook').click();
    $('price').value=20;$('price').dispatchEvent(new Event('input'));
    document.querySelector('[data-do="save"]').click()
  """);
  await Task.Delay(180);
  await Check("!$('modal').open&&style.theme===0&&style.shape===0&&price===20&&!document.body.classList.contains('spectrum')");
  await Check("tune(1);$('vnozzle').max==='230'");
  await core.ExecuteScriptAsync("$('modal').close()");
  await Check("watch[0]=true;card(0);!!$('feed0')");
  Send(new{type="frame",i=0,image=Convert.ToBase64String(jpg.ToArray())});
  await Task.Delay(350);await Check("$('feed0').naturalWidth===100");
  await Check("$('fresh0').textContent==='Live'");
  await Check("lastFrame[0]-=8500;cameraAge(0);$('fresh0').textContent.includes('ago')");
  if(Environment.GetEnvironmentVariable("BRUTAL_TEST_CAD")=="1"&&Environment.GetEnvironmentVariable("BRUTAL_ONLY_PROFILES")!="1"){
   async Task Until(string js){
    for(int n=0;n<85;n++){if((await core.ExecuteScriptAsync(js))=="true")return;await Task.Delay(150);}
    await Snap("problem");
    throw new Exception("Timeout "+js+" "+await core.ExecuteScriptAsync("[window.cadError,$('modelHint')?.textContent,$('toast')?.textContent,$('resultNote')?.textContent,$('layerLabel')?.textContent]"));
   }
   await core.ExecuteScriptAsync("indexedDB.deleteDatabase('brutal-workbench').onsuccess=()=>switchTo('design')");
   await Until("window.cadReady===true");
   await Snap("studio");
   await Check("window.studioTest.solid && studioTest.volume>35000 && studioTest.volume<46000");
   async Task Mouse(string type,double x,double y,string button="none",int modifiers=0){
    int buttons=type=="mouseReleased"?0:button=="left"?1:button=="right"?2:0;
    var input=new{type,x,y,button,buttons,modifiers,clickCount=type=="mouseMoved"?0:1,pointerType="mouse"};
    await core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",JsonSerializer.Serialize(input));
   }
   async Task<(double x,double y)> Center(string css){
    var json=await core.ExecuteScriptAsync("(()=>{let t=document.querySelector("+JsonSerializer.Serialize(css)+"),r=t.getBoundingClientRect();if(t.closest('.inspector')&&!t.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))){t.scrollIntoView({block:'center',behavior:'instant'});r=t.getBoundingClientRect()}return [r.left+r.width/2,r.top+r.height/2]})()");
    var xy=JsonSerializer.Deserialize<double[]>(json)!;return(xy[0],xy[1]);
   }
   async Task ClickAt(double x,double y,string button="left"){
    await Mouse("mouseMoved",x,y);
    await Mouse("mousePressed",x,y,button);await Mouse("mouseReleased",x,y,button);
   }
   async Task Click(string css,string button="left"){
    var (x,y)=await Center(css);await ClickAt(x,y,button);
   }
   async Task Drag(double x,double y,double dx,double dy,string button="left"){
    await Mouse("mouseMoved",x,y);await Mouse("mousePressed",x,y,button);
    for(int i=1;i<=4;i++)await Mouse("mouseMoved",x+dx*i/4,y+dy*i/4,button);
    await Mouse("mouseReleased",x+dx,y+dy,button);
   }
   await Click("#openVersions");
   await Until("$('versions').open");await Click("#checkpoint");
   await Until("document.querySelectorAll('#backupList button').length===1");
   await Click("#closeVersions");
   await Click("[data-shape=Box]");await Check("studioTest.snapshot().items.length===8");
   await Click("#openVersions");await Until("$('versions').open");await Click("#backupList button");
   await Check("studioTest.snapshot().items.length===7&&studioTest.solid");
   await Click("#undoD");await Check("studioTest.snapshot().items.length===8");await Click("#redoD");
   await Click("[data-shape=Cylinder]");
   await Check("studioTest.solid && studioTest.snapshot().items.length===8");
   var (cx,cy)=await Center("#handles .heightGrip");
   await ClickAt(cx+24,cy,"right");
   await Snap("menu");
   await Check("!$('partMenu').hidden&&$('partMenu').textContent.includes('Cylinder 1')");
   await Click("[data-tool=move]");
   await Check("!$('moveHint').hidden");
   await Mouse("mouseMoved",cx+195,cy-50);
   await Snap("position");
   await ClickAt(cx+195,cy-50);
   await Check("$('moveHint').hidden&&Math.abs(studioTest.snapshot().items[7].x)>4&&studioTest.snapshot().items[0].x===0");
   await Click("#parts [data-id='7']","right");
   await Check("!$('partMenu').hidden");
   await Click("[data-tool=clone]");
   await Check("studioTest.snapshot().items.length===9&&studioTest.snapshot().items[8].type==='Cylinder'");
   await Click("#undoD");await Click("#undoD");
   await Check("studioTest.snapshot().items[7].x===0&&studioTest.snapshot().items.length===8");
   await Click("#undoD");
   await Drag(cx+140,cy+90,60,40,"right");
   await Check("$('partMenu').hidden&&studioTest.snapshot().items.length===7");
   await Click("#fit");
   await Click("[data-shape=Sketch]");
   await Check("$('sketchPad').open&&studioTest.snapshot().items.length===7");
   var (px,py)=await Center("#pen");
   await Mouse("mousePressed",px-115,py+70,"left");
   for(int n=0;n<=68;n++){
    double a=(n+23)*Math.PI/36;
    await Mouse("mouseMoved",px+134*Math.Cos(a),py+(87+19*Math.Sin(5*a))*Math.Sin(a),"left");
   }
   await Mouse("mouseReleased",px-110,py+75,"left");
   await Check("!$('createSketch').disabled&&$('exactPen').classList.contains('selected')");
   await Click("#softPen");
   await core.ExecuteScriptAsync("$('drawX').value=62;$('drawY').value=41;$('drawZ').value=26");
   await Snap("drawing");
   await Click("#createSketch");
   await Check("!$('sketchPad').open&&studioTest.solid&&studioTest.snapshot().items[7].smooth===3&&studioTest.snapshot().items[7].h===26");
   await Snap("shape");
   var (hx,hy)=await Center(".heightGrip");
   await Drag(hx+36,hy,0,-32);
   await Check("studioTest.snapshot().items[7].h>28&&studioTest.solid");
   await Click("#undoD");
   await Click("#parts [data-id='7']","right");
   await Click("[data-tool=mirror]");await Click("[data-tool=mirror]");
   await Check("studioTest.snapshot().items[7].flipx&&studioTest.solid");
   await Click("#undoD");
   await Click("#parts [data-id='7']","right");await Click("[data-tool=move]");
   await Mouse("mouseMoved",hx+118,hy+61);
   await core.CallDevToolsProtocolMethodAsync("Input.dispatchKeyEvent","""{"type":"keyDown","key":"Escape","code":"Escape","windowsVirtualKeyCode":27}""");
   await Check("$('moveHint').hidden&&studioTest.snapshot().items[7].x===0");
   await Drag(hx,hy,0,-38);
   await Check("studioTest.snapshot().items[7].h>28&&studioTest.solid");
   var (gx,gy)=await Center(".cornerGrip[data-u='1'][data-v='-1']");
   await Drag(gx,gy,37,28);
   await Check("studioTest.snapshot().items[7].w!==62&&studioTest.solid");
   await Snap("adjusted");
   await core.ExecuteScriptAsync("window.drawn=JSON.parse(JSON.stringify(studioTest.snapshot()));drawn.items=[drawn.items[7]];drawn.name='Freehand test'");
   await Click("#undoD");await Click("#undoD");
   await Check("studioTest.snapshot().items[7].w===62&&studioTest.snapshot().items[7].h===26");
   await Click("#editSketch");
   await Check("$('sketchPad').open && $('softPen').classList.contains('selected')");
   await Click("#exactPen");await Click("#createSketch");
   await Check("studioTest.snapshot().items[7].smooth===0&&studioTest.solid");
   await Click("#undoD");await Click("#undoD");
   await Check("studioTest.snapshot().items.length===7 && studioTest.solid");

   await core.ExecuteScriptAsync("""
   (async()=>{
    let confirm=window.confirm;
    window.confirm=()=>true;
    try{
     let t=studioTest, vol=t.volume;
     let doc=new File([JSON.stringify(t.snapshot())],"original.brutal");
     let stl=new File([Uint8Array.from(atob(t.stl(false)),c=>c.charCodeAt(0))],"sample.stl");
     try{
      await t.importFile(stl);
      if(!t.solid||Math.abs(vol-t.volume)>2)throw Error("STL geometry mismatch "+t.volume+" "+$('modelHint').textContent);
      const obj=new File(["v 0 0 0\nv 10 0 0\nv 0 10 0\nv 0 0 6\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n"],"tetra.obj");
      await t.importFile(obj);
      if(!t.solid||Math.abs(100-t.volume)>.01)throw Error("OBJ geometry mismatch "+t.volume+" "+$('modelHint').textContent);
     }finally{await t.importFile(doc)}
     if(!t.solid||Math.abs(vol-t.volume)>.1||t.snapshot().items.length!==7)throw Error("Design mismatch");
     for(let shape of ["Box","Sphere","Cone","Hex","Ring","Hole"]){
      document.querySelector('[data-shape='+shape+']').click();
      let solid=t.solid;
      $('undoD').click();
      if(!solid||Math.abs(vol-t.volume)>.1)throw Error("Shape or undo failed "+shape);
     }
     window.roundTrip=true;
    }catch(e){window.cadError=e.message;window.roundTrip=false}
    finally{window.confirm=confirm}
   })()
   """);
   await Until("typeof window.roundTrip==='boolean'");
   if((await core.ExecuteScriptAsync("window.roundTrip"))!="true")throw new Exception(await core.ExecuteScriptAsync("window.cadError"));
   await Check("$('sliceTab').click();!$('sliceFields').hidden");
   await Snap("settings");
   await core.ExecuteScriptAsync("studioTest.slice()");
   await Until("window.studioTest.ready3");
   await Snap("toolpaths");
   await core.ExecuteScriptAsync("window.initialView=studioTest.orbit.join(',')");
   var (ux,uy)=await Center("#paths3d");
   await Drag(ux,uy,97,65);
   await Check("studioTest.orbit.join(',')!==window.initialView");
   await Snap("orbited");
   await Click("#flatMode");
   await Check("!$('plot').hidden&&$('paths3d').hidden");
   await Click("#volMode");
   await Click("#soloPath");await Check("$('soloPath').checked");
   await Click("#soloPath");
   await Click("[data-role='2']");
   await Check("document.querySelector('[data-role=\"2\"]').getAttribute('aria-pressed')==='false'");
   await Click("[data-role='2']");
   await Check("studioTest.ready3&&studioTest.layer===+$('range').max");
   await Click("#firstPath");
   await core.ExecuteScriptAsync("$('upLayer').click()");
   await Until("studioTest.layer===2");
   await Check("window.studioTest.paths>30");
   await core.ExecuteScriptAsync("switchTo('design');$('editTab').click()");
   await core.ExecuteScriptAsync("""
    (async()=>{
     const yes=window.confirm;
     try{
      window.confirm=()=>true;
      await studioTest.importFile(new File([JSON.stringify(drawn)],'drawn.brutal'));
      window.savedTest=true;
     }finally{window.confirm=yes}
    })()
   """);
   await Until("window.savedTest===true");
   await Check("studioTest.solid&&studioTest.snapshot().items[0].points.length>20&&studioTest.snapshot().items[0].h>28");
   await Snap("freehand");
   await Click("#sliceLocal");
   await Until("studioTest.ready3 && $('viewTitle').textContent.includes('Freehand')");
   await Snap("freehandLayer");
   await core.ExecuteScriptAsync("""
    switchTo('design');$('editTab').click();
    const oldConfirm=window.confirm;window.confirm=()=>true;
    $('newPart').click();window.confirm=oldConfirm;
    document.querySelector('[data-shape=Box]').click();
    const heightField=document.querySelector('input[data-field=h]');
    heightField.value=40;heightField.onchange();$('partName').value='Angled bore';$('fit').click();
    window.cutCheck=(diameter,length)=>studioTest.solid&&Math.abs(55*36*40-studioTest.volume-48*Math.sin(Math.PI/48)*(diameter/2)**2*length)<0.25;
    window.hole=()=>studioTest.snapshot().items[1];
   """);
   async Task<(double x,double y)> World(string point){
    string data=await core.ExecuteScriptAsync("studioTest.screen("+point+")");
    var xy=JsonSerializer.Deserialize<double[]>(data)!;return(xy[0],xy[1]);
   }
   await Check("studioTest.volume===79200||Math.abs(studioTest.volume-79200)<.01");
   var (fx,fy)=await World("4,-18,10");
   await Click("[data-shape=Hole]");
   await Click("#parts [data-id='1']","right");await Click("[data-tool=move]");
   await ClickAt(fx,fy);
   await Check("hole().drill&&cutCheck(8,36)");
   await Click("#undoD");await Click("#undoD");
   await ClickAt(fx,fy,"right");await Click("[data-tool=drill]");
   await Check("hole().drill&&cutCheck(6,36)");
   await Snap("horizontal");
   await Click("#parts [data-id='1']","right");await Click("[data-tool=move]");
   await Check("!$('moveModes').hidden&&document.querySelector('[data-mode=face]').classList.contains('selected')");
   var (sx,sy)=await World("27.5,1,26");
   await Mouse("mouseMoved",sx,sy);await Snap("placeHole");
   await ClickAt(sx,sy);
   await Check("hole().x===27.5&&Math.abs(hole().z-26)<.4&&cutCheck(6,55)");
   await Click("#snapHole");
   var (tx,ty)=await World("7,2,40");
   await ClickAt(tx,ty);
   await Check("hole().z===40&&cutCheck(6,40)");
   await Click("#snapHole");await ClickAt(fx,fy);
   await Check("hole().y===-18&&Math.abs(hole().z-10)<.4&&cutCheck(6,36)");
   await core.ExecuteScriptAsync("window.entry=hole().z;$('slope').value=20;$('slope').onchange()");
   await Check("hole().z===entry&&cutCheck(6,36/Math.cos(Math.PI/9))");
   await Snap("angled");
   await Click("#parts [data-id='1']","right");await Click("[data-tool=move]");
   await Click("[data-mode=z]");
   var (zx,zy)=await World("4,-18,14");
   await ClickAt(zx,zy);
   await Check("Math.abs(hole().z-14)<.4&&hole().ry===70&&cutCheck(6,36/Math.cos(Math.PI/9))");
   await Click("#undoD");await Check("hole().z===entry");
   await Click("#fullBore");
   await Check("hole().blind&&studioTest.volume>78700");
   await Click("#undoD");
   await Check("cutCheck(6,36/Math.cos(Math.PI/9))");
   await core.ExecuteScriptAsync("""
    (async()=>{const doc=new File([JSON.stringify(studioTest.snapshot())],"test.brutal");
     const old=window.confirm;window.confirm=()=>true;
     try{await studioTest.importFile(doc);window.boreSaved=true}finally{window.confirm=old}})()
   """);
   await Until("window.boreSaved===true");
   await Check("cutCheck(6,36/Math.cos(Math.PI/9))");
   await Click("#sliceLocal");
   await Until("studioTest.ready3&&$('viewTitle').textContent.includes('Angled bore')");
   await Snap("boreSlice");
   await core.ExecuteScriptAsync("switchTo('design');$('editTab').click()");
   await Click("#parts [data-id='1']","right");await Click("[data-tool=thread]");
   await Check("$('threads').open&&$('threadPreset').value==='6,1'&&!$('threadApply').disabled");
   await Snap("threads");
   await Click("#threadApply");
   await Check("hole().thread.pitch===1&&hole().ry===70&&hole().z===entry&&studioTest.solid");
   await Snap("tapped");
   await Click("#threadEdit");await Click("#threadRemove");await Check("!hole().thread&&cutCheck(6,36/Math.cos(Math.PI/9))");
   await Click("#undoD");
   await Click("#threadMate");
   await Check("studioTest.snapshot().items[2].thread.pitch===1&&studioTest.snapshot().items[2].thread.gap===0&&studioTest.solid");
   await Click("#threadEdit");await core.ExecuteScriptAsync("$('threadHand').value='left';$('threadPitch').value=1.25");
   await Click("#threadApply");
   await Check("studioTest.snapshot().items[2].thread.hand==='left'&&studioTest.solid");
   await Click("#threadMate");await Check("studioTest.snapshot().items[3].type==='Ring'&&studioTest.snapshot().items[3].hexNut&&studioTest.snapshot().items[3].thread.hand==='left'&&studioTest.snapshot().items[3].thread.pitch===1.25&&studioTest.snapshot().items[3].bore===6&&studioTest.solid");
   await Click("#threadEdit");await core.ExecuteScriptAsync("$('threadGap').value=1;$('threadGap').oninput()");
   await Check("$('threadApply').disabled");
   await Click("#threadCancel");
   var testPair=Environment.GetEnvironmentVariable("BRUTAL_TEST_THREADS");
   if(!string.IsNullOrEmpty(testPair)){
    var doc=JsonSerializer.Serialize(File.ReadAllText(testPair));
    await core.ExecuteScriptAsync("window.testPairDoc="+doc);
    await core.ExecuteScriptAsync("""
     (async()=>{const old=window.confirm;window.confirm=()=>true;
      try{
       await studioTest.importFile(new File([testPairDoc],"pair.brutal"));
       window.pairVolume=studioTest.volume;
       await studioTest.importFile(new File([JSON.stringify(studioTest.snapshot())],"again.brutal"));
       window.pairReady=true;
      }catch(err){window.cadError=err.message}finally{window.confirm=old}
     })()
    """);
    await Until("window.pairReady===true");
    await Check("studioTest.snapshot().items.length===4&&studioTest.solid&&Math.abs(studioTest.volume-pairVolume)<.005");
    await Snap("pair");
    await Check("(()=>{let b=atob(studioTest.stl(true)),edges=new Map;for(let i=96;i<b.length;i+=50){let pts=[0,12,24].map(d=>b.slice(i+d,i+d+12));for(let k=0;k<3;k++){let a=pts[k],c=pts[(k+1)%3];if(a===c)return false;let id=a<c?a+c:c+a;edges.set(id,(edges.get(id)||0)+1)}}return [...edges.values()].every(n=>n===2)})()");
    await Click("#sliceLocal");
    await Until("studioTest.ready3&&$('viewTitle').textContent.includes('Thread fit')");
    await Snap("fitSlice");
   await Click("#firstPath");await Click("#layerPlay");await Task.Delay(520);await Click("#layerPlay");await Check("studioTest.layer>1&&$('layerPlay').textContent==='Play'");
   await Click("#allPaths");await Check("studioTest.layer===115");
   }


   await core.ExecuteScriptAsync("""
    switchTo('design');$('editTab').click();
    (()=>{let old=window.confirm;window.confirm=()=>true;try{$('newPart').click()}finally{window.confirm=old}})();
    window.dimTest=(k,v)=>{const f=document.querySelector('input[data-field="'+k+'"]');f.value=v;f.onchange()};
    document.querySelector('[data-shape=Hex]').click();dimTest('w',24);dimTest('h',5.25);dimTest('x',32);dimTest('y',-14);dimTest('rz',17);
    $('partName').value='Centered hex test';$('fit').click();
    window.postTest=()=>studioTest.snapshot().items[1];
   """);
   await Click("#parts [data-id='0']","right");await Click("#centeredPost");
   await Check("postTest().x===32&&postTest().y===-14&&postTest().z===5.25&&postTest().w===12&&studioTest.solid");
   await Click("#threadEdit");await Click("#threadApply");
   await Check("postTest().thread.pitch===1.75&&studioTest.solid");
   await core.ExecuteScriptAsync("dimTest('x',-12);dimTest('y',5);dimTest('z',1.75)");
   await Check("postTest().x===-12&&postTest().y===5&&postTest().z===1.75");
   await Click("#parts [data-id='1']","right");await Click("#matchXYMenu");await Click("[data-base='0']");
   await Check("postTest().x===32&&postTest().y===-14&&postTest().z===1.75&&postTest().thread.pitch===1.75");
   await Click("#undoD");await Check("postTest().x===-12&&postTest().y===5");
   await Click("#parts [data-id='1']","right");await Snap("centering");await Click("#onTopMenu");await Click("[data-base='0']");
   await Check("postTest().x===32&&postTest().y===-14&&postTest().z===5.25&&postTest().thread.pitch===1.75&&studioTest.solid");
   await Click("#undoD");
   await core.ExecuteScriptAsync("$('placeTop').scrollIntoView({block:'center'})");
   await Click("#placeTop");await Check("postTest().x===32&&postTest().y===-14&&postTest().z===5.25&&studioTest.solid");
   await Click("#fit");await Snap("stacked");
   await Click("#sliceLocal");
   await Until("studioTest.ready3&&$('viewTitle').textContent.includes('Centered hex')");
   await Snap("stackSlice");
   await core.ExecuteScriptAsync("switchTo('design');$('editTab').click();dimTest('h',35);$('fit').click()");
   await Check("postTest().thread.pitch===1.75&&$('pitchInfo').textContent.includes('20 turns')&&studioTest.solid");
   var gripPoint=await Center(".heightGrip");
   await Mouse("mouseMoved",gripPoint.x,gripPoint.y);
   await Mouse("mousePressed",gripPoint.x,gripPoint.y,"left");
   await Mouse("mouseMoved",gripPoint.x,gripPoint.y-47,"left");
   await Check("!$('moveHint').hidden&&$('pitchInfo').textContent.includes('1.75 mm pitch')&&+$('props').querySelector('[data-field=h]').value>35&&postTest().h===35");
   await Snap("fixedPitch");
   await Mouse("mouseReleased",gripPoint.x,gripPoint.y-47,"left");
   await Check("studioTest.solid&&postTest().thread.pitch===1.75&&postTest().h>35&&postTest().z===5.25");
   await Click("#undoD");await Check("postTest().h===35&&studioTest.solid");
   await core.ExecuteScriptAsync("dimTest('h',17.5)");
   await Check("postTest().h===17.5&&postTest().thread.pitch===1.75&&$('pitchInfo').textContent.includes('10 turns')&&studioTest.solid");
   await core.ExecuteScriptAsync("dimTest('w',16);dimTest('h',60);$('threadEdit').click();$('threadPitch').value=2;$('threadApply').click();$('fit').click();window.nutTest=()=>studioTest.snapshot().items[2]");
   await Check("postTest().thread.pitch===2&&postTest().w===16&&studioTest.solid");
   var shaft=await World("32,-14,32");
   await ClickAt(shaft.x,shaft.y,"right");
   await Check("!$('partMenu').hidden&&$('makeNut').textContent==='Make a nut'");
   await Snap("makeNutMenu");
   await Click("#makeNut");
   await Check("!$('threads').open&&$('partMenu').hidden&&studioTest.snapshot().items.length===3&&nutTest().hexNut&&nutTest().bore===16&&nutTest().thread.pitch===2&&nutTest().thread.hand==='right'&&nutTest().thread.gap===.2&&nutTest().z===0&&Math.abs(nutTest().w*Math.sqrt(3)/2-24)<.001&&studioTest.solid");
   await Snap("matchingNut");
   await core.ExecuteScriptAsync("dimTest('w',26);dimTest('h',10)");
   await Check("Math.abs(nutTest().w*Math.sqrt(3)/2-26)<.001&&nutTest().thread.pitch===2&&nutTest().bore===16&&$('pitchInfo').textContent.includes('5 turns')&&studioTest.solid");
   await Click("#undoD");await Click("#undoD");await Click("#undoD");
   await Check("studioTest.snapshot().items.length===2&&postTest().w===16&&postTest().h===60&&studioTest.solid");
   await Click("#parts [data-id='1']","right");await Click("#roundMate");
   await Check("!nutTest().hexNut&&nutTest().bore===16&&nutTest().thread.pitch===2&&studioTest.solid");
   async Task Modified(double x,double y,int mod){
    await Mouse("mouseMoved",x,y,"none",mod);await Mouse("mousePressed",x,y,"left",mod);await Mouse("mouseReleased",x,y,"left",mod);
   }
   await core.ExecuteScriptAsync("window.chosen=()=>[...document.querySelectorAll('#parts .selected')].map(b=>b.dataset.id).join(',');window.groupItems=()=>studioTest.snapshot().items;window.setG=(f,v)=>{f.value=v;f.dispatchEvent(new Event('input'))}");
   var (p0x,p0y)=await Center("#parts [data-id='0']");
   var (p1x,p1y)=await Center("#parts [data-id='1']");
   var (p2x,p2y)=await Center("#parts [data-id='2']");
   await ClickAt(p0x,p0y);await Modified(p2x,p2y,2);
   await Check("chosen()==='0,2'&&$('groupScale')&&$('handles').hidden");
   await Modified(p2x,p2y,2);await Check("chosen()==='0'&&!$('groupScale')");
   await Modified(p2x,p2y,8);await Check("chosen()==='0,1,2'");
   await Modified(p1x,p1y,8);await Check("chosen()==='0,1'");
   await ClickAt(p0x,p0y);
   shaft=await World("32,-14,32");
   await Modified(shaft.x,shaft.y,2);
   await Check("chosen()==='0,1'&&$('groupScale')&&$('handles').hidden");
   await ClickAt(shaft.x,shaft.y,"right");await Check("chosen()==='0,1'&&!!$('scalePicked')");
   await Click("#scalePicked");
   await core.ExecuteScriptAsync("window.initialNut=JSON.stringify(nutTest());setG($('groupPercent'),125)");
   await Snap("multiSelection");
   await Click("#groupScale");
   await Check("chosen()==='0,1'&&postTest().h===75&&postTest().w===20&&postTest().thread.pitch===2&&postTest().z===groupItems()[0].h&&groupItems()[0].w===30&&groupItems()[0].x===postTest().x&&JSON.stringify(nutTest())===initialNut&&studioTest.solid");
   await Click("#undoD");await Check("chosen()==='0,1'&&postTest().h===60&&groupItems()[0].w===24");
   await Click("#redoD");await Check("chosen()==='0,1'&&postTest().h===75");
   await Click("#undoD");
   await core.ExecuteScriptAsync("setG(document.querySelector('[data-length=z]'),32.625);$('scalePitch').click();$('groupScale').click()");
   await Check("postTest().thread.pitch===1&&postTest().z===2.625&&postTest().h===30&&studioTest.solid");
   await Click("#undoD");
   await Mouse("mouseMoved",shaft.x,shaft.y);await Mouse("mousePressed",shaft.x,shaft.y,"left",8);
   await Mouse("mouseMoved",shaft.x-65,shaft.y+20,"left",8);await Mouse("mouseReleased",shaft.x-65,shaft.y+20,"left",8);
   await Check("chosen()==='0,1'&&postTest().x!==32&&groupItems()[0].x===postTest().x&&groupItems()[0].y===postTest().y&&JSON.stringify(nutTest())===initialNut");
   await Click("#undoD");
   await Click("#duplicate");await Check("chosen()==='3,4'&&groupItems().length===5&&groupItems()[4].z===postTest().z");
   await Click("#removePart");await Check("groupItems().length===3");
   await Click("#undoD");await Check("groupItems().length===5&&chosen()==='3,4'");
   await Click("#undoD");await Check("groupItems().length===3&&chosen()==='0,1'");



  }
  if(Environment.GetEnvironmentVariable("BRUTAL_TEST_LARGE")=="1"&&plates.Count>0){
   await core.ExecuteScriptAsync("switchTo('plates');$('queueSearch').value='truck';queue()");
   await Check("document.querySelectorAll('#list .plate').length===1 && document.querySelector('#list .plate').dataset.index==='0'");
   await core.ExecuteScriptAsync("$('queueSearch').value='';$('queueSort').value='time';queue()");
   await Snap("queue");
   await core.ExecuteScriptAsync("window.viewPlate(window.desk.plates()[0].hash)");
   for(int j=0;j<350;j++){if(await core.ExecuteScriptAsync("!!studioTest.ready3")== "true")break;await Task.Delay(150);}
   await Check("studioTest.ready3 && studioTest.layer===633");
   await Task.Delay(1400);await Snap("truck3d");
   await core.ExecuteScriptAsync("$('labOpen').click();$('labZ').value=50;$('labZ').oninput()");
   await Check("$('layerLab').open&&Math.abs(+$('labLayer').value-250)<4&&$('labMetrics').children.length===8");
   await Snap("layerLab");
   await core.ExecuteScriptAsync("$('labUnits').value=25.4;$('labUnits').onchange()");
   await Check("Math.abs(+$('labZ').value-50/25.4)<.012");
   await core.ExecuteScriptAsync("$('labUnits').value=1;$('labUnits').onchange();$('labAbove').click()");
   await Check("studioTest.layer===+$('labLayer').value+1");
   await core.ExecuteScriptAsync("$('allPaths').click()");
   await Check("studioTest.shown>1000000");
   await core.ExecuteScriptAsync("$('range').value=230;$('range').dispatchEvent(new Event('input'))");
   await Check("studioTest.layer===230");
   await Task.Delay(1200);await Snap("truckcut");
   await core.ExecuteScriptAsync("$('flatMode').click()");
   await Snap("flatTruck");
   await core.ExecuteScriptAsync("switchTo('monitor')");
  }
  if(Environment.GetEnvironmentVariable("BRUTAL_TEST_PROFILES")=="1"){
   async Task WaitFor(string expr,int tries=160){
    for(int z=0;z<tries;z++){if(await core.ExecuteScriptAsync(expr)=="true")return;await Task.Delay(150);}
    await Check(expr);
   }
   await WaitFor("!!window.libraryReady");
   await core.ExecuteScriptAsync("switchTo('library');$('modelSearch').value='AD5X';$('modelSearch').dispatchEvent(new Event('input'));document.querySelector('.pRow').click()");
   await WaitFor("!$('runProfile').disabled");
   await Snap("profiles");
   await core.ExecuteScriptAsync("$('finderOpen').click();$('findText').value='extruder speed';$('findText').dispatchEvent(new Event('input'))");
   await Check("$('finder').open&&$('findResults').textContent.includes('machine_max_speed_e')");
   await core.ExecuteScriptAsync("$('findText').value='speed';$('findText').dispatchEvent(new Event('input'))");
   await Snap("finder");
   await core.ExecuteScriptAsync("$('findText').value='machine_max_speed_e';$('findText').dispatchEvent(new Event('input'));$('findText').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))");
   await Check("!$('finder').open&&$('settingSearch').value==='machine_max_speed_e'&&document.activeElement.dataset.key==='machine_max_speed_e'");
   await core.ExecuteScriptAsync("$('settingSearch').value='';$('settingSearch').dispatchEvent(new Event('input'));window.scrollTo(0,0)");

   await core.ExecuteScriptAsync("$('compareRecipes').click()");
   await WaitFor("$('recipeDiff').open&&!!document.querySelector('#diffRows input:enabled')");
   await Snap("recipes");
   await core.ExecuteScriptAsync("""
    $('diffQuery').value='layer_height';$('diffQuery').dispatchEvent(new Event('input'));
    document.querySelector('#diffRows input[aria-label="Copy layer_height"]').click();$('diffApply').click()
    """);
   await WaitFor("!$('recipeDiff').open");
   await core.ExecuteScriptAsync("$('settingSearch').value='layer_height';$('settingSearch').dispatchEvent(new Event('input'))");
   await Check("Number(document.querySelector('#controlRows [data-key=layer_height]').value)>0");
   await core.ExecuteScriptAsync("$('resetChanges').click();$('settingSearch').value='';$('settingSearch').dispatchEvent(new Event('input'))");
   await Check("$('variant').options.length===4&&$('printerName').textContent==='Flashforge AD5X'&&document.body.scrollWidth<=innerWidth");
   await core.ExecuteScriptAsync("switchTo('design')");
   await WaitFor("!!window.cadReady");
   await core.ExecuteScriptAsync("""
    (()=>{const d=studioTest.snapshot();d.name="Four colors";
    d.items=[0,1,2,3].map(i=>({...d.items[0],name:'Bar '+i,type:'Box',paint:[],w:12,d:18,h:4,x:i*12-18,y:0,z:0,rx:0,ry:0,rz:0,r:0,cut:false,channel:i}));
    d.settings.palette={mode:'AD5X',colors:['#e98745','#4dbdc6','#fff1cd','#955ce4'].map(color=>({color,head:1,nozzle:'0.4'}))};
    const f=new File([JSON.stringify(d)],'four.brutal');const ask=window.confirm;window.confirm=()=>true;studioTest.importFile(f).catch(e=>window.printTestError=e.message).finally(()=>window.confirm=ask)})()
    """);
   await WaitFor("studioTest.snapshot().items.length===4&&studioTest.solid");
   await Snap("colors");
   await core.ExecuteScriptAsync("$('markOpen').click();$('markText').value='OG';$('markText').dispatchEvent(new Event('input',{bubbles:true}))");
   await WaitFor("$('markBox').open&&!$('markMake').disabled");
   await Snap("letter");
   await core.ExecuteScriptAsync("$('markMake').click()");
   await Check("!$('markBox').open&&studioTest.solid&&studioTest.volume>48*18*4&&studioTest.snapshot().items[4].lettering.content==='OG'");
   await core.ExecuteScriptAsync("$('undoD').click();$('markOpen').click();$('markMode').value='engrave';$('markFont').value='audiowide';$('markFont').dispatchEvent(new Event('input',{bubbles:true}))");
   await WaitFor("$('markBox').open&&!$('markMake').disabled");
   await core.ExecuteScriptAsync("$('markMake').click()");
   await Check("!$('markBox').open&&studioTest.solid&&studioTest.volume<48*18*4&&studioTest.snapshot().items[4].cut");
   await core.ExecuteScriptAsync("""
    $('undoD').click();
    const logoFile=new File(['<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="M0 0H10V10H0Z M2 2H8V8H2Z"/></svg>'],'logo.svg');
    studioTest.importFile(logoFile).catch(e=>window.logoError=e.message)
    """);
   await WaitFor("$('markBox').open&&!$('markMake').disabled");
   await core.ExecuteScriptAsync("$('markWidth').value=10;$('markDepth').value=2;$('markMake').click()");
   await Check("!$('markBox').open&&studioTest.solid&&Math.abs(studioTest.volume-(48*18*4+128))<.01");
   await core.ExecuteScriptAsync("$('undoD').click()");
   await core.ExecuteScriptAsync("""
    studioTest.frame('top');$('ruleToggle').click();$('ruleSnap').checked=false;
    for(const x of [-18,18]){let [clientX,clientY]=studioTest.screen(x,0,4);document.querySelector('#viewport canvas').dispatchEvent(new PointerEvent('pointerdown',{clientX,clientY,pointerId:5,button:0,bubbles:true}))}
    """);
   await Check("$('ruleResult').textContent.includes('36 mm')&&$('ruleResult').textContent.includes('1.4173 in')");
   await Snap("measure");
   await core.ExecuteScriptAsync("$('ruleClose').click();$('cutOpen').click();$('cutRecovery').click();$('cutPos').value=1.25;$('cutPos').oninput()");
   await Check("$('cutGraph').getContext('2d').getImageData(420,236,1,1).data[3]===255");
   await Snap("cut");
   await core.ExecuteScriptAsync("$('cutApply').click()");
   await Check("!$('cutBox').open&&studioTest.solid&&studioTest.snapshot().items.length===4&&Math.abs(studioTest.volume-48*18*2.75)<.001&&studioTest.snapshot().items.every(p=>p.z===0&&p.h===2.75)");
   await core.ExecuteScriptAsync("$('undoD').click();$('cutOpen').click();$('cutDir').value='x';$('cutDir').onchange();$('cutPlace').value='flat';$('cutApply').click()");
   await Check("!$('cutBox').open&&studioTest.solid&&studioTest.snapshot().items.length===4&&Math.abs(studioTest.volume-48*18*4)<.001&&Math.max(...studioTest.snapshot().items.map(p=>p.z+p.h))===24");
   await core.ExecuteScriptAsync("$('undoD').click();$('cutOpen').click();$('cutDir').value='y';$('cutDir').onchange();$('cutApply').click()");
   await Check("studioTest.solid&&studioTest.snapshot().items.length===8&&Math.abs(studioTest.volume-48*18*4)<.001");
   await core.ExecuteScriptAsync("$('undoD').click()");

   await core.ExecuteScriptAsync("""
    studioTest.frame('top');$('paintToggle').click();
    window.dab=(mode,channel,x,y,r=2,drag=false)=>{
     $('paintMode').value=mode;$('paintMode').dispatchEvent(new Event('change'));$('paintChannel').value=String(channel);$('paintSize').value=r;
     const point=(t,x)=>{let [clientX,clientY]=studioTest.screen(x,y,4);document.querySelector('#viewport canvas').dispatchEvent(new PointerEvent(t,{clientX,clientY,pointerId:5,button:0,bubbles:true}))};
     point('pointerdown',x);if(drag)point('pointermove',x+4);point('pointerup',x)
    };dab('brush',2,-20,0,2,true);
    """);
   await Check("studioTest.snapshot().items[0].paint?.[0].points.length>1 && designBridge.data().bodies.length===4");
   await core.ExecuteScriptAsync("dab('erase',0,-20,0,1);dab('band',3,-6,0);dab('plane',0,6,0,1)");
   await Check("studioTest.snapshot().items[0].paint.length===2&&studioTest.snapshot().items[1].paint.length===1&&studioTest.snapshot().items[2].paint.length===1&&designBridge.data().bodies.length===4");
   await Snap("paint");
   await core.ExecuteScriptAsync("$('clearPaint').click();$('undoD').click();$('paintToggle').click()");
   await Check("studioTest.snapshot().items[2].paint.length===1");
   await Check("designBridge.data().bodies.length===4");
   await core.ExecuteScriptAsync("""
   switchTo('library');window.setOverride=(k,value)=>{let b=$('settingSearch');b.value=k;b.dispatchEvent(new Event('input'));let e=document.querySelector('[data-key="'+k+'"]');e.value=value;e.dispatchEvent(new Event('input'))};
   setOverride('outer_wall_speed','71');setOverride('layer_height','0.16');setOverride('retraction_speed','31');setOverride('filament_max_volumetric_speed','12');$('editChannelStock').click();$('channelTabs').children[1].click();
   window.stockEdit=(k,value)=>{let e=document.querySelector('[data-stock-key="'+k+'"]');e.value=value;e.dispatchEvent(new Event('input'))};
   const pick=$('channelFilament');pick.value=[...pick.options].find(o=>o.text.startsWith('Flashforge PLA Matte')).value;pick.dispatchEvent(new Event('change'));
   stockEdit('nozzle_temperature','999');$('commitStock').click();
   """);
   await Check("$('channelDialog').open&&$('stockProblem').textContent.length>4");
   await core.ExecuteScriptAsync("stockEdit('nozzle_temperature','215');stockEdit('filament_flow_ratio','0.97');stockEdit('filament_max_volumetric_speed','11.5');$('channelNote').value='Matte blue';$('channelNote').dispatchEvent(new Event('input'))");
   await Snap("stock");
   await Check("$('commitStock').offsetWidth<300&&$('commitStock').parentElement.offsetHeight<125");
   await Check("$('stockProblem').textContent===''&&$('channelDialog').scrollWidth<=$('channelDialog').clientWidth");
   await core.ExecuteScriptAsync("""
   $('commitStock').click();$('runProfile').click()
   """);
   await WaitFor("!!studioTest.ready3&&!$('preview').hidden&&files.at(-1)?.tools.length===4");
   await Check("$('viewMode').value==='1'&&$('colorKey').children.length===4");
   await Snap("fourPreview");
   await core.ExecuteScriptAsync("$('labOpen').click();$('labMode').value=7;$('labMode').onchange();$('labPeak').click()");
   await Check("!$('labPeak').disabled&&$('labMetrics').lastElementChild.textContent!=='Changes0'");
   await core.ExecuteScriptAsync("$('labClose').click()");
   await core.ExecuteScriptAsync("""
    queue();$('batchOpen').click();$('batchNone').click();
    const latestBatch=batchEntries.find(x=>x.f.hash===files.at(-1).hash);
    latestBatch.input.value=2;$('batchMargin').value=10;updateBatch();
    const quant=document.querySelector('#batchNeeds input');quant.value=0;quant.dispatchEvent(new Event('input'));
    $('batchRates').value='preset';$('batchRates').onchange()
    """);
   await Check("$('batchBox').open&&$('batchMetrics').textContent.includes('2 prints')&&$('batchNeeds').children.length===4&&$('batchNote').textContent.includes('short')&&batchEntries.every(v=>v.f.tools.every(t=>t.kg>=0))");
   await Snap("batch");
   await core.ExecuteScriptAsync("""
    $('batchFromPrinter').click();$('batchRates').value='manual';$('batchRates').onchange();$('batchAll').click();$('batchClose').click()
    """);
   await core.ExecuteScriptAsync("$('waste').open=true;$('leadMM').value=1;$('mixVol').value=20;$('leadMM').dispatchEvent(new Event('input'));$('waste').scrollIntoView({block:'nearest'})");
   await WaitFor("!$('showLead').hidden&&$('swapStats').textContent.includes('layer')",30);
   await Check("$('swapMath').textContent.includes('For this pair')");
   await Snap("transition");
   await core.ExecuteScriptAsync("$('openPairs').click()");
   await WaitFor("$('pairBoard').open&&$('pairRows').children.length>0");
   await Check("$('pairNumbers').children.length===4&&$('pairGrid').querySelectorAll('button').length>=3&&$('toolBreakdown').children.length===4");
   await core.ExecuteScriptAsync("$('pairLead').value=1;$('pairBlend').value=20;$('pairBlend').dispatchEvent(new Event('input'))");
   await WaitFor("$('pairSummary').textContent.includes('of ')");
   await Snap("pairs");
   await core.ExecuteScriptAsync("$('chuteOpen').click();$('chuteMass').value=7.6;$('chuteBase').value=1;$('chuteMass').oninput()");
   await Check("$('chuteBox').open&&$('chuteEstimate').textContent.includes('0.1000 g')");
   await core.ExecuteScriptAsync("$('chuteRecord').click();$('chuteUse').click()");
   await Check("$('chuteAverage').textContent.includes('0.1000')&&$('chuteNote').textContent.includes('0.10000')");
   await Snap("chute");
   await core.ExecuteScriptAsync("$('chuteUnit').value='1';$('chuteUnit').onchange()");
   await Check("$('chuteUse').disabled&&$('chuteRecords').children.length===0");
   await core.ExecuteScriptAsync("$('chuteUnit').value='0';$('chuteUnit').onchange();$('chuteRecords').querySelector('button').click();$('chuteUndo').click()");
   await Check("$('chuteRecords').children.length===1");
   await core.ExecuteScriptAsync("$('chuteRecords').querySelector('button').click();localStorage.removeItem('profiles4.extraIFS');$('chuteClose').click();$('openPairs').click()");
   await WaitFor("$('pairBoard').open&&$('pairRows').children.length>0");


   Paths.TestTiming(plates.Last());
   await core.ExecuteScriptAsync("$('timingOpen').click();$('timingExample').click()");
   await Check("$('timingBox').open&&$('timingRows').children.length===7&&$('timingInfo').textContent.includes('Illustrative')");
   await core.ExecuteScriptAsync("$('timingLead').value='0.5';$('timingBlend').value='0.2';$('timingPad').value='0.02';$('timingBlend').dispatchEvent(new Event('input'))");
   await WaitFor("!$('timingInfo').textContent.includes('Illustrative')");
   await core.ExecuteScriptAsync("$('timingFilter').value='fit';$('timingFilter').onchange()");
   await WaitFor("!!$('timingPoints').querySelector('button:not(:disabled)')",25);
   await Check("$('timingPoints').children.length===3&&$('timingPoints').textContent.includes('Line')&&$('timingDecision').textContent.includes('Cut ')");
   await core.ExecuteScriptAsync("$('timingRoom').open=true");
   await Check("$('roomChart').children.length===8&&$('roomHeadline').textContent.includes('switches')&&!$('roomTooSmall').hidden");
   await Snap("infillRoom");
   await core.ExecuteScriptAsync("window.roomBefore=$('roomHeadline').textContent;if(!$('internalOpt').hidden)$('timingInternal').click()");
   await Check("$('internalOpt').hidden||$('roomHeadline').textContent.includes('selected')");
   await core.ExecuteScriptAsync("if($('timingInternal').checked)$('timingInternal').click()");
   await Check("$('roomHeadline').textContent===window.roomBefore");
   await core.ExecuteScriptAsync("$('roomTooSmall').click()");
   await Check("$('timingFilter').value==='void'&&$('timingHead').textContent.startsWith('0 mm')&&$('timingTail').textContent.startsWith('0 mm')");
   await core.ExecuteScriptAsync("$('timingFilter').value='fit';$('timingFilter').onchange()");
   await WaitFor("!!$('timingPoints').querySelector('button:not(:disabled)')");
   await Snap("timing");
   await core.ExecuteScriptAsync("$('timingPoints').firstElementChild.click()");
   await WaitFor("!$('timingBox').open&&!$('traceBar').hidden&&$('moveStats').textContent.startsWith('Line '+$('traceLabel').textContent.split('line ')[1]+' ')");
   await core.ExecuteScriptAsync("$('traceLinks').lastElementChild.click()");
   await WaitFor("$('traceLabel').textContent.includes('Clean')&&$('moveStats').textContent.startsWith('Line '+$('traceLabel').textContent.split('line ')[1]+' ')");
   await core.ExecuteScriptAsync("$('traceZoom').click()");
   await Snap("trace");
   await core.ExecuteScriptAsync("$('traceReturn').click()");
   await WaitFor("$('timingBox').open&&$('timingFilter').value==='fit'&&$('timingLead').value==='0.5'&&$('timingPoints').children.length===3");


   await core.ExecuteScriptAsync("$('timingPairs').click()");
   await WaitFor("$('pairBoard').open&&$('pairRows').children.length>0");
   await core.ExecuteScriptAsync("$('pairLead').value=1;$('pairBlend').value=20;$('pairBlend').dispatchEvent(new Event('input'))");


   await core.ExecuteScriptAsync("window.chosenSwap=+$('pairRows').firstElementChild.children[0].textContent;$('pairRows').querySelector('button').click()");
   await WaitFor("!$('pairBoard').open&&+$('swapN').value===window.chosenSwap&&!!$('swapStats').textContent&&+$('leadMM').value===1");
   await WaitFor("!$('showLead').hidden");
   await core.ExecuteScriptAsync("$('showTravel').checked=$('showRetract').checked=$('showSeams').checked=true;$('showLead').click()");
   await WaitFor("$('moveStats').textContent.includes('Line ')",35);
   await Check("$('moveStats').textContent.split(' ')[1]===$('swapMath').textContent.split('line ')[1].split('\\n')[0]");
   await Snap("inspector");
   await core.ExecuteScriptAsync("$('waste').open=false;$('inspection').open=false;$('allPaths').click()");
   await core.ExecuteScriptAsync("$('viewMode').value='2';$('viewMode').dispatchEvent(new Event('change'));$('flatMode').click()");
   await Snap("speedMap");
   await core.ExecuteScriptAsync("review(files.length-1)");
   await Check("document.querySelectorAll('.slotPick').length===4 && $('mode').value==='save'");
   await core.ExecuteScriptAsync("window.origSlots=statusData[0].slots;statusData[0].slots=files.at(-1).tools.map((t,i)=>({id:String(4-i),material:t.type,loaded:true,color:t.color}));map();$('matchSlots').click()");
   await Check("[...document.querySelectorAll('.slotPick')].map(e=>e.value).join('')==='4321'&&!$('checked').checked&&$('mode').value==='save'");
   await core.ExecuteScriptAsync("statusData[0].slots=window.origSlots");
   await core.ExecuteScriptAsync("$('modal').close()");

   var multi=plates.Last();
   int beforeStop=plates.Count;
   await core.ExecuteScriptAsync("""
   switchTo('library');window.cancelSeen=false;
   window.testCancel=e=>{if(e.data.type==='sliceStage'&&e.data.step===2){chrome.webview.removeEventListener('message',window.testCancel);$('cancelLocal').click();window.cancelSeen=true}};
   chrome.webview.addEventListener('message',window.testCancel);$('compareTower').click()
   """);
   await WaitFor("window.cancelSeen&&$('localJob').hidden&&!$('runProfile').disabled");
   Expect(beforeStop==plates.Count&&!slicing,"Partial comparison leaked to the queue");
   await Check("!$('comparison').open");
   await core.ExecuteScriptAsync("switchTo('library');$('compareTower').click()");
   await WaitFor("!$('localJob').hidden||$('comparison').open");
   await Snap("job");
   await WaitFor("$('comparison').open");
   await Check("document.querySelectorAll('#towerRows small').length===3&&$('towerRows').textContent.includes('infill first')");
   await core.ExecuteScriptAsync("$('extraWaste').value='0.1';$('extraWaste').dispatchEvent(new Event('input'))");
   await Check("$('realTotals').textContent.includes('Including measured')");
   await core.ExecuteScriptAsync("$('extraWaste').value='';$('extraWaste').dispatchEvent(new Event('input'))");
   await Check("!document.querySelectorAll('#towerRows small')[2].textContent.includes('· 0 start')");
   await core.ExecuteScriptAsync("$('tryLead').value=1;$('tryMix').value=20;$('tryMix').dispatchEvent(new Event('input'))");
   await WaitFor("$('leadInputs').textContent.startsWith('Test values')&&$('leadTable').children.length===4&&!$('leadTable').textContent.includes('—')");
   await Check("Array.from($('leadTable').children).slice(1).every(r=>r.children[1].textContent.split(' / ').every(n=>+n>0))");
   await Check("$('leadScore').textContent.includes('fallback')&&$('leadTable').firstElementChild.children.length===6&&!$('leadTable').textContent.includes('N/A')");
   await Snap("comparison");
   Expect(plates.Last().warnings.Any(w=>w.StartsWith("No prime tower")),"Missing no tower warning");
   using(var z=System.IO.Compression.ZipFile.OpenRead(plates.Last().path)){
    using var reader=new StreamReader(z.GetEntry("Metadata/plate_1.gcode")!.Open());var g=reader.ReadToEnd();
    Expect(!g.Contains(";TYPE:Prime tower"),"Unexpected tower");
    for(int i=0;i<4;i++)Expect(g.Contains("\nT"+i+"\n"),"missing towerless tool "+i);
   }
   await core.ExecuteScriptAsync("$('closeComparison').click()");
   await core.ExecuteScriptAsync("$('compareFaces').click()");
   await WaitFor("$('faces').open");
   await Check("document.querySelectorAll('#faceRows button').length===6&&$('faceSummary').textContent.includes('Original ranks first')");
   await Snap("paintedFaces");
   await core.ExecuteScriptAsync("$('closeFaces').click();$('openMod').click()");
   await Check("$('modBox').open&&$('modUnits').children.length===2&&!$('modPrepare').hidden&&$('modStop').hidden");
   await Snap("modPrep");
   await core.ExecuteScriptAsync("$('modClose').click()");
   await core.ExecuteScriptAsync("$('closeFaces').click();switchTo('design');for(let i=0;i<5;i++)$('undoD').click()");
   await Check("studioTest.snapshot().items.every(p=>!p.paint?.length)");
   await core.ExecuteScriptAsync("switchTo('library');$('compareFaces').click()");
   await WaitFor("$('faces').open");
   await Check("document.querySelectorAll('#faceRows button').length===6&&$('facesTitle').textContent.includes('3 switches')&&$('faceSummary').textContent.includes('fewer')");
   await Check("document.querySelector('#faceRows [data-face=\"2\"]').textContent.includes('72 mm²')&&document.querySelector('#faceRows [data-face=\"0\"]').textContent.includes('864 mm²')");
   await Snap("faces");
   await core.ExecuteScriptAsync("$('faceWaste').value='.1';$('faceWaste').dispatchEvent(new Event('input'));$('faceOrder').value='grams';$('faceOrder').dispatchEvent(new Event('change'))");
   await Check("$('faceRows').textContent.includes('Est. total')&&$('faceNote').textContent.includes('chute waste')");
   await core.ExecuteScriptAsync("$('faceWaste').value='';$('faceWaste').dispatchEvent(new Event('input'));$('closeFaces').click();$('lastFaces').click()");
   await Check("$('faces').open&&studioTest.snapshot().items.length===4");
   await core.ExecuteScriptAsync("$('closeFaces').click();$('shareCopies').click();$('tryGrid').click()");
   await WaitFor("$('shareBox').open&&!$('shareOutput').hidden");
   await Check("$('shareResult').textContent.includes('fewer')&&$('shareCards').children.length===2&&$('shareMode').textContent.includes('4 copies')");
   await Snap("grid");
   await core.ExecuteScriptAsync("$('shareClose').click();$('lastFaces').click();$('faceOrder').value='changes';$('faceOrder').onchange();$('faceBatch').click()");
   await Check("$('shareBox').open&&['2','3'].includes($('shareFace').value)");
   await core.ExecuteScriptAsync("$('tryGrid').click()");
   await WaitFor("$('shareBox').open&&!$('shareOutput').hidden");
   await Check("$('shareCards').lastElementChild.querySelector('strong').textContent==='3 switches'&&$('shareNotes').textContent.includes('Tall')");
   await Snap("gridRotated");
   var invalidGrid=new CopyGrid(16,40,true);
   bool oversized=false;
   try{invalidGrid.Plan(File.ReadAllBytes(Path.Combine(Path.GetDirectoryName(plates.Last().path)!,"model.stl")));}catch(Exception e){oversized=e.Message.Contains("fit together");}
   Expect(oversized,"An oversized layout was accepted");
   await core.ExecuteScriptAsync("$('shareClose').click();$('separateColors').click()");


   await Check("$('soloBox').open&&!$('soloApply').disabled&&$('soloList').children.length===4&&$('soloList').textContent.includes('Straight extrusion')");
   await core.ExecuteScriptAsync("$('soloFit').value='0.15';$('soloFit').onchange()");
   await Check("!$('soloApply').disabled&&$('soloList').textContent.includes('Inset')");
   await Snap("solo");
   await core.ExecuteScriptAsync("$('soloApply').click()");
   await Check("$('plateBook').open&&document.querySelectorAll('#bookList .bookMark:checked').length===4&&!$('bookPicked').hidden&&studioTest.snapshot().items.length===4");
   await Check("Math.abs(studioTest.project().book.others.at(-1).items[0].w-11.7)<.0001&&studioTest.project().book.others.at(-1).items[0].z===0");
   await Snap("soloReady");
   await core.ExecuteScriptAsync("$('bookPicked').click()");
   await WaitFor("!$('bookSlice').hidden");
   await Check("$('bookMessage').textContent.includes('4 plates sliced')&&document.querySelectorAll('#bookList .bookState').length>=5&&[...document.querySelectorAll('#bookList .bookState')].filter(t=>t.textContent.includes('0 switches')).length===4");
   var splitPlates=plates.TakeLast(4).ToList();
   Expect(splitPlates.All(p=>p.tools.Length==1)&&splitPlates.Select(p=>p.tools[0].color).Distinct().Count()==4,"Solo colors");
   await Snap("soloDone");
   await core.ExecuteScriptAsync("(()=>{const ask=window.confirm;window.confirm=()=>true;try{for(let i=0;i<4;i++)document.querySelector('#bookList .bookRow:last-child [data-deck=delete]').click()}finally{window.confirm=ask}})();$('bookDone').click();switchTo('design');for(let i=0;i<5;i++)$('redoD').click()");


   await Check("studioTest.snapshot().items[2].paint.length===1");


   await core.ExecuteScriptAsync("$('openPalette').click();$('remapTools').open=true;window.colorShades=Array.from(document.querySelectorAll('#channels input'),e=>e.value);window.testShade=(i,v)=>{const e=document.querySelectorAll('#channels input')[i];e.value=v;e.dispatchEvent(new Event('change'))};testShade(1,colorShades[0])");
   await Check("$('remapExact').hidden");
   await core.ExecuteScriptAsync("testShade(2,colorShades[0])");
   await Check("!$('remapExact').hidden&&$('remapExact').textContent.includes('3 → 1')&&!$('remapExact').textContent.includes('2 → 1')");
   await Snap("remap");
   await core.ExecuteScriptAsync("$('remapExact').click()");
   await Check("designBridge.data().bodies.length===3&&studioTest.snapshot().items[0].paint[0].channel===0");
   await core.ExecuteScriptAsync("$('closePalette').click();$('undoD').click();$('openPalette').click();testShade(1,colorShades[1]);testShade(2,colorShades[2]);$('remapFrom').value='3';$('remapFrom').onchange();$('remapTo').value='2';$('remapApply').click()");
   await Check("designBridge.data().bodies.length===3&&studioTest.snapshot().items[1].paint[0].channel===2");
   await core.ExecuteScriptAsync("$('closePalette').click();$('undoD').click()");
   await Check("designBridge.data().bodies.length===4&&studioTest.snapshot().items[0].paint[0].channel===2");


   using(var z=System.IO.Compression.ZipFile.OpenRead(multi.path)){
    using var configStream=z.GetEntry("Metadata/project_settings.config")!.Open();var values=JsonNode.Parse(configStream)!;
    Expect(values["filament_settings_id"]![1]!.ToString().Contains("PLA Matte")&&values["nozzle_temperature"]![1]!.ToString()=="215"&&values["filament_flow_ratio"]![1]!.ToString()=="0.97"&&values["filament_max_volumetric_speed"]![1]!.ToString()=="11.5","Per-channel settings were lost");
    foreach(var kv in new[]{("outer_wall_speed","71"),("layer_height","0.16"),("retraction_speed","31"),("filament_max_volumetric_speed","12"),("outer_wall_acceleration","2550")})
     Expect(First(values[kv.Item1])==kv.Item2,kv.Item1+" was "+First(values[kv.Item1]));
    using var reader=new StreamReader(z.GetEntry("Metadata/plate_1.gcode")!.Open());var g=reader.ReadToEnd();
    for(int i=0;i<4;i++)Expect(g.Contains("\nT"+i+"\n"),"missing tool "+i);
   }
   await core.ExecuteScriptAsync("""
   switchTo('library');$('modelSearch').value='Bambu Lab A1 mini';$('modelSearch').dispatchEvent(new Event('input'));document.querySelector('.pRow').click()
   """);
   await WaitFor("!$('runProfile').disabled&&$('printerName').textContent==='Bambu Lab A1 mini'");
   await core.ExecuteScriptAsync("switchTo('design');for(let i=0;i<5;i++)$('undoD').click();document.querySelector('#parts button').click();for(const b of [...document.querySelectorAll('#parts button')].slice(1))b.dispatchEvent(new MouseEvent('click',{ctrlKey:true,bubbles:true}));designBridge.assign(0);switchTo('library');$('runProfile').click()");
   await WaitFor("!!studioTest.ready3&&!$('preview').hidden&&files.at(-1)?.machine==='Bambu Lab A1 mini'");
   await Check("$('toPrinter').hidden && studioTest.layer>0");
   await Snap("bambu");
   await core.ExecuteScriptAsync("""
    switchTo('design');
    (()=>{const d=studioTest.snapshot();d.name="Seven colors";
    d.items=Array.from({length:7},(_,i)=>({...d.items[0],name:'Bar '+i,channel:i,x:(i-3)*12}));
    d.settings.palette={mode:'H2C',colors:['#e98745','#4dbdc6','#fff1cd','#955ce4','#CCCCCC','#ff6699','#00FF99'].map((color,i)=>({color,head:i+1,nozzle:'0.4'}))};
    const f=new File([JSON.stringify(d)],'seven.brutal');const ask=window.confirm;window.confirm=()=>true;studioTest.importFile(f).catch(e=>window.printTestError=e.message).finally(()=>window.confirm=ask)})()
    """);
   await WaitFor("studioTest.snapshot().items.length===7&&studioTest.solid");
   await core.ExecuteScriptAsync("switchTo('library');$('modelSearch').value='Bambu Lab H2C';$('modelSearch').dispatchEvent(new Event('input'));document.querySelector('.pRow').click()");
   await WaitFor("!$('runProfile').disabled&&$('printerName').textContent==='Bambu Lab H2C'");
   await core.ExecuteScriptAsync("$('runProfile').click()");
   await WaitFor("!!studioTest.ready3&&!$('preview').hidden&&files.at(-1)?.machine==='Bambu Lab H2C'");
   await Check("$('toPrinter').hidden&&$('colorKey').children.length===7");
   await Snap("vortek");
   await core.ExecuteScriptAsync("switchTo('library');$('manualTools').checked=true;$('runProfile').click()");
   await WaitFor("!!studioTest.ready3&&!$('preview').hidden&&files.at(-1)?.tools[0].extruder===1&&files.at(-1)?.tools[6]?.extruder===2");
   Expect(plates.Last().tools.Select(t=>t.group).Distinct().Count()==7,"Seven nozzle groups");
   await Snap("manualH2C");
   await core.ExecuteScriptAsync("switchTo('library');$('applyProfile').click()");
   await Check("$('plateLabel').textContent.includes('H2C') && !$('design').hidden");
   var payload=JsonNode.Parse(await core.ExecuteScriptAsync("designBridge.data()"))!;
   ModelPackage(Path.Combine(root,"seven.3mf"),payload["bodies"]!.AsArray());
   async Task OpenModel(byte[] bytes){
    await core.ExecuteScriptAsync("studioTest.importFile(new File([Uint8Array.from(atob('"+Convert.ToBase64String(bytes)+"'),c=>c.charCodeAt(0))],'assembly.3mf')).catch(e=>window.test3DError=e.message)");
    await WaitFor("$('modelPick').open&&!$('modelApply').disabled",40);
   }
   var originalVolume=await core.ExecuteScriptAsync("studioTest.volume");
   await OpenModel(File.ReadAllBytes(Path.Combine(root,"seven.3mf")));
   await Check("$('incomingList').children.length===7&&$('modelReport').textContent.includes('7 colors')");
   await Snap("modelImport");await core.ExecuteScriptAsync("$('modelApply').click()");
   await Check("!$('modelPick').open&&studioTest.solid&&designBridge.data().bodies.length===7&&Math.abs(studioTest.volume-"+originalVolume+")<0.001&&materialPlan.get().colors[6].head===7");
   await core.ExecuteScriptAsync("$('undoD').click()");
   await Check("studioTest.snapshot().items[0].type==='Box'&&materialPlan.get().mode==='H2C'");
   await OpenModel(File.ReadAllBytes(multi.path));
   await Check("$('incomingList').children.length===4&&$('modelReport').textContent.includes('4 colors')&&$('modelWarnings').textContent.includes('toolpaths')");
   await core.ExecuteScriptAsync("$('modelApply').click()");
   await Check("!$('modelPick').open&&studioTest.solid&&designBridge.data().bodies.length===4");
   await Snap("reimport");await core.ExecuteScriptAsync("$('undoD').click()");
   if(Environment.GetEnvironmentVariable("BRUTAL_RECOVERY_MODEL") is string fixture){
    using var input=File.OpenRead(fixture);var recovery=new ModelReader().Read(input);
    Expect(recovery.parts.Count==1&&recovery.warnings.Any(t=>t.Contains("blockers")),"Support blocker was treated as a solid");
   }
   await core.ExecuteScriptAsync("$('basicAD').click()");
   await Check("$('plateLabel').textContent.includes('AD5X')");

   foreach(var (machineName,plan) in new[]{("Bambu Lab A1 mini","AMS"),("Bambu Lab H2D","Dual"),("Flashforge Creator 5","Creator"),("Flashforge Creator 5 Pro","Creator")}){
    await core.ExecuteScriptAsync("""
    switchTo('design');(()=>{const d=studioTest.snapshot();d.items=d.items.slice(0,4);d.settings.palette.colors=d.settings.palette.colors.slice(0,4);
    d.settings.palette.mode='PLAN';d.settings.palette.colors.forEach((c,i)=>{c.nozzle='0.4';c.head='PLAN'==='Dual'?2-i%2:1});
    const f=new File([JSON.stringify(d)],'more.brutal');const ask=window.confirm;window.confirm=()=>true;window.imported=false;
    studioTest.importFile(f).finally(()=>{window.confirm=ask;window.imported=true})})()
    """.Replace("PLAN",plan));
    await WaitFor("window.imported&&studioTest.snapshot().items.length===4&&studioTest.solid");
    await core.ExecuteScriptAsync("switchTo('library');$('modelSearch').value='"+machineName+"';$('modelSearch').dispatchEvent(new Event('input'));document.querySelector('.pRow').click()");
    await WaitFor("!$('runProfile').disabled&&$('printerName').textContent==='"+machineName+"'");
    await core.ExecuteScriptAsync("if(!$('routeBox').hidden)$('manualTools').checked=true;$('runProfile').click()");
    await WaitFor("!!studioTest.ready3&&!$('preview').hidden&&files.at(-1)?.machine==='"+machineName+"'&&files.at(-1)?.tools.length===4");
    if(plan=="Creator"&&Environment.GetEnvironmentVariable("BRUTAL_LOCAL_FF")=="1"){
     await core.ExecuteScriptAsync("switchTo('design');$('openPalette').click();for(let v of Array.from({length:4},(_,i)=>i)){let n=document.querySelectorAll('#channels .colorRow select[aria-label=Nozzle]')[v];n.value='0.25';n.dispatchEvent(new Event('change'))}$('closePalette').click();switchTo('library');$('variant').selectedIndex=1;$('variant').dispatchEvent(new Event('change'))");
     await WaitFor("!$('runProfile').disabled&&$('connection').textContent.includes('installed Flash Studio')");
     await core.ExecuteScriptAsync("$('runProfile').click()");
     await WaitFor("!!studioTest.ready3&&!$('preview').hidden&&files.at(-1).tools[0].diameter===0.25");
    }
    if(plan=="Dual")await Check("files.at(-1).tools.map(t=>t.extruder).join(',')==='2,1,2,1'");
   }
   bool rejected=false;try{await plates.Last().Upload(p,d,JsonNode.Parse("{}")!);}catch(Exception e){rejected=e.Message.Contains("transfer workflow");}
   Expect(rejected,"Non-AD5X upload interlock");
   await core.ExecuteScriptAsync("""
    switchTo('design');$('basicAD').click();
    (()=>{const d=studioTest.snapshot();d.items=[{...d.items[0],type:'Box',x:0,y:0,z:0,rx:0,ry:0,rz:0,channel:0,w:18,d:12,h:4,r:0,paint:[],cut:false}];d.name='Base';
     d.settings.palette={mode:'AD5X',colors:[]};
     const ask=window.confirm;window.confirm=()=>true;
     studioTest.importFile(new File([JSON.stringify(d)],'base.brutal')).finally(()=>window.confirm=ask)
    })()
    """);
   await WaitFor("studioTest.snapshot().name==='Base'&&studioTest.solid");
   await core.ExecuteScriptAsync("""
    $('bookOpen').click();$('bookClone').click();$('bookDone').click();
    $('partName').value='Cap';switchTo('library');$('modelSearch').value='AD5X';$('modelSearch').dispatchEvent(new Event('input'));document.querySelector('.pRow').click()
    """);
   await WaitFor("!$('runProfile').disabled");
   await core.ExecuteScriptAsync("$('applyProfile').click();$('bookOpen').click()");
   await Check("studioTest.project().book.others[0].name==='Base'&&studioTest.project().recipe.label.includes('AD5X')");
   await Snap("plates");
   await core.ExecuteScriptAsync("studioTest.checkBeds().then(r=>window.checkedBeds=r)");
   await WaitFor("!!window.checkedBeds");
   await Check("checkedBeds[0]===180&&checkedBeds[1].length===0");
   await core.ExecuteScriptAsync("""
    $('bookDone').click();const askBook=window.confirm;window.confirm=()=>true;
    studioTest.importFile(new File([JSON.stringify(studioTest.project())],'both.brutal')).then(()=>window.loadedBook=true).catch(e=>window.badBook=e.message).finally(()=>window.confirm=askBook)
    """);
   await WaitFor("window.loadedBook||window.badBook");
   await Check("!window.badBook&&studioTest.project().book.index===1&&studioTest.project().book.others.length===1&&studioTest.snapshot().name==='Cap'");
   await core.ExecuteScriptAsync("$('bookOpen').click();$('bookSlice').click()");
   await WaitFor("!$('bookSlice').hidden&&$('bookMessage').textContent.includes('2 plates sliced')");
   await Check("studioTest.project().book.index===1&&studioTest.snapshot().name==='Cap'&&window.boundPrinter.model==='Flashforge AD5X'");
   await core.ExecuteScriptAsync("$('bookSlice').click();$('bookStop').click()");
   await WaitFor("!$('bookSlice').hidden&&$('bookMessage').textContent.includes('Stopped')");
   await core.ExecuteScriptAsync("document.querySelector('#bookList [data-deck=select]').click()");
   await Check("studioTest.snapshot().name==='Base'&&!window.boundPrinter&&!$('plateBook').open");
   await core.ExecuteScriptAsync("$('layoutOpen').click();$('copiesMake').click()");
   await Check("studioTest.solid&&studioTest.snapshot().items.length===6&&Math.abs(studioTest.volume-18*12*4*6)<.01");
   await core.ExecuteScriptAsync("""
    $('undoD').click();$('layoutOpen').click();
    window.copyShape=v=>{$('copiesStyle').value=v;$('copiesStyle').dispatchEvent(new Event('input',{bubbles:true}))};
    copyShape('ring');$('copiesRadius').value=60;$('copiesRadius').dispatchEvent(new Event('input',{bubbles:true}))
    """);
   await Snap("circle");
   await core.ExecuteScriptAsync("$('copiesMake').click()");
   await Check("studioTest.solid&&studioTest.snapshot().items.every(p=>Math.abs(Math.hypot(p.x,p.y)-60)<.001)&&Math.abs(studioTest.volume-18*12*4*6)<.1");
   await core.ExecuteScriptAsync("$('layoutOpen').click();copyShape('pack');$('copiesMake').click()");
   await Check("!$('copiesBox').open&&studioTest.solid&&Math.abs(studioTest.volume-18*12*4*6)<.1");
   await core.ExecuteScriptAsync("$('undoD').click();$('undoD').click();$('layoutOpen').click();copyShape('line');$('copiesZ').value=2;$('copiesZ').dispatchEvent(new Event('input',{bubbles:true}));$('copiesMake').click()");
   await Check("studioTest.snapshot().items.length===3&&studioTest.snapshot().items.at(-1).z===4");
   await core.ExecuteScriptAsync("$('undoD').click()");
   await Check("studioTest.snapshot().items.length===1");
   foreach(var sample in new[]{"fit","thread","size","bridge","patch","switch"}){
    await core.ExecuteScriptAsync("$('testOpen').click();document.querySelector('[data-sample="+sample+"]').click()");
    await Check("$('testBox').open&&!$('testApply').disabled");
    if(sample=="thread")await Snap("testPlate");
    await core.ExecuteScriptAsync("$('testApply').click()");
    await Check("!$('testBox').open&&studioTest.solid");
    if(sample=="thread")await Check("studioTest.snapshot().items.filter(p=>p.hexNut).length===3&&studioTest.snapshot().items.every(p=>!p.thread||p.thread.pitch===2)");
    if(sample=="switch")await Check("designBridge.data().bodies.length===4");
    await core.ExecuteScriptAsync("$('bookOpen').click();document.querySelector('#bookList [data-deck=select]').click()");
    await Check("studioTest.snapshot().name==='Base'&&!window.boundPrinter&&!$('plateBook').open");
   }
   if(Environment.GetEnvironmentVariable("BRUTAL_ALL_SAMPLES")=="1"){
    await core.ExecuteScriptAsync("$('bookOpen').click();$('bookSlice').click()");
    await WaitFor("!$('bookSlice').hidden",1000);
    await Check("$('bookMessage').textContent.includes('8 plates sliced')");
    await Snap("samples");
    await core.ExecuteScriptAsync("$('bookDone').click()");
    var oldClient=ClientSize;ClientSize=new Size(956,656);await Task.Delay(300);
    await Snap("compactDesign");
    await core.ExecuteScriptAsync("$('testOpen').click();document.querySelector('[data-sample=thread]').click()");
    await Snap("compactTest");
    await core.ExecuteScriptAsync("$('testClose').click();switchTo('library');$('compareRecipes').click()");
    await Task.Delay(300);await Snap("compactCompare");
    await core.ExecuteScriptAsync("$('diffClose').click();switchTo('design')");ClientSize=oldClient;await Task.Delay(300);
   }
   if(Environment.GetEnvironmentVariable("BRUTAL_FULL_MODEL") is string whole&&Environment.GetEnvironmentVariable("BRUTAL_RECOVERY_MODEL") is string top){
    await OpenModel(File.ReadAllBytes(whole));
    await core.ExecuteScriptAsync("$('modelApply').click()");
    await Check("!$('modelPick').open&&studioTest.solid");
    await core.ExecuteScriptAsync("$('cutOpen').click();$('cutRecovery').click();$('cutPos').value=50;$('cutPos').oninput()");
    await Snap("fifty");
    await core.ExecuteScriptAsync("$('cutApply').click()");
    await Check("!$('cutBox').open&&studioTest.solid");
    var actual=await core.ExecuteScriptAsync("[studioTest.volume,$('measure').textContent]");
    await OpenModel(File.ReadAllBytes(top));
    await core.ExecuteScriptAsync("$('modelApply').click()");
    await Check("!$('modelPick').open&&studioTest.solid");
    var expected=await core.ExecuteScriptAsync("[studioTest.volume,$('measure').textContent]");
    File.WriteAllText(Path.Combine(root,"height-test.txt"),actual+Environment.NewLine+expected);
    await Check("Math.abs(studioTest.volume-"+actual+"[0])/studioTest.volume<.0001");
   }

  }

  if(Environment.GetEnvironmentVariable("BRUTAL_CHECK_DIR") is string directory){
   var failures=new List<string>();var checkedPlates=0;
   await Task.Run(()=>{
    for(int i=0;i<catalog.Value.Count;i++){
     var row=catalog.Value[i]!;if(!tested.Value.Yes(row.Str("machine")))continue;
     try{
      var plate=Plate.Load(Path.Combine(directory,i.ToString(),"check.gcode.3mf"));
      Expect(plate.machine==row.Str("model"),"model mismatch");
      using var preview=new Paths(plate,i);preview.Index(plate,CancellationToken.None,_=>{});
      checkedPlates++;
     }catch(Exception ex){failures.Add(i+" "+row.Str("name")+" "+ex.Message);}
    }
   });
   File.WriteAllLines(Path.Combine(root,"ReaderCheck.txt"),new[]{"Checked "+checkedPlates}.Concat(failures));
   Expect(failures.Count==0,"See ReaderCheck.txt");
  }
  // Optional local replay. The source folder comes from the offline verification
  // harness, never a WebView message. All generated reports stay in Verification.
  if(Environment.GetEnvironmentVariable("BRUTAL_GROUP_CASES") is string groups){
   await Task.Run(()=>{
    using var output=new StreamWriter(Path.Combine(home,"Groups.ndjson"));
    for(int k=1;k<=324;k++){
     var p=Plate.Load(Path.Combine(groups,"group-"+k+".gcode.3mf"));
     var summary=Paths.Compare(p,CancellationToken.None);
     output.WriteLine(JsonSerializer.Serialize(new{k,p.nozzle,p.weight,summary}));
    }
   });
  }

  File.WriteAllText(Path.Combine(root,"pass.txt"),"OK • "+DateTime.Now);
 }
}
