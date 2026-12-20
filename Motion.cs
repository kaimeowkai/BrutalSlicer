using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using System.IO.Compression;

partial class Studio {
 sealed partial class Paths {
  // Optional, bounded detail cache. All offsets are into the read-only slice.
  // E-only loads, unretractions and tower material are not model deposition.
  [StructLayout(LayoutKind.Sequential,Pack=1)]
  struct Motion {
   public float x0,y0,x1,y1,delta,feed,end;
   public int line;
   public ushort layer;
   public byte tool,flags;
  }
  const int stride=36,maxCommands=10000000;
  readonly FileStream detail=new(Path.Combine(home,Guid.NewGuid()+".motion"),FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,131072,FileOptions.DeleteOnClose);
  readonly List<int> starts=[];
  readonly List<Swap> swaps=[];
  sealed class Swap {
   public int start,stop,from,to,layer,line;
   public double amount,hidden,tail,insideHead,insideTail;
   public bool insideOpen=true;
   public bool open=true;
  }
  readonly double[] mm2=Enumerable.Repeat(Math.PI*1.75*1.75/4,64).ToArray(),density=Enumerable.Repeat(1.24,64).ToArray();
  readonly double[] usedByTool=new double[64],towerByTool=new double[64],sparseByTool=new double[64];
  readonly int[] loads=new int[64];
  int ncmd,lineNo,runStart,changes,retractions,travels,feature;
  bool clipped,wallStart=true,selectedTool,hasModel,defaultsUsed;
  double amount,owed;
  bool summaryOnly;
  public static object Compare(Plate p,CancellationToken token){
   using var index=new Paths(p,0){summaryOnly=true};
   index.Index(p,token,_=>{});
   int inside=index.swaps.Count(s=>s.hidden>.0001);
   var data=new byte[12*index.swaps.Count];int pos=0;
   foreach(var swap in index.swaps){
    data[pos]=(byte)swap.from;data[pos+1]=(byte)swap.to;
    BitConverter.TryWriteBytes(data.AsSpan(pos+2),(ushort)Math.Clamp(swap.layer,0,65535));
    BitConverter.TryWriteBytes(data.AsSpan(pos+4),(float)swap.amount);
    BitConverter.TryWriteBytes(data.AsSpan(pos+8),(float)(swap.hidden*index.mm2[swap.to]));
    pos+=12;
   }
   return new{changes=index.changes,inside,timing=index.WindowData(),loads=index.loads.Take(p.tools.Length).ToArray(),windows=Convert.ToBase64String(data),possible=index.swaps.Sum(s=>s.hidden*index.mm2[s.to]),limited=index.changes>index.swaps.Count};
  }
  void Materials(ZipArchive zip){
   var entry=zip.GetEntry("Metadata/project_settings.config");
   if(entry==null||entry.Length>5000000){defaultsUsed=true;return;}
   using var f=entry.Open();var j=JsonNode.Parse(f);
   double Get(string key,int i,double fallback){
    var v=j?[key];if(v is JsonArray a)v=i<a.Count?a[i]:a.FirstOrDefault();
    double d=Scalar(v,0);if(d>0&&d<10)return d;defaultsUsed=true;return fallback;
   }
   for(int i=0;i<64;i++){
    bool prev=defaultsUsed;double d=Get("filament_diameter",i,1.75);mm2[i]=Math.PI*d*d/4;density[i]=Get("filament_density",i,1.24);
    if(i>0)defaultsUsed=prev;
   }
  }
  // Report command-based measurements. Keep arc/travel estimates distinct from planner timing.
  readonly List<double[]> layerStats=[];
  void CountLayerMove(bool deposit,double laid,bool travel,bool arc,double a,double b,double e){
   var stats=layerStats[^1];double length=Math.Sqrt((a-x)*(a-x)+(b-y)*(b-y));
   if(e<0)stats[6]++;
   if(travel)stats[3]+=length;
   if(!deposit||feature==5)return;
   double volume=laid*mm2[tool],grams=volume*density[tool]/1000;
   stats[0]+=grams;if(feature==3)stats[1]+=grams;if(feature==4)stats[2]+=grams;
   if(feature==2)stats[8]+=volume;
   if(feed<=0||feed>6000000)return;
   stats[4]=Math.Max(stats[4],feed/60);
   if(!arc&&length>=.05)stats[5]=Math.Max(stats[5],volume*(feed/60)/length);
  }


