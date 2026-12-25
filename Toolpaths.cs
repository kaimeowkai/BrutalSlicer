using System.Globalization;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

partial class Studio {
 // Packed view data only. The original plate remains read-only.
 sealed partial class Paths:IDisposable{
  readonly FileStream cache=new(Path.Combine(home,Guid.NewGuid()+".preview"),FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,131072,FileOptions.DeleteOnClose);
  readonly List<int> ends=[];
  readonly List<double> levels=[];
  Footprint? feet;
  Footprint.Report? clearance;
  readonly ushort[] pack=new ushort[65536];
  int used,total,steps,role,tool;double feed;
  double x=double.NaN,y=double.NaN,z,h=.2,w=.42,ePos;
  bool relativeE=true,relativeXY,approxArc;
  double minx=double.MaxValue,miny=double.MaxValue,maxx=double.MinValue,maxy=double.MinValue,top;
  public readonly string hash;
  public readonly int ticket;
  readonly double[][] area;
  readonly double ox,oy,step,zStep;
  public Paths(Plate plate,int seq){
   hash=plate.hash;ticket=seq;area=plate.area;
   ox=area.Min(p=>p[0])-64;oy=area.Min(p=>p[1])-64;
   var span=Math.Max(area.Max(p=>p[0])-ox,area.Max(p=>p[1])-oy)+64;
   step=Math.Max(.005,span/65534);zStep=Math.Max(.005,(plate.height+5)/65534);
  }
  public void Dispose(){cache.Dispose();detail.Dispose();}
  void Flush(){cache.Write(MemoryMarshal.AsBytes(pack.AsSpan(0,used)));used=0;}
  ushort Quant(double d)=> (ushort)Math.Clamp(Math.Round(d/step),0,65535);
  void Line(double a,double b,double c,double d){
   if(!double.IsFinite(a+b+c+d)||a==c&&b==d||Math.Min(a,c)<ox||Math.Max(a,c)>ox+65535*step||Math.Min(b,d)<oy||Math.Max(b,d)>oy+65535*step)return;
   if(summaryOnly){CheckFrontStroke(a,b,c,d);total++;return;}
   if(steps==1)feet?.Add(a,b,c,d,w);
   if(total>=60000000)throw new Exception("This preview exceeds 60 million segments. Split the project into plates.");
   if(used>=pack.Length)Flush();
   pack[used++]=Quant(a-ox);pack[used++]=Quant(b-oy);pack[used++]=Quant(c-ox);pack[used++]=Quant(d-oy);
   pack[used++]=(ushort)Math.Clamp(Math.Round(z/zStep),0,65535);pack[used++]=(ushort)Math.Clamp(Math.Round(h*1000),1,5000);pack[used++]=(ushort)Math.Clamp(Math.Round(w*1000),1,5000);pack[used++]=(ushort)(role|(tool<<2)|((int)Math.Clamp(Math.Round(feed/120),0,255)<<8));
   total++;minx=Math.Min(minx,Math.Min(a,c));miny=Math.Min(miny,Math.Min(b,d));maxx=Math.Max(maxx,Math.Max(a,c));maxy=Math.Max(maxy,Math.Max(b,d));top=Math.Max(top,z);
  }
  static double Number(ReadOnlySpan<char> s,double fallback){
   if(!double.TryParse(s,NumberStyles.Float,CultureInfo.InvariantCulture,out var v)||!double.IsFinite(v))return fallback;
   return v;
  }
  void Parse(ReadOnlySpan<char> l){
   l=l.Trim();if(l.IsEmpty)return;
   if(l[0]==';'){
    if(l.StartsWith(";LAYER_CHANGE")||l.StartsWith("; CHANGE_LAYER")){
     if(steps>0){ends.Add(total);levels.Add(z);}
     if(++steps>25000)throw new Exception("Too many layers in this plate.");
     role=0;feature=0;internalFill=false;wallStart=true;starts.Add(ncmd);z+=h;
     if(!summaryOnly)layerStats.Add(new double[9]);
    }else if(l.StartsWith(";Z:")||l.StartsWith("; Z_HEIGHT:"))z=Math.Clamp(Number(l[(l.IndexOf(':')+1)..],z),0,5000);
    else if((l.StartsWith(";HEIGHT:")||l.StartsWith("; LAYER_HEIGHT:")))h=Math.Clamp(Number(l[(l.IndexOf(':')+1)..],h),.01,5);
    else if((l.StartsWith(";WIDTH:")||l.StartsWith("; LINE_WIDTH:")))w=Math.Clamp(Number(l[(l.IndexOf(':')+1)..],w),.03,5);
    else if(l.StartsWith(";TYPE:")||l.StartsWith("; FEATURE:")){
     var name=l[(l.IndexOf(':')+1)..].Trim();
     if(steps==1&&feet!=null){
      feet.type=name.ToString().ToLowerInvariant() switch {
       "support" or "support material" or "support interface" or "support material interface"=>Footprint.Kind.Support,
       "brim" or "skirt" or "skirt/brim"=>Footprint.Kind.Brim,
       "inner wall" or "outer wall" or "overhang wall" or "gap infill" or "gap fill" or "bottom surface" or "top surface" or "bridge" or "internal bridge" or "internal solid infill" or "sparse infill" or "perimeter" or "external perimeter" or "solid infill"=>Footprint.Kind.Part,
       _=>Footprint.Kind.Other
      };
     }
     internalFill=name.Equals("Internal solid infill",StringComparison.OrdinalIgnoreCase);
     feature=name.Contains("prime tower",StringComparison.OrdinalIgnoreCase)||name.Contains("wipe tower",StringComparison.OrdinalIgnoreCase)?4:
      name.Equals("sparse infill",StringComparison.OrdinalIgnoreCase)?2:name.Contains("support",StringComparison.OrdinalIgnoreCase)?3:
      name.Contains("wall",StringComparison.OrdinalIgnoreCase)?1:name.Contains("custom",StringComparison.OrdinalIgnoreCase)?5:
      name.Contains("solid infill",StringComparison.OrdinalIgnoreCase)?6:0;
     wallStart=true;
     role=name.Contains("support",StringComparison.OrdinalIgnoreCase)?3:name.Contains("wall",StringComparison.OrdinalIgnoreCase)?1:name.Contains("infill",StringComparison.OrdinalIgnoreCase)?2:0;
    }
    return;
   }
   if(l[0]=='T'){
    int pos=l.IndexOfAny(' ',';','\t');
    if(int.TryParse(pos<0?l[1..]:l[1..pos],out int id)&&id>=0&&id<64)SelectMaterial(id);
    return;
   }
   if(l[0]!='G'&&l[0]!='M')return;
   int end=l.IndexOf(';');if(end>=0)l=l[..end].TrimEnd();
   int cut=l.IndexOfAny(' ','\t');
   var cmd=cut<0?l:l[..cut];
   if(cmd.SequenceEqual("G10")||cmd.SequenceEqual("G11")||cmd.SequenceEqual("M200")||
      cmd.SequenceEqual("M600")||cmd.SequenceEqual("M701")||cmd.SequenceEqual("M702")||
      cmd.SequenceEqual("M221")&&!l.TrimEnd().SequenceEqual("M221 S100"))opaqueFeed=true;
   if(cmd.SequenceEqual("M82")){relativeE=false;return;}
   if(cmd.SequenceEqual("M83")){relativeE=true;return;}
   if(cmd.SequenceEqual("G90")){relativeXY=false;return;}
   if(cmd.SequenceEqual("G91")){relativeXY=true;return;}
   bool reset=cmd.SequenceEqual("G92"),cw=cmd.SequenceEqual("G2"),arc=cw||cmd.SequenceEqual("G3");
   if(cut<0||(!reset&&!arc&&!cmd.SequenceEqual("G1")&&!cmd.SequenceEqual("G0")))return;
   double a=x,b=y,e=0,i=0,j=0,delta=0;bool extrude=false;
   l=l[cut..].TrimStart();
   while(!l.IsEmpty){
    int pos=l.IndexOfAny(' ','\t');var word=pos<0?l:l[..pos];l=pos<0?default:l[pos..].TrimStart();
    if(word.Length<2)continue;
    switch(word[0]){
     case 'F':if(!reset)feed=Number(word[1..],feed);break;
     case 'X':a=(relativeXY&&!reset?x:0)+Number(word[1..],0);break;
     case 'Y':b=(relativeXY&&!reset?y:0)+Number(word[1..],0);break;
     case 'E':e=Number(word[1..],0);delta=relativeE?e:e-ePos;extrude=delta>0;ePos=reset||!relativeE?e:ePos+e;break;
     case 'I':i=Number(word[1..],0);break;case 'J':j=Number(word[1..],0);break;
    }
   }
   int recorded=ncmd;
   if(!reset)RecordMove(a,b,delta,arc,cmd.SequenceEqual("G0"));
   if(!reset&&extrude&&steps>0&&double.IsFinite(x+y+a+b)){
    double radius=Math.Sqrt(i*i+j*j),cx=x+i,cy=y+j;
    if(arc&&radius>.0001&&radius<10000&&Math.Abs(Math.Sqrt((a-cx)*(a-cx)+(b-cy)*(b-cy))-radius)<.1){
     double start=Math.Atan2(-j,-i),sweep=Math.Atan2(b-cy,a-cx)-start;
     if(cw&&sweep>=0)sweep-=Math.Tau;if(!cw&&sweep<=0)sweep+=Math.Tau;
     if(ncmd>recorded&&arcCenters.Count<200000)arcCenters.Add(recorded,(cx,cy,start,sweep,radius));
     int count=Math.Clamp((int)Math.Ceiling(Math.Abs(sweep)*Math.Sqrt(radius/.12)),2,2048);
     for(int k=1;k<count;k++){
      var angle=start+sweep*k/count;double px=cx+radius*Math.Cos(angle),py=cy+radius*Math.Sin(angle);
      Line(x,y,px,py);x=px;y=py;
     }
    }else if(arc)approxArc=true;
    Line(x,y,a,b);
   }
   x=a;y=b;
  }
  public void Index(Plate plate,CancellationToken token,Action<int> progress){
   using var stream=File.OpenRead(plate.path);
   if(Convert.ToHexString(SHA256.HashData(stream))!=hash)throw new Exception("Plate changed. Reimport the sliced file.");
   stream.Position=0;using var zip=new ZipArchive(stream,ZipArchiveMode.Read);
   Materials(zip);
   if(!summaryOnly)feet=new();
   var src=zip.Entries.Single(e=>e.Name.EndsWith(".gcode",StringComparison.OrdinalIgnoreCase));
   using var reader=new StreamReader(src.Open(),System.Text.Encoding.UTF8,true,131072);
   long chars=0;int last=0;
   while(reader.ReadLine() is string l){
    token.ThrowIfCancellationRequested();lineNo++;Parse(l);chars+=l.Length+1;
    if(chars-last>8000000){last=(int)chars;progress((int)Math.Min(99,chars*100/Math.Max(1,src.Length)));}
   }
   if(steps==0||total==0)throw new Exception("No Orca extrusion layers found in this file.");
   clearance=feet?.Measure(token);feet=null;
   ends.Add(total);levels.Add(z);Flush();cache.Flush();detail.Flush();
  }
  public object Info()=>new{type="stack",hash,ticket,clearance,metrics=Metrics(),ends,levels,layerStats,ox,oy,step,zStep,area,box=new[]{minx,miny,0,maxx,maxy,top},approxArc};
  public object Chunk(int offset,int limit){
   if(offset<0||offset>=total||limit<=offset)throw new Exception("Invalid preview range.");
   int n=Math.Min(49152,Math.Min(total,limit)-offset);
   cache.Position=offset*16L;var b=new byte[n*16];cache.ReadExactly(b);
   return new {type="moves",hash,ticket,offset,bytes=Convert.ToBase64String(b)};
  }
 }
 Paths? paths;CancellationTokenSource? indexing;
 void ReleaseLayers(){indexing?.Cancel();indexing=null;paths?.Dispose();paths=null;}
 async Task LoadLayers(string hash,int ticket){
  ReleaseLayers();var plate=plates.Single(f=>f.hash==hash);
  using var c=new CancellationTokenSource();indexing=c;var data=new Paths(plate,ticket);
  var meter=new Progress<int>(percent=>{if(indexing==c)Send(new{type="readProgress",hash,ticket,percent});});
  try{
   await Task.Run(()=>data.Index(plate,c.Token,n=>((IProgress<int>)meter).Report(n)));
   c.Token.ThrowIfCancellationRequested();paths=data;Send(data.Info());
  }catch(OperationCanceledException){data.Dispose();}catch{data.Dispose();if(paths==data)paths=null;throw;}
  finally{if(indexing==c)indexing=null;}
 }
}

