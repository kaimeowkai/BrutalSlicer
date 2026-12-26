package brutal

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.net.*
import java.security.KeyStore
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec
import org.json.*
import org.orcaport.mobile.engine.jobj

data class Printer(val ip:String,val serial:String,val key:String){
    fun valid(){
        require(local(ip)&&Regex("[A-Za-z0-9_-]{6,32}").matches(serial)&&Regex("[A-Za-z0-9_-]{4,32}").matches(key)){"Check the local IPv4 address, serial and Printer ID."}
    }
}
fun local(ip:String):Boolean {
    val p=ip.split('.').map{it.toIntOrNull()?:return false}
    if(p.size!=4||p.joinToString(".")!=ip||p.any{it !in 0..255})return false
    return p[0]==10 || p[0]==192&&p[1]==168 || p[0]==172&&p[1] in 16..31
}
private fun base64(b:ByteArray)=Base64.encodeToString(b,Base64.NO_WRAP)
private fun secret():SecretKey {
    val provider="AndroidKeyStore"
    val alias="Brutal2.LAN"
    val keys=KeyStore.getInstance(provider).apply{load(null)}
    return keys.getKey(alias,null) as? SecretKey ?: KeyGenerator.getInstance("AES",provider).run {
        init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        generateKey()
    }
}
fun savePrinter(ctx:Context,p:Printer,index:Int){
    val box=Cipher.getInstance("AES/GCM/NoPadding")
    box.init(Cipher.ENCRYPT_MODE,secret())
    val data=JSONArray().put(p.ip).put(p.serial).put(p.key).toString().toByteArray()
    val token=base64(box.iv+box.doFinal(data))
    check(ctx.getSharedPreferences("lan",0).edit().putString("p"+index,token).putInt("picked",index).commit())
}
fun paired(ctx:Context,index:Int):Printer? {
    val token=ctx.getSharedPreferences("lan",0).getString("p"+index,null)?:return null
    val data=Base64.decode(token,Base64.NO_WRAP)
    val box=Cipher.getInstance("AES/GCM/NoPadding")
    box.init(Cipher.DECRYPT_MODE,secret(),GCMParameterSpec(128,data,0,12))
    val record=JSONArray(String(box.doFinal(data,12,data.size-12)))
    return Printer(record.getString(0),record.getString(1),record.getString(2))
}
fun discover():List<Printer>{
    val found=mutableMapOf<String,Printer>()
    DatagramSocket().use{socket->
        socket.broadcast=true
        val ping=byteArrayOf(119,119,119,46,117,115,114,34,101,54,-64,0,0,0,0,0,0,0,0,0)
        val targets=NetworkInterface.getNetworkInterfaces().toList().filter{it.isUp && !it.isLoopback}
            .flatMap{it.interfaceAddresses}.filter{local(it.address.hostAddress.orEmpty())}.mapNotNull{it.broadcast}.distinct()
        for(target in targets)runCatching{socket.send(DatagramPacket(ping,ping.size,target,48899))}
        socket.soTimeout=400
        val stop=android.os.SystemClock.elapsedRealtime()+2600
        while(android.os.SystemClock.elapsedRealtime()<stop){
            val packet=DatagramPacket(ByteArray(2048),2048)
            try{socket.receive(packet)}catch(_:SocketTimeoutException){continue}
            val ip=packet.address.hostAddress?:continue
            if(packet.length<196||!local(ip))continue
            val sn=String(packet.data,146,32).substringBefore('\u0000').trim()
            if(sn.matches(Regex("[A-Za-z0-9_-]{6,32}")))found[sn]=Printer(ip,sn,"")
        }
    }
    return found.values.toList()
}
private fun Printer.post(path:String,payload:JSONObject?=null,plate:Plate?=null,map:JSONArray?=null,print:Boolean=false,level:Boolean=false,lapse:Boolean=false):JSONObject{
    valid()
    val c=URL("http://"+ip+":8898/"+path).openConnection(Proxy.NO_PROXY) as HttpURLConnection
    try{
        c.instanceFollowRedirects=false;c.connectTimeout=4500;c.readTimeout=if(plate==null)6000 else 180000
        c.requestMethod="POST";c.doOutput=true
        fun header(k:String,value:Any)=c.setRequestProperty(k,value.toString())
        if(plate==null){
            val body=jobj("serialNumber" to serial,"checkCode" to key)
            if(payload!=null)body.put("payload",payload)
            val b=body.toString().toByteArray()
            header("Content-Type","application/json");c.setFixedLengthStreamingMode(b.size)
            c.outputStream.use{it.write(b)}
        }else{
            val boundary=java.util.UUID.randomUUID().toString()
            val file=plate.file
            val name=file.nameWithoutExtension.replace(Regex("[^A-Za-z0-9_-]"),"_").take(38)+"_"+plate.hash.take(6)+".3mf"
            val head=("--"+boundary+"\r\nContent-Disposition: form-data; name=\"gcodeFile\"; filename=\""+name+"\"\r\nContent-Type: application/octet-stream\r\n\r\n").toByteArray()
            val tail=("\r\n--"+boundary+"--\r\n").toByteArray()
            header("Content-Type","multipart/form-data; boundary="+boundary)
            header("serialNumber",serial);header("checkCode",key);header("fileSize",file.length());header("printNow",print)
            header("useMatlStation",true);header("gcodeToolCnt",plate.tools.size)
            header("materialMappings",base64(requireNotNull(map).toString().toByteArray()))
            header("levelingBeforePrint",print && level);header("timeLapseVideo",print && lapse)
            header("flowCalibration",false);header("firstLayerInspection",false)
            c.setFixedLengthStreamingMode(file.length()+head.size+tail.size)
            c.outputStream.buffered().use{out->out.write(head);file.inputStream().use{it.copyTo(out)};out.write(tail)}
        }
        require(c.responseCode in 200..299){"AD5X HTTP "+c.responseCode}
        val reply=JSONObject(c.inputStream.bufferedReader().use{it.readText()})
        val code=reply.optString("code",reply.optString("err",""))
        require((code=="0"||code==""&&path=="detail")&&reply.optString("err","0")=="0"){
            when(code){"1"->"Check serial and LAN Printer ID.";"2"->"Printer is busy.";"-2"->"Enable LAN Only on the AD5X.";else->"Printer rejected the request."}
        }
        return reply
    }finally{c.disconnect()}
}
fun Printer.detail():JSONObject {
    val j=post("detail")
    val d=j.optJSONObject("detail")?:j
    require(d.optString("status").isNotBlank()&&d.optString("serialNumber",serial)==serial &&
        d.optString("pid") in listOf("0026","38","0x26")){"Could not confirm the selected AD5X."}
    return d
}
fun JSONObject.slots():List<JSONObject>{
    val m=optJSONObject("matlStationInfo")?:optJSONObject("MatlStationInfo")?:return emptyList()
    val slots=m.optJSONArray("slotInfos")?:m.optJSONArray("SlotInfos")?:return emptyList()
    return List(slots.length()){slots.getJSONObject(it)}.filter{it.optInt("slotId") in 1..4 && it.optString("hasFilament") in listOf("1","true")}
}
fun Printer.control(action:String){
    val state=detail().optString("status")
    val payload=when(action){
        "on","off"->jobj("cmd" to "lightControl_cmd","args" to jobj("status" to if(action=="on")"open" else "close"))
        else->{
            require(action=="pause"&&state=="printing"||action=="continue"&&state in listOf("paused","pause")||
                action=="cancel"&&state in listOf("printing","paused","pause","heating")){"Status changed. Refresh."}
            jobj("cmd" to "jobCtl_cmd","args" to jobj("jobID" to "","action" to action))
        }
    }
    post("control",payload)
}
fun Printer.send(plate:Plate,slots:List<JSONObject>,ids:List<Int>,start:Boolean,level:Boolean=false,lapse:Boolean=false){
    require(ids.size==plate.tools.size && ids.distinct().size==ids.size){"Check the slot assignments."}
    require(plate.issues.isEmpty() && plate.file.digest()==plate.hash){"Reopen and review this plate."}
    val fresh=detail()
    require(fresh.optString("status")=="ready"&&fresh.optString("errorCode") in listOf("","0","00000000")){"Printer must be ready with no faults."}
    val mapping=JSONArray()
    for((i,tool) in plate.tools.withIndex()){
        val s=fresh.slots().singleOrNull{it.optInt("slotId")==ids[i]}?:error("Spool missing.")
        val old=slots.single{it.optInt("slotId")==ids[i]}
        require(s.optString("materialName").equals(tool.material,true)&&s.optString("materialColor")==old.optString("materialColor")){"Spools changed. Review again."}
        mapping.put(jobj("toolId" to tool.id,"slotId" to ids[i],"materialName" to tool.material,"toolMaterialColor" to tool.color,"slotMaterialColor" to s.optString("materialColor")))
    }
    post("uploadGcode",plate=plate,map=mapping,print=start,level=level,lapse=lapse)
}