  void SelectMaterial(int next){
   if(next!=tool&&(selectedTool||hasModel)&&steps>0){
    changes++;loads[next]++;if(!summaryOnly)layerStats[^1][7]++;
    if(swaps.Count<100000)swaps.Add(new Swap{start=runStart,stop=ncmd,from=tool,to=next,layer=steps,line=lineNo,amount=amount,tail=sparseEnd,insideTail=insideEnd});
    runStart=ncmd;amount=0;sparseEnd=insideEnd=0;wallStart=true;
   }
   selectedTool=true;tool=next;
  }
  void RecordMove(double a,double b,double e,bool arc,bool rapid){
   if(!double.IsFinite(e)||Math.Abs(e)>1000000)return;
   var laid=Math.Max(0,e-owed);owed=Math.Max(0,owed-e);
   if(steps<1||!double.IsFinite(a+b+x+y+feed)||Math.Abs(a)+Math.Abs(b)+Math.Abs(x)+Math.Abs(y)>100000)return;
   bool xy=a!=x||b!=y||arc;
   if(!xy&&e==0)return;
   if(laid>.00001&&(!xy||feature==5)&&feature!=4)extraFeed++;
   bool deposit=xy&&laid>1e-8,travel=xy&&!deposit;
   if(!summaryOnly)CountLayerMove(deposit,laid,travel,arc,a,b,e);
   int flags=feature;
   if(e<0){flags|=8;retractions++;}
   if(travel){flags|=16;travels++;}
   if(arc)flags|=32;
   if(rapid)flags|=64;
   if(deposit){
    layout?.Track(x,y,a,b,feature,tool);
    if(feature==1&&wallStart)flags|=128;
    wallStart=false;
    if(feature==4)towerByTool[tool]+=laid;
    else if(feature!=5){
     hasModel=true;amount+=laid;usedByTool[tool]+=laid;sparseEnd=feature==2?sparseEnd+laid:0;
     bool eligible=feature==2||internalFill&&feature==6&&steps>1;
     insideEnd=eligible?insideEnd+laid:0;
     if(swaps.Count>0&&changes==swaps.Count&&swaps[^1].insideOpen){
      if(eligible)swaps[^1].insideHead+=laid;
      else swaps[^1].insideOpen=false;
     }
     if(feature==2)sparseByTool[tool]+=laid;
     if(swaps.Count>0&&changes==swaps.Count&&swaps[^1].open){
      if(feature==2)swaps[^1].hidden+=laid;
      else swaps[^1].open=false;
     }
    }
   }else if(travel||e<0)wallStart=true;
   if(summaryOnly)return;
   if(ncmd>=maxCommands){clipped=true;return;}
   var m=new Motion{x0=(float)x,y0=(float)y,x1=(float)a,y1=(float)b,delta=(float)e,feed=(float)(feed/60),end=(float)amount,
    line=lineNo,layer=(ushort)steps,tool=(byte)tool,flags=(byte)flags};
   detail.Write(MemoryMarshal.AsBytes(MemoryMarshal.CreateReadOnlySpan(ref m,1)));ncmd++;
  }
  object[] Pairs()=>swaps.GroupBy(s=>(s.from,s.to))
   .Select(g=>(object)new{g.Key.from,g.Key.to,count=g.Count(),inside=g.Count(s=>s.hidden>.0001),
     volume=g.Sum(s=>s.hidden*mm2[s.to]),first=g.Min(s=>s.layer),last=g.Max(s=>s.layer)}).ToArray();
  public object BrowsePair(JsonNode query){
   int from=(int)Scalar(query["from"],-1),to=(int)Scalar(query["to"],-1),page=(int)Scalar(query["page"],0);
   double blend=Scalar(query["blend"],0);
   int filter=(int)Scalar(query["filter"],0);
   if(from<0||from>=64||to<0||to>=64||blend<0||blend>5000||page<0||page>100000)
    throw new Exception("Check the tool pair and volume.");
   int fitted=0,total=0,shown=0;
   double volume=0;
   var rows=new List<object>();
   for(int n=0;n<swaps.Count;n++){
    var s=swaps[n];if(s.from!=from||s.to!=to)continue;
    total++;
    double v=s.hidden*mm2[s.to];volume+=Math.Min(blend,v);
    if(blend>0&&v>=blend)fitted++;
    if((filter==1&&v<.0001)||(filter==2&&v>=blend)||(filter==3&&v<blend))continue;
    if(shown>=page*40&&shown<(page+1)*40)rows.Add(new{n,s.layer,s.line,feed=Math.Round(s.amount,3),space=Math.Round(v,3)});
    shown++;
   }
   return new{type="pairPage",ticket,hash,request=query.Str("request"),from,to,total,shown,fitted,volume,page,blend,rows};
  }

