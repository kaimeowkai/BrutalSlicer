package brutal

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import android.graphics.BitmapFactory
import androidx.lifecycle.repeatOnLifecycle
import org.json.JSONObject
import kotlinx.coroutines.*
import java.io.File
import java.util.UUID

@Composable fun Printers(){
    val ctx=LocalContext.current
    val store=remember{ctx.getSharedPreferences("lan",0)}
    var index by remember{mutableIntStateOf(store.getInt("picked",0))}
    Head("Printers")
    Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){
        repeat(2){i->FilterChip(selected=index==i,onClick={index=i;store.edit().putInt("picked",i).apply()},label={Text("AD5X 0"+(i+1))})}
    }
    key(index){
        val scope=rememberCoroutineScope()
        var ip by remember{mutableStateOf("")}
        var serial by remember{mutableStateOf("")}
        var code by remember{mutableStateOf("")}
        var printer by remember{mutableStateOf<Printer?>(null)}
        var reply by remember{mutableStateOf<JSONObject?>(null)}
        var status by remember{mutableStateOf("")}
        var busy by remember{mutableStateOf(false)}
        var matches by remember{mutableStateOf(emptyList<Printer>())}
        var confirm by remember{mutableStateOf("")}
        var edit by remember{mutableStateOf(false)}
        fun run(work:suspend ()->Unit){
            if(busy)return
            busy=true;status="Checking…"
            scope.launch{
                try{work()}catch(e:Exception){status=e.message?:"No local reply. Check Wi-Fi and LAN Only."}
                finally{busy=false}
            }
        }
        LaunchedEffect(index){
            runCatching{withContext(Dispatchers.IO){paired(ctx,index)}}.onSuccess{p->
                printer=p;if(p!=null){ip=p.ip;serial=p.serial}
            }.onFailure{status="Pair this device again."}
        }
        if(status!="")Hint(status)
        val connected=printer
        if(connected==null||edit){
            Panel{
                Label("LAN ONLY")
                Hint("On your printer, enable Settings → Network → Network Mode → LAN Only. Use the Printer ID shown there.")
                Secondary("Find printers"){run{matches=withContext(Dispatchers.IO){discover()};status=if(matches.isEmpty())"No response. Try manual pairing." else "Choose a printer"}}
                matches.forEach{p->TextButton(onClick={ip=p.ip;serial=p.serial;code=""}){Text(p.ip+" · …"+p.serial.takeLast(6))}}
                OutlinedTextField(ip,{ip=it.trim()},label={Text("IP address")},singleLine=true,modifier=Modifier.fillMaxWidth())
                OutlinedTextField(serial,{serial=it.trim()},label={Text("Serial number")},singleLine=true,modifier=Modifier.fillMaxWidth())
                OutlinedTextField(code,{code=it.trim()},visualTransformation=PasswordVisualTransformation(),label={Text("LAN Printer ID")},singleLine=true,modifier=Modifier.fillMaxWidth())
                Action("Test & save",!busy&&code.isNotEmpty()){
                    val p=Printer(ip,serial,code)
                    run{
                        val d=withContext(Dispatchers.IO){val checked=p.detail();savePrinter(ctx,p,index);checked}
                        printer=p;reply=d;status="Paired";edit=false;code=""
                    }
                }
                Hint("Stored using Android Keystore. Pair only on a trusted network. Printer communication uses local HTTP.")
            }
        }else{
            fun refresh(action:String=""){run{
                reply=withContext(Dispatchers.IO){if(action.isNotEmpty()){connected.control(action);delay(900)};connected.detail()}
                status="Status refreshed"
            }}
            LaunchedEffect(connected){if(reply==null)refresh()}
            Panel{
                Text(connected.ip,color=subtle)
                reply?.let {d->
                    Head(d.optString("status").replaceFirstChar{it.uppercase()})
                    fun reading(key:String)=d.optDouble(key).takeIf{it.isFinite()}?.let{"%.1f".format(it)}?:"—"
                    Hint("Nozzle "+reading("rightTemp")+" °C   ·   Bed "+reading("platTemp")+" °C")
                    if(d.optString("printFileName").isNotBlank())Text(d.optString("printFileName")+"  "+reading("printProgress")+"%")
                    Hint("Targets   "+reading("rightTargetTemp")+" °C   ·   "+reading("platTargetTemp")+" °C")
                    if(d.has("printLayer"))Hint("Layer "+d.optString("printLayer")+" / "+d.optString("targetPrintLayer"))
                    if(d.has("lightStatus"))Hint("Light   "+d.optString("lightStatus"))
                    if(d.optString("errorCode") !in listOf("","0","00000000"))Text("Fault "+d.optString("errorCode"),color=accent)
                    SlotStatus(d)
                    var watch by remember{mutableStateOf(false)}
                    Secondary(if(watch)"Close camera" else "View camera"){watch=!watch}
                    if(watch)Camera(connected)
                    Row{for(act in listOf("on","off"))TextButton(onClick={refresh(act)},enabled=!busy){Text("Light "+act)}}
                    val state=d.optString("status")
                    if(state in listOf("printing","paused","pause","heating")){
                        Row{for(act in listOf(if(state=="printing")"pause" else "continue","cancel"))TextButton(onClick={confirm=act},enabled=!busy){Text(act.replaceFirstChar{it.uppercase()})}}
                    }
                }
                Action("Refresh status",!busy){refresh()}
                Secondary("Edit pairing"){edit=true}
                if(confirm!="")AlertDialog(onDismissRequest={confirm=""},title={Text(confirm.replaceFirstChar{it.uppercase()}+" this print?")},text={Text(connected.ip)},confirmButton={TextButton(onClick={refresh(confirm);confirm=""}){Text("Confirm")}},dismissButton={TextButton(onClick={confirm=""}){Text("Back")}})
            }
        }
    }
}

