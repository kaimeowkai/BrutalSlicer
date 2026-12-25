using System.Diagnostics;
using System.IO.Compression;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

partial class Studio {
 // Match only the AD5X two-pass prime line. Preserve each nozzle's extrusion,
 // feed rates, tool selection, heating sequence and unrelated custom moves.
 static readonly Regex PrimePair = new(
  @"(?m)^(G1 X50 Y)(?:220(?:\.0+)?|-1(?:\.0+)?)( Z0\.25 F\d+[^\r\n]*\r?\nG1 X70 E[^\r\n]*\r?\nG1 X200 E[^\r\n]*\r?\nG0 Y)(?:219\.60*|-1\.40*)(?=\r?\nG1 X130 E)",
  RegexOptions.CultureInvariant,TimeSpan.FromSeconds(1));
 internal static string FrontStart(string start)=>
  PrimePair.Replace(start,"${1}1.5${2}1.1",1);
 static void UseFrontPurge(ProcessStartInfo engine,JsonNode? machine){
  if(!Plate.IsAD5X(machine.Str("printer_model")))return;
  var start=machine.Str("machine_start_gcode");
  var front=FrontStart(start);
  if(start!=front)engine.ArgumentList.Add("--machine-start-gcode="+front);
 }

 // Use the same line/arc parser as preview, including brim and support moves.
 // Check the actual first layer before transmitting. Never edit a signed slice.
 internal static void CheckFrontPath(Plate plate,Stream stream){
  using var zip=new ZipArchive(stream,ZipArchiveMode.Read,true);
  var src=zip.Entries.Single(e=>e.Name.EndsWith(".gcode",StringComparison.OrdinalIgnoreCase));
  using var reader=new StreamReader(src.Open());
  using var scan=new Paths(plate,0);
  scan.ScanFront(reader);
 }
 sealed partial class Paths {
  bool checkingFront;
  public void ScanFront(StreamReader reader){
   summaryOnly=true;
   while(reader.ReadLine() is string line){
    if(steps==0 && line.StartsWith("G1 X50 Y1.5 Z0.25 ",StringComparison.Ordinal))
     checkingFront=true;
    Parse(line);
    if(steps>1||steps==1&&!checkingFront)break;
   }
  }
  void CheckFrontStroke(double a,double b,double c,double d){
   if(!checkingFront||steps!=1)return;
   var margin=Math.Max(.5,w)*.5+.6;
   if(Math.Min(b,d)>1.5+margin || Math.Max(a,c)<50-margin || Math.Min(a,c)>200+margin)return;
   var stroke=new Footprint.Stroke(new(a,b),new(c,d),margin,Footprint.Kind.Part);
   if(stroke.Gap(new(new(50,1.5),new(200,1.5),0,Footprint.Kind.Other),out _)<=0 ||
      stroke.Gap(new(new(130,1.1),new(200,1.1),0,Footprint.Kind.Other),out _)<=0)
    throw new InvalidDataException("The first layer overlaps the front purge line. Leave 3 mm clear along the front edge and slice again.");
  }
 }
}
