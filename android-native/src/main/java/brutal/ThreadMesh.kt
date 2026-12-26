package brutal

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*

// Port of the truncated helical profile in Windows studio.src.js. Dimensions in mm.
// Generate each crest and root along a helix, retaining the same pitch as height changes.
data class ThreadSpec(val diameter:Double,val height:Double,val pitch:Double,val gap:Double,
                      val left:Boolean,val kind:String,val outside:Double) {
    val nut get()=kind!="Post"
    val depth get()=5*sqrt(3.0)*pitch/16
    val major get()=diameter/2+(if(nut) gap else -gap)
    val minor get()=major-depth
    val segments get()= 6*ceil((ceil(PI*major/.55)*2).coerceIn(64.0,160.0)/6).toInt()
    fun checkSize(){
        require(diameter in 2.0..220.0 && pitch in .4..16.0 && height in .5..500.0){"Check diameter (2–220), height (0.5–500) and pitch (0.4–16 mm)."}
        require(gap in 0.0..2.0 && gap<depth && minor>=.45){"Check clearance and thread depth. Increase diameter or reduce pitch."}
        require(!nut || outside in (major*2+1.0)..500.0){"Leave at least 0.5 mm of wall around the thread."}
        require(ceil(height/pitch)*segments<=32000){"Reduce height or increase pitch for this thread."}
    }
    fun save(file:File,factors:DoubleArray=doubleArrayOf(1.0,1.0,1.0)){
        checkSize()
        require(factors.size==3 && factors.all{it.isFinite() && it in .0001..10000.0})
        val n=segments
        val levels=(ceil(height/pitch).toInt()+5)*4+9
        val bytes=ByteBuffer.allocate(84+50*n*(2*levels+8)).order(ByteOrder.LITTLE_ENDIAN)
        bytes.position(84)
        val vertices=ArrayList<FloatArray>()
        fun point(x:Double,y:Double,z:Double):Int {
            vertices.add(floatArrayOf((x/factors[0]).toFloat(),(y/factors[1]).toFloat(),(z/factors[2]).toFloat()))
            return vertices.lastIndex
        }
        fun face(a:Int,b:Int,c:Int){
            if(a==b || a==c || b==c)return
            repeat(3){bytes.putFloat(0f)}
            for(id in if(left) intArrayOf(a,c,b) else intArrayOf(a,b,c))
                for(v in vertices[id])bytes.putFloat(v)
            bytes.putShort(0)
        }
        val corners=doubleArrayOf(0.0,.125,.4375,.6875)
        fun radius(f:Double):Double{
            val a=f-floor(f)
            return minor+depth*when{a<=.125->1.0;a<.4375->(.4375-a)/.3125;a<=.6875->0.0;else->(a-.6875)/.3125}
        }
        val lo=IntArray(n);val hi=IntArray(n)
        val outerLo=IntArray(n);val outerHi=IntArray(n)
        val columns=Array(n){j->
            val turn=j.toDouble()/n
            val x=cos(2*PI*turn); val y=sin(2*PI*turn)*(if(left)-1 else 1)
            fun at(r:Double,z:Double):Int{
                val R=if(!nut && height>pitch*1.5) min(r,minor+.04*depth+height-z) else r
                return point(R*x,R*y,z-height/2)
            }
            if(nut){
                val r=if(kind=="Hex nut")outside/2/cos(((turn*6)%1-.5)*PI/3) else outside/2
                outerLo[j]=at(r,0.0);outerHi[j]=at(r,height)
            }
            val start=-turn-.347/n
            lo[j]=at(radius(start),0.0);hi[j]=at(radius(start+height/pitch),height)
            IntArray(levels){i->
                val z=(i/4-2+corners[i%4]-start)*pitch
                when{z<.00001->lo[j];z>height-.00001->hi[j];else->at(if(i%4<2)major else minor,z)}
            }
        }
        val base=point(0.0,0.0,-height/2);val top=point(0.0,0.0,height/2)
        for(j in 0 until n){
            val next=(j+1)%n
            val a=columns[j];val b=columns[next];val shift=if(next==0)4 else 0
            if(nut){
                val l=outerLo[j];val r=outerLo[next];val u=outerHi[j];val v=outerHi[next]
                face(l,r,v);face(l,v,u)
                face(l,lo[j],lo[next]);face(l,lo[next],r)
                face(u,v,hi[next]);face(u,hi[next],hi[j])
            }else{face(base,lo[next],lo[j]);face(top,hi[j],hi[next])}
            for(i in 0 until levels-5){
                val p=a[i];val q=b[i+shift];val r=b[i+shift+1];val t=a[i+1]
                if(nut){face(p,r,q);face(p,t,r)}else{face(p,q,r);face(p,r,t)}
            }
        }
        bytes.putInt(80,(bytes.position()-84)/50)
        file.outputStream().use{it.write(bytes.array(),0,bytes.position())}
    }
}