@Composable fun QueuePage(){
    val ctx=LocalContext.current
    val scope=rememberCoroutineScope()
    var files by remember{mutableStateOf(emptyList<File>())}
    var saving by remember{mutableStateOf<File?>(null)}
    var busy by remember{mutableStateOf(false)}
    var selected by remember{mutableStateOf<Plate?>(null)}
    var problem by remember{mutableStateOf("")}
    fun task(block:suspend ()->Unit){
        if(busy)return
        busy=true;problem=""
        scope.launch{try{block()}catch(e:Exception){problem=e.message?:"Could not read plate"}finally{busy=false}}
    }
    LaunchedEffect(Routes.refresh){
        files=withContext(Dispatchers.IO){queue(ctx).listFiles().orEmpty().filter{it.name.endsWith(".3mf")}.sortedByDescending{it.lastModified()}}
    }
    val open=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null)task{
            selected=withContext(Dispatchers.IO){
                val name="Imported_"+UUID.randomUUID().toString().take(8)+".3mf"
                val tmp=File(ctx.cacheDir,name)
                ctx.contentResolver.openInputStream(uri)!!.use{input->tmp.outputStream().use{input.copyTo(it)}}
                val checked=readPlate(tmp);val out=File(queue(ctx),name)
                check(tmp.renameTo(out));checked.copy(file=out)
            }
            Routes.refresh++
        }
    }
    val export=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")){uri->
        val target=saving
        if(uri!=null&&target!=null)task{
            withContext(Dispatchers.IO){ctx.contentResolver.openOutputStream(uri,"wt")!!.use{out->target.inputStream().use{it.copyTo(out)}}}
            Routes.note="Saved "+target.name
        }
    }
    Head("Plate queue")
    Hint("Open a sliced 3MF here. For unsliced projects, use Open model in Studio.")
    Action("Import sliced 3MF",!busy){open.launch(arrayOf("*/*"))}
    if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
    if(problem.isNotBlank())Text(problem,color=accent)
    selected?.let{plate->Review(plate){saving=plate.file;export.launch(plate.file.name)}}
    Production(files){file->task{selected=null;selected=withContext(Dispatchers.IO){readPlate(file)}}}
}
@Composable fun Review(plate:Plate,save:()->Unit)=key(plate.file){
    val ctx=LocalContext.current
    var printer by remember{mutableStateOf<Printer?>(null)}
    var slots by remember{mutableStateOf(emptyList<JSONObject>())}
    val ids=remember{mutableStateListOf<Int>().apply{repeat(plate.tools.size){add(0)}}}
    var message by remember{mutableStateOf("")}
    var accepted by remember{mutableStateOf(false)}
    var pending by remember{mutableStateOf<Boolean?>(null)}
    var clear by remember{mutableStateOf(false)}
    var level by remember{mutableStateOf(false)}
    var lapse by remember{mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    val index=ctx.getSharedPreferences("lan",0).getInt("picked",0)
    Panel{
        Label("REVIEW   /   "+plate.machine)
        Text(plate.file.name)
        plate.image?.let{b->remember(b){BitmapFactory.decodeByteArray(b,0,b.size)}?.let{Image(it.asImageBitmap(),"Plate preview",Modifier.fillMaxWidth().height(150.dp))}}
        Hint("Nozzle "+plate.nozzle+" mm   ·   "+plate.seconds/60+" min")
        plate.tools.forEach{Hint(it.material+"    "+it.color+"   ·   %.2f g".format(it.grams))}
        Secondary("Save 3MF to phone",save)
        for(issue in plate.issues)Text(issue,color=accent)
        if(plate.issues.isEmpty()&&!accepted && !Routes.transferring){
            Secondary("Check AD5X 0"+(index+1)+" & spools"){
                printer=null;slots=emptyList();clear=false;ids.indices.forEach{ids[it]=0}
                scope.launch{
                    message="Checking printer…"
                    try{
                        val (p,d)=withContext(Dispatchers.IO){val p=paired(ctx,index)?:error("Pair this AD5X in Printers first.");p to p.detail()}
                        require(d.optString("status")=="ready"){"Printer is not ready."}
                        slots=d.slots();printer=p;message=p.ip+"   ·   "+d.optString("name")+"   ·   …"+p.serial.takeLast(5)
                    }catch(e:Exception){message=e.message?:"No reply"}
                }
            }
            if(printer!=null){
                TextButton(onClick={
                    clear=false
                    ids.indices.forEach{ids[it]=0}
                    for((i,tool) in plate.tools.withIndex()){
                        val match=slots.singleOrNull{it.optString("materialName").equals(tool.material,true)&&
                            sameColor(it.optString("materialColor"),tool.color)}
                        if(match!=null && match.optInt("slotId") !in ids)ids[i]=match.optInt("slotId")
                    }
                }){Text("Match exact colors")}
                for((i,tool) in plate.tools.withIndex()){
                    Text("Choose spool for "+tool.material+" "+tool.color)
                    for(s in slots.filter{it.optString("materialName").equals(tool.material,true)}){
                        val id=s.getInt("slotId")
                        FilterChip(selected=ids[i]==id,enabled=ids[i]==id || id !in ids,onClick={ids[i]=if(ids[i]==id)0 else id;clear=false},label={Text("Slot "+id+" · "+s.optString("materialColor"))})
                    }
                }
                for(id in ids.filter{it>0}){
                    val active=slots.first{it.optInt("slotId")==id}
                    val backups=slots.filter{it.optInt("slotId") !in ids && matchesSpool(active,it)}
                    if(backups.isNotEmpty())Hint("Slot "+id+" backup matches   "+backups.joinToString{it.optString("slotId")})
                }
                Row(verticalAlignment=Alignment.CenterVertically){Checkbox(level,{level=it});Text("Level before printing")}
                Row(verticalAlignment=Alignment.CenterVertically){Checkbox(lapse,{lapse=it});Text("Time-lapse if supported")}
                Row(verticalAlignment=Alignment.CenterVertically){Checkbox(clear,{clear=it});Text("Bed clear, nozzle and spool mapping checked")}
                if(0 !in ids &&clear){
                    Action("Send & print"){pending=true}
                    Secondary("Upload without starting"){pending=false}
                }
            }
        }
        Hint(message)
        pending?.let{start->
            AlertDialog(onDismissRequest={pending=null},title={Text(if(start)"Start this print?" else "Upload only?")},text={Text(plate.file.name+"\n"+message+"\nSlots "+ids.joinToString()+(if(start)"\nLeveling "+(if(level)"on" else "off")+" · Time-lapse "+(if(lapse)"on" else "off") else ""))},
                dismissButton={TextButton(onClick={pending=null}){Text("Back")}},confirmButton={TextButton(onClick={
                    pending=null
                    if(!Routes.transferring){
                        Routes.transferring=true
                        val p=printer!!;val mapping=ids.toList()
                        Routes.transferScope.launch{
                            try{
                                withContext(Dispatchers.IO){p.send(plate,slots,mapping,start,level,lapse)}
                                accepted=true
                                runCatching { recordTransfer(ctx.applicationContext,plate,index,start) }
                                Routes.note="Printer accepted the transfer. Check its screen.";message=Routes.note
                            }catch(e:Exception){message=(e.message?:"Transfer interrupted")+". Check the printer before retrying.";Routes.note=message}
                            finally{Routes.transferring=false}
                        }
                    }
                }){Text("Confirm")}})
        }
        if(Routes.transferring)Text("Transferring… keep the app open.")
    }
}
@Composable private fun Camera(p:Printer){
    var frame by remember(p){mutableStateOf<android.graphics.Bitmap?>(null)}
    var problem by remember(p){mutableStateOf("")}
    val lifecycle=androidx.lifecycle.compose.LocalLifecycleOwner.current
    LaunchedEffect(lifecycle,p){
        lifecycle.lifecycle.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED) {
            try{
                withContext(Dispatchers.IO){
                    p.valid()
                    val url=java.net.URL("http://"+p.ip+":8080/?action=stream")
                    val c=url.openConnection(java.net.Proxy.NO_PROXY) as java.net.HttpURLConnection
                    try{
                        c.instanceFollowRedirects=false;c.connectTimeout=4000;c.readTimeout=4500
                        c.inputStream.buffered(65536).use{input->
                            val buf=java.io.ByteArrayOutputStream()
                            var last=0;var start=false;var mark=android.os.SystemClock.elapsedRealtime()
                            while(isActive){
                                val x=input.read()
                                if(x<0)error("Stream ended")
                                if(last==255&&x==216){buf.reset();buf.write(255);start=true}
                                if(start)buf.write(x)
                                if(start&&last==255&&x==217){
                                    val bytes=buf.toByteArray()
                                    val info=BitmapFactory.Options().apply{inJustDecodeBounds=true}
                                    BitmapFactory.decodeByteArray(bytes,0,bytes.size,info)
                                    if(info.outWidth in 1..4096 && info.outHeight in 1..2160){
                                        val bmp=BitmapFactory.decodeByteArray(bytes,0,bytes.size,BitmapFactory.Options().apply{inSampleSize=if(info.outWidth>1200)2 else 1})
                                        withContext(Dispatchers.Main){frame=bmp;problem=""}
                                        delay(115)
                                    }
                                    mark=android.os.SystemClock.elapsedRealtime()
                                    start=false
                                }
                                check(buf.size()<5000000&&android.os.SystemClock.elapsedRealtime()-mark<8500)
                                last=x
                            }
                        }
                    }finally{c.disconnect()}
                }
            }catch(e:CancellationException){throw e}
            catch(e:Exception){problem="No camera feed. Check that the AD5X camera is enabled."}
        }
    }
    if(problem.isNotBlank())Hint(problem)
    else frame?.let{Image(it.asImageBitmap(),"Live printer camera",Modifier.fillMaxWidth())}?:Hint("Connecting to camera…")
}


