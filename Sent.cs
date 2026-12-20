using System.Text.Json.Nodes;

record SentPlate(string hash,string path,string name,string printer,string time,bool start);

partial class Studio {
 void StarPlate(string hash,bool keep){
  if(loading||!plates.Any(p=>p.hash==hash))throw new Exception("That plate isn't available. Check the queue.");
  bool changed=keep?prefs.stars.Add(hash):prefs.stars.Remove(hash);
  if(changed){
   try{Save();}catch{if(keep)prefs.stars.Remove(hash);else prefs.stars.Add(hash);throw;}
  }
  Queue();
 }
 void RememberSent(Plate plate,string printer,string time,bool start){
  prefs.sent.RemoveAll(x=>x.hash==plate.hash);
  prefs.sent.Insert(0,new(plate.hash,plate.path,plate.name,printer,time,start));
  if(prefs.sent.Count>30)prefs.sent.RemoveRange(30,prefs.sent.Count-30);
  // A replacement added while the request was in flight is a new queue entry.
  if(prefs.stars.Contains(plate.hash)||plates.RemoveAll(p=>ReferenceEquals(p,plate))==0)return;
  prefs.files.RemoveAll(f=>f==plate.path);
 }
 async Task SendPlate(Plate plate,Unit unit,JsonNode detail,JsonNode request){
  await plate.Upload(unit,detail,request);
  var start=request.Yes("start");
  RememberSent(plate,unit.name,DateTime.Now.ToString("MMM d, yyyy  h:mm tt"),start);
  Queue();
  try{
   Log(unit.name+" • "+(start?"Upload accepted with start requested":"Uploaded only")+" • "+plate.name+
       (prefs.stars.Contains(plate.hash)?" • Kept in queue":" • Saved in Sent"));
  }catch(IOException){
   Send(new{type="note",text="Printer accepted the file. Queue changes could not be saved. Check Activity before resending."});
  }catch(UnauthorizedAccessException){
   Send(new{type="note",text="Printer accepted the file. Check write permissions on the Local folder before closing."});
  }
 }
 async Task RestorePlate(string hash){
  if(loading||plates.Any(p=>p.hash==hash))return;
  var item=prefs.sent.SingleOrDefault(x=>x.hash==hash);
  if(item==null)throw new Exception("This item is no longer in Sent.");
  if(!File.Exists(item.path))throw new Exception("File missing. Use Add sliced plate to locate it.");
  var plate=await Task.Run(()=>Plate.Load(item.path));
  if(plate.hash!=hash)throw new Exception("The file has changed. Add it as a new sliced plate and review it.");
  if(plates.Any(p=>p.hash==hash||p.path==plate.path))return;
  plates.Add(plate);
  prefs.files=plates.Select(p=>p.path).ToList();
  Log("Restored "+plate.name+" to the queue. Nothing sent.");
  Queue();
 }
 // v0.7.0 left transferred jobs queued. Require both acceptance and a newer
 // printer status with the generated filename (including the hash suffix).
 void UpgradeQueue(){
  if(prefs.queueUpgraded)return;
  var confirmed=new List<(int index, Plate plate, string printer)>();
  foreach(var plate in plates){
   int accepted=prefs.events.FindIndex(e=>prefs.units.Any(u=>
    e.text==u.name+" • Upload accepted with start requested • "+plate.name));
   if(accepted<1)continue;
   var entry=prefs.events[accepted];
   var unit=prefs.units.First(u=>entry.text==u.name+" • Upload accepted with start requested • "+plate.name);
   if(prefs.events.Take(accepted).Any(e=>e.text=="Added "+plate.name+" to the local queue."))continue;
   if(!prefs.events.Take(accepted).Any(e=>e.text==unit.name+" • printing • "+plate.UploadName()))continue;
   confirmed.Add((accepted,plate,unit.name));
  }
  // Activity is newest first and RememberSent inserts at the front.
  foreach(var job in confirmed.OrderByDescending(x=>x.index))
   RememberSent(job.plate,job.printer,prefs.events[job.index].time,true);
  prefs.queueUpgraded=true;
  Save();
 }
}