  object Metrics()=>new{timing=WindowData(),pairs=Pairs(),changes,retractions,travels,clipped,defaultsUsed,count=swaps.Count,
   tools=Enumerable.Range(0,64).Where(i=>usedByTool[i]+towerByTool[i]>0).Select(i=>new{id=i,loads=loads[i],model=usedByTool[i],tower=towerByTool[i],infill=sparseByTool[i],area=mm2[i],rho=density[i]}).ToArray()};
  Motion At(int pos){
   detail.Position=(long)pos*stride;Span<byte> data=stackalloc byte[stride];detail.ReadExactly(data);
   return MemoryMarshal.Read<Motion>(data);
  }
  public object MotionPage(int layer,int page){
   if(layer<1||layer>steps||page<0||page>maxCommands)throw new Exception("Choose a layer and move.");
   var start=starts[layer-1];int size=(layer==steps?ncmd:starts[layer])-start;
   int offset=Math.Min(page,size);var bytes=new byte[Math.Min(size-offset,16384)*stride];
   detail.Position=(start+offset)*(long)stride;detail.ReadExactly(bytes);
   return new{type="motion",ticket,hash,layer,offset,size,bytes=Convert.ToBase64String(bytes)};
  }
  public object Transition(int index,double distance,double blend){
   if(index<0||index>=swaps.Count||distance<0||distance>5000||!double.IsFinite(distance))throw new Exception("Check the color change and transition length.");
   var s=swaps[index];object? back=null;
   if(distance>0&&distance<s.amount&&s.start<s.stop&&(!clipped||s.stop<ncmd)){
    double target=s.amount-distance;int lo=s.start,hi=s.stop;
    while(lo<hi){int mid=lo+(hi-lo)/2;if(At(mid).end<target)lo=mid+1;else hi=mid;}
    if(lo<s.stop){
     var m=At(lo);double before=lo==s.start?0:At(lo-1).end;
     if(m.end>before)back=new{m.line,m.layer,move=lo-starts[m.layer-1],fraction=Math.Clamp((target-before)/(m.end-before),0,1),feature=m.flags&7};
    }
   }
   int pairs=0,fit=0;double capacity=0;
   if(blend>0&&blend<=5000)foreach(var q in swaps){
    if(q.from!=s.from||q.to!=s.to)continue;
    pairs++;var available=q.hidden*mm2[q.to];if(available>=blend)fit++;
    capacity+=Math.Min(available,blend);
   }
   return new{type="transition",ticket,hash,index,blend,pairs,fit,capacity,s.line,s.from,s.to,s.layer,s.amount,s.hidden,area=mm2[s.from],nextArea=mm2[s.to],distance,back};
  }
 }
}
