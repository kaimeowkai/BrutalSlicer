using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Text.Json.Nodes;

partial class Studio{
 static readonly string[] builtIn=["Segoe UI","Arial","Arial Black","Bahnschrift","Consolas","Georgia","Impact","Times New Roman","Verdana"];
 static string[] LetterFaces()=>builtIn.Concat(Directory.GetFiles(Path.Combine(root,"ui","fonts"),"remote_*.ttf").Select(f=>Path.GetFileNameWithoutExtension(f)[7..]).Order()).ToArray();
 // Resolve curated font names only. No arbitrary files or external fonts from imported projects.
 static object LetterPaths(JsonNode r){
  var content=r.Str("content").Trim().Replace("\r","");
  if(content.Length is <1 or >120||content.Count(c=>c=='\n')>3)throw new InvalidDataException("Use 1–120 characters on up to four lines.");
  var faces=LetterFaces();
  string face=r.Str("font");
  if(!faces.Contains(face))face=faces[0];
  using var privateFonts=new PrivateFontCollection();
  if(!builtIn.Contains(face))privateFonts.AddFontFile(Path.Combine(root,"ui","fonts","remote_"+face+".ttf"));
  using var font=builtIn.Contains(face)?new FontFamily(face):privateFonts.Families.First();
  var style=(r.Yes("bold")?FontStyle.Bold:FontStyle.Regular)|(r.Yes("italic")?FontStyle.Italic:FontStyle.Regular);
  if(!font.IsStyleAvailable(style))style=FontStyle.Regular;
  using var path=new GraphicsPath(FillMode.Winding);
  using var format=(StringFormat)StringFormat.GenericTypographic.Clone();
  format.Alignment=r.Str("align") switch{"left"=>StringAlignment.Near,"right"=>StringAlignment.Far,_=>StringAlignment.Center};
  path.AddString(content,font,(int)style,160,PointF.Empty,format);
  if(path.PointCount<3)throw new InvalidDataException("Choose a font that can draw these characters.");
  path.Flatten(null,.18f);
  if(path.PointCount>60000)throw new InvalidDataException("This lettering is too detailed. Use fewer letters or a simpler font.");
  var points=path.PathPoints;var codes=path.PathTypes;
  List<List<float[]>> contours=[];
  List<float[]> ring=[];
  for(int n=0;n<points.Length;n++){
   if((codes[n]&7)==0){ring=[];contours.Add(ring);}
   ring.Add([points[n].X,-points[n].Y]);
  }
  contours.RemoveAll(p=>p.Count<3);
  if(contours.Count==0)throw new InvalidDataException("This font did not produce printable contours.");
  return new{faces,contours,face,regular=style==FontStyle.Regular};
 }
}

