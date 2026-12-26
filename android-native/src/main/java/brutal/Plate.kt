package brutal

import android.util.Xml
import org.json.JSONObject
import org.xmlpull.v1.XmlPullParser
import java.io.File
import java.security.MessageDigest
import java.util.zip.ZipFile

data class Tool(val id:Int,val material:String,val color:String,val grams:Double)
data class Plate(val file:File,val machine:String,val nozzle:String,val tools:List<Tool>,val seconds:Int,
                 val issues:List<String>,val image:ByteArray?,val hash:String)

fun File.digest():String {
    val sha=MessageDigest.getInstance("SHA-256")
    inputStream().use { input ->
        val buf=ByteArray(65536)
        while(true){val n=input.read(buf); if(n<0)break;sha.update(buf,0,n)}
    }
    return sha.digest().joinToString(""){"%02x".format(it)}
}
fun readPlate(file:File,summaryOnly:Boolean=false):Plate=ZipFile(file).use { z ->
    fun data(name:String, max:Int=5000000):ByteArray {
        val e=z.getEntry("Metadata/"+name)?:error("Missing "+name+". Slice this project first.")
        require(e.size in 1..max.toLong()){"Invalid "+name}
        return z.getInputStream(e).use{java.io.DataInputStream(it).run{ByteArray(e.size.toInt()).also{b->readFully(b)}}}
    }
    val cfg=JSONObject(String(data("project_settings.config")))
    val machine=cfg.optString("printer_model")
    val warnings=mutableListOf<String>()
    val tools=mutableListOf<Tool>()
    val meta=mutableMapOf<String,String>()
    var count=0
    val xml=Xml.newPullParser()
    xml.setInput(data("slice_info.config").inputStream(),"UTF-8")
    fun attr(k:String)=xml.getAttributeValue(null,k).orEmpty()
    while(xml.next()!=XmlPullParser.END_DOCUMENT){
        if(xml.eventType!=XmlPullParser.START_TAG)continue
        when(xml.name){
            "plate"->count++
            "metadata"->meta[attr("key")]=attr("value")
            "warning"->warnings.add(attr("msg").replace('_',' '))
            "filament"->{
                val grams=attr("used_g").toDoubleOrNull()?:0.0
                if(grams>0)tools.add(Tool(attr("id").toInt()-1,attr("type"),attr("color"),grams))
            }
        }
    }
    require(count==1 && z.entries().asSequence().count{it.name.endsWith(".gcode",true)}==1){"Export one plate at a time."}
    val base="plate_"+meta["index"]
    val entry=z.getEntry("Metadata/"+base+".gcode")?:error("Slice this project first.")
    require(entry.size in 1..1_500_000_000L){"Invalid G-code size"}
    if(summaryOnly)return@use Plate(file,machine,meta["nozzle_diameters"].orEmpty(),tools,
        meta["prediction"]?.toIntOrNull()?:0,warnings,null,"")
    val md=MessageDigest.getInstance("MD5")
    val prime=mutableListOf<String>()
    var first=false; var layer=0; var collision=false
    val motion=Regex("""^G(?:0?[0123])\s""")
    val coords=Regex("""([XYE])(-?\d+(?:\.\d+)?)""")
    var y=Double.NaN
    z.getInputStream(entry).use{ source ->
        java.security.DigestInputStream(source,md).bufferedReader().forEachLine{raw->
            if(raw.startsWith(";LAYER_CHANGE")||raw.startsWith("; CHANGE_LAYER"))layer++
            if(layer<=1) {
                val line=raw.substringBefore(';').trim()
                if(line.startsWith("G1 X50 Y1.5 Z0.25"))first=true
                if(first && prime.size<5 && line.isNotBlank() && !line.startsWith("M73 "))prime.add(line)
                else if(first && motion.containsMatchIn(line)){
                    val old=y
                    var extrude=false
                    for(m in coords.findAll(line)){
                        val value=m.groupValues[2].toDouble()
                        when(m.groupValues[1]){"Y"->y=value;"E"->extrude=value>0}
                    }
                    if(extrude && (y<3.0 || old<3.0 && line.contains("Y")))collision=true
                }
            }
        }
    }
    val hash=md.digest().joinToString(""){"%02x".format(it)}
    require(hash.equals(String(data(base+".gcode.md5",128)).trim(),true)){"G-code checksum mismatch."}
    if(machine !in listOf("Flashforge AD5X","AD5X"))warnings.add("Direct transfer requires the AD5X preset.")
    val area=cfg.optJSONArray("printable_area")
    if(area==null||area.length()!=4||(0..3).map{area.getString(it)}.toSet()!=setOf("0x0","220x0","220x220","0x220"))warnings.add("Check the 220 mm bed profile.")
    if(prime.size!=5 || !prime[1].startsWith("G1 X70 E") || !prime[2].startsWith("G1 X200 E") ||
        prime[3]!="G0 Y1.1" || !prime[4].startsWith("G1 X130 E"))warnings.add("Re-slice with the front prime line.")
    if(layer==0||collision)warnings.add("Check the first 3 mm at the front of the bed.")
    if(meta["outside"]=="true")warnings.add("Part outside the bed.")
    if(tools.size !in 1..4 || tools.map{it.id}.distinct().size!=tools.size || tools.any{it.id !in 0..3 || it.material.isBlank()})warnings.add("Check tool assignments.")
    Plate(file,machine,meta["nozzle_diameters"].orEmpty(),tools,meta["prediction"]?.toIntOrNull()?:0,warnings,
        runCatching{data(base+".png",2000000)}.getOrNull(),file.digest())
}
