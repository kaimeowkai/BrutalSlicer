using System.IO.Compression;
using System.Text.Json.Nodes;
using System.Globalization;
using System.Xml;

partial class Studio{
 // An unsliced 3MF assembly. Nothing here authorizes tool motion or sends a job.
 static void ModelPackage(string file,JsonArray bodies){
  if(bodies.Count is <1 or >24)throw new Exception("Choose between one and 24 materials.");
  var data=bodies.Select(b=>(mesh:MeshData(b!),color:Colour(b),tool:Math.Clamp((int)Scalar(b!["head"],1),1,24),nozzle:Scalar(b["nozzle"],.4),number:Math.Clamp((int)Scalar(b["number"],1),1,24))).ToList();
  string Number(double d)=>d.ToString("0.###",CultureInfo.InvariantCulture);
  using var output=File.Create(file);using var zip=new ZipArchive(output,ZipArchiveMode.Create);
  void Text(string path,string text){using var writer=new StreamWriter(zip.CreateEntry(path).Open());writer.Write(text);}
  Text("[Content_Types].xml","""<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="csv" ContentType="text/csv"/></Types>""");
  Text("_rels/.rels","""<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>""");
  Text("Metadata/ToolPlan.csv","Component,Design channel,Color,Requested tool,Nozzle mm\n"+string.Join("\n",data.Select((x,i)=>$"{i+1},{x.number},{x.color},{x.tool},{Number(x.nozzle)}")));
  using var writer=XmlWriter.Create(zip.CreateEntry("3D/3dmodel.model").Open(),new XmlWriterSettings{CloseOutput=true,Encoding=new System.Text.UTF8Encoding(false)});
  const string ns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
  void Open(string tag)=>writer.WriteStartElement(tag,ns);
  void Attr(string k,string v)=>writer.WriteAttributeString(k,v);
  void Close()=>writer.WriteEndElement();
  Open("model");Attr("unit","millimeter");writer.WriteAttributeString("xml","lang",null,"en-US");
  Open("resources");Open("basematerials");Attr("id","1");
  foreach(var part in data){Open("base");Attr("name",$"Channel {part.number}");Attr("displaycolor",part.color);Close();}Close();
  for(int i=0;i<data.Count;i++){
   var b=data[i];var mesh=b.mesh;
   Open("object");Attr("id",(i+2).ToString());Attr("type","model");Attr("pid","1");Attr("pindex",i.ToString());Attr("name",$"Channel {b.number} {b.color} - Tool {b.tool} - {Number(b.nozzle)} mm");
   Open("mesh");Open("vertices");var ids=new Dictionary<(float,float,float),int>();
   int Vertex(int k){
    var p=(BitConverter.ToSingle(mesh,k),BitConverter.ToSingle(mesh,k+4),BitConverter.ToSingle(mesh,k+8));
    if(ids.TryGetValue(p,out int id))return id;
    ids.Add(p,ids.Count);Open("vertex");
    Attr("x",XmlConvert.ToString(p.Item1));Attr("y",XmlConvert.ToString(p.Item2));Attr("z",XmlConvert.ToString(p.Item3));Close();return ids.Count-1;
   }
   for(int k=96;k<mesh.Length;k+=50){Vertex(k);Vertex(k+12);Vertex(k+24);}Close();Open("triangles");
   for(int k=96;k<mesh.Length;k+=50){
    Open("triangle");Attr("v1",Vertex(k).ToString());Attr("v2",Vertex(k+12).ToString());Attr("v3",Vertex(k+24).ToString());Close();
   }
   Close();Close();Close();
  }
  Open("object");Attr("id",(data.Count+2).ToString());Attr("type","model");Attr("name","Brutal Slicer assembly");Open("components");
  for(int i=0;i<data.Count;i++){Open("component");Attr("objectid",(i+2).ToString());Close();}
  Close();Close();Close();Open("build");Open("item");Attr("objectid",(data.Count+2).ToString());Close();Close();Close();
 }
 void SaveAssembly(JsonNode r){
  using var dlg=new SaveFileDialog{FileName=ModelName(r.Str("name"))+" - assembly.3mf",Filter="Multipart model|*.3mf",RestoreDirectory=true};
  if(dlg.ShowDialog(this)!=DialogResult.OK)return;
  if(!dlg.FileName.EndsWith(".3mf",StringComparison.OrdinalIgnoreCase))throw new Exception("Use the .3mf extension.");
  ModelPackage(dlg.FileName,r["bodies"]!.AsArray());Log("Saved editable assembly. Check material colors and tool mapping in the destination slicer.");
 }
}
