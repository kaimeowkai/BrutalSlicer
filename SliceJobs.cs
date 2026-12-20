using System.Diagnostics;
using System.Text.Json.Nodes;

partial class Studio {
 CancellationTokenSource? sliceStop;
 string sliceId="";
 void BeginSlice(){
  if(slicing)throw new Exception("A local slice is already running.");
  slicing=true;sliceStop=new CancellationTokenSource();
  sliceId=Guid.NewGuid().ToString("N");
  Send(new{type="slicing",active=true,id=sliceId});
 }
 void Stage(string text,int step=1,int count=1){
  sliceStop!.Token.ThrowIfCancellationRequested();
  Send(new{type="sliceStage",id=sliceId,text,step,count});
 }
 void EndSlice(){
  bool stopped=sliceStop?.IsCancellationRequested==true;
  slicing=false;sliceStop?.Dispose();sliceStop=null;
  Send(new{type="slicing",active=false,stopped,id=sliceId});sliceId="";
 }
 void CancelLocal(JsonNode r){
  if(slicing&&r.Str("id")==sliceId)sliceStop?.Cancel();
 }
 async Task<(int exit,string report)> EngineTask(ProcessStartInfo a){
  var token=sliceStop!.Token;
  token.ThrowIfCancellationRequested();
  using var proc=Process.Start(a)??throw new Exception("Could not launch the local slicer.");
  // The handle belongs only to this job. Never cancel a user-opened editor,
  // network transfer or printer operation.
  using var cancel=token.Register(()=>{
   try{if(!proc.HasExited)proc.Kill();}catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
  });
  var stdout=proc.StandardOutput.ReadToEndAsync();var stderr=proc.StandardError.ReadToEndAsync();
  await proc.WaitForExitAsync();var text=(await stdout)+"\n"+(await stderr);
  token.ThrowIfCancellationRequested();
  return (proc.ExitCode,text);
 }
 void QueueResults(params Plate[] jobs){
  sliceStop!.Token.ThrowIfCancellationRequested();
  foreach(var p in jobs){
   plates.RemoveAll(old=>old.hash==p.hash||old.path==p.path);
   plates.Add(p);
  }
  prefs.files=plates.Select(p=>p.path).ToList();
  Log(jobs.Length==1?"Added "+jobs[0].name+" to the local queue.":"Added "+jobs.Length+" alternatives for comparison.");
  Queue();
 }
}