private fun sameColor(a:String,b:String):Boolean {
    val x=a.trim().removePrefix("#")
    val y=b.trim().removePrefix("#")
    return x.matches(Regex("[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?")) && x.equals(y,true)
}
private fun matchesSpool(a:JSONObject,b:JSONObject)=a.optString("materialName").isNotBlank() &&
    a.optString("materialName").equals(b.optString("materialName"),true) &&
    sameColor(a.optString("materialColor"),b.optString("materialColor"))

@Composable private fun SlotStatus(d:JSONObject){
    val station=d.optJSONObject("matlStationInfo")?:d.optJSONObject("MatlStationInfo")?:return
    val list=station.optJSONArray("slotInfos")?:station.optJSONArray("SlotInfos")?:return
    for(id in 1..4){
        val slot=(0 until list.length()).mapNotNull{list.optJSONObject(it)}.find{it.optInt("slotId")==id}
        val state=when {
            slot==null->"Unknown"
            station.optInt("currentLoadSlot")==id->"Changing"
            slot.optString("hasFilament") in listOf("false","0")->"Empty"
            slot.optString("hasFilament") !in listOf("true","1")->"Unknown"
            station.optInt("currentSlot")!=id->"Available"
            d.optString("hasRightFilament") !in listOf("true","1")->"Selected"
            d.optString("status")=="printing"->"In use"
            else->"Loaded"
        }
        val color=slot?.optString("materialColor").orEmpty()
        Row(verticalAlignment=Alignment.CenterVertically){
            if(sameColor(color,color)){
                val swatch=androidx.compose.ui.graphics.Color(android.graphics.Color.parseColor("#"+color.trim().removePrefix("#").take(6)))
                Box(Modifier.size(14.dp).background(swatch).border(1.dp,subtle))
                Spacer(Modifier.width(8.dp))
            }
            Hint("Slot "+id+" · "+state+(if(state=="Empty" || slot==null)"" else "   "+slot.optString("materialName")+" "+color))
        }
    }
}
