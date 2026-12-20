using System.Text.Json.Nodes;
using System.Text.Json;

partial class Studio {
 sealed partial class Paths {
  // Each event contains the actual model run plus contiguous sparse infill
  // immediately before and after Tn. Never count support, shells, top skin,
  // internal solid fill, retraction repayments or a prime tower as capacity.
  readonly Dictionary<int,(double cx,double cy,double start,double sweep,double radius)> arcCenters=[];
  double sparseEnd,insideEnd;
  bool internalFill;
  int extraFeed;
  bool opaqueFeed;
  object WindowData(){
   if(changes==0)return new{problem="No color changes on this plate."};
   if(changes!=swaps.Count||clipped)return new{problem="This slice exceeds the detailed motion cache."};
   if(defaultsUsed||opaqueFeed||extraFeed>0)return new{problem=defaultsUsed?"Missing filament properties.":opaqueFeed?
    "Unsupported firmware retraction, flow, or filament commands.":"Unaccounted feed outside the model. Use a towerless AD5X slice for timing."};
   var data=new byte[swaps.Count*36];int n=0;
   byte[]? dense=swaps.Any(s=>s.insideHead>s.hidden||s.insideTail>s.tail)?new byte[swaps.Count*16]:null;
   foreach(var s in swaps){
    double area=mm2[s.from];
    data[n]=(byte)s.from;data[n+1]=(byte)s.to;
    BitConverter.TryWriteBytes(data.AsSpan(n+2),(ushort)s.layer);
    BitConverter.TryWriteBytes(data.AsSpan(n+4),s.amount*area);
    BitConverter.TryWriteBytes(data.AsSpan(n+12),s.tail*area);
    BitConverter.TryWriteBytes(data.AsSpan(n+20),s.hidden*mm2[s.to]);
    BitConverter.TryWriteBytes(data.AsSpan(n+28),area);
    if(dense!=null){
     int k=n/36*16;
     BitConverter.TryWriteBytes(dense.AsSpan(k),s.insideTail*area);
     BitConverter.TryWriteBytes(dense.AsSpan(k+8),s.insideHead*mm2[s.to]);
    }
    n+=36;
   }
   return new{data=Convert.ToBase64String(data),dense=dense==null?null:Convert.ToBase64String(dense)};
  }
  object? Locate(int index,double offset,bool dense=false){
   var s=swaps[index];
   if(!double.IsFinite(offset)||offset < -s.amount*mm2[s.from]-1e-5||offset>(dense?s.insideHead:s.hidden)*mm2[s.to]+1e-5)return null;
   bool after=offset>1e-8;
   int start=after?s.stop:s.start;
   int stop=!after?s.stop:index+1<swaps.Count?swaps[index+1].stop:ncmd;
   double pos=after?offset/mm2[s.to]:s.amount+offset/mm2[s.from];
   if(start>=stop||clipped)return null;
   // Compare with the same precision as the compact per-move index. At the
   // start of the run skip any initial travels at zero cumulative feed.
   float target=Math.Max(float.Epsilon,(float)pos);
   int lo=start,hi=stop;
   while(lo<hi){int mid=lo+(hi-lo)/2;if(At(mid).end<target)lo=mid+1;else hi=mid;}
   if(lo>=stop)return null;
   var m=At(lo);double before=lo==start?0:At(lo-1).end;
   if(m.end<=before||m.layer==0||m.tool!=(after?s.to:s.from)||(m.flags&7) is 4 or 5)return null;
   var fraction=Math.Clamp((pos-before)/(m.end-before),0,1);
   // A positive E move can repay a preceding retraction before it deposits
   // fresh filament. Only the latter portion belongs to the measured run.
   if(m.delta>0&&m.end-before<m.delta-.00005)fraction=1-(1-fraction)*(m.end-before)/m.delta;
   bool arc=(m.flags&32)!=0;
   double? x=m.x0+(m.x1-m.x0)*fraction,y=m.y0+(m.y1-m.y0)*fraction;
   if(arc){
    if(arcCenters.TryGetValue(lo,out var c)){
     var angle=c.start+c.sweep*fraction;
     x=c.cx+c.radius*Math.Cos(angle);y=c.cy+c.radius*Math.Sin(angle);
    }else{x=null;y=null;}
   }
   return new{m.line,m.layer,move=lo-starts[m.layer-1],fraction,feature=m.flags&7,arc,x,y};

  }
  public object Trace(JsonNode q){
   int index=(int)Scalar(q["index"],-1);
   if(index<0||index>=swaps.Count||q["offsets"] is not JsonArray a||a.Count is <1 or >5)throw new Exception("Choose a recorded switch.");
   var points=a.Select(o=>Locate(index,Scalar(o,double.NaN),q.Yes("dense"))).ToArray();
   return new{type="earlyPoints",hash,ticket,index,request=q.Str("request"),points};
  }
 }
}
