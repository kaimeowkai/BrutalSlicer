package brutal

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.*
import org.json.*
import org.orcaport.mobile.AppState
import org.orcaport.mobile.engine.jobj
import java.io.File
import java.util.Locale

fun canReplaceCylinder(obj:JSONObject?):Boolean {
    obj ?: return false
    val name=obj.optString("name")
    return (name.equals("Cylinder",true) || name.equals("Disc",true) || name.startsWith("BSthread_")) &&
        obj.optJSONArray("volumes")?.length()==1 && obj.optJSONArray("instances")?.length()==1 &&
        listOf("sinking","cut","supports_painted","seam_painted","mm_painted","fuzzy_painted","variable_layer_height").none{obj.optBoolean(it)}
}

private fun Double.mm()=String.format(Locale.US,"%.4f",this).trimEnd('0').trimEnd('.')
private fun String.number()=trim().replace(',','.').toDoubleOrNull() ?: Double.NaN
private val kinds=listOf("Post","Hex nut","Round nut")
private fun ThreadSpec.filename()=listOf("BSthread",kinds.indexOf(kind),diameter.mm(),pitch.mm(),gap.mm(),if(left)"L" else "R",outside.mm()).joinToString("_")+".stl"

@Composable fun ThreadDialog(app:AppState) {
    val original=remember{app.project}
    val obj=selectedObject(original)
    val eligible=canReplaceCylinder(obj)
    val last=obj?.optString("name").orEmpty().removeSuffix(".stl").split("_").takeIf{eligible && it.size==7 && it.first()=="BSthread"}
    val oldKind=kinds.getOrNull(last?.get(1)?.toIntOrNull()?:-1) ?: "Post"
    var diameter by remember{mutableStateOf(last?.get(2)?:"10")}
    var height by remember{mutableStateOf("12")}
    var pitch by remember{mutableStateOf(last?.get(3)?:"1.5")}
    var clearance by remember{mutableStateOf(last?.get(4)?:"0.1")}
    var left by remember{mutableStateOf(last?.get(5)=="L")}
    var outside by remember{mutableStateOf(last?.get(6)?:"17")}
    var kind by remember{mutableStateOf(oldKind)}
    var factors by remember{mutableStateOf<DoubleArray?>(null)}
    var message by remember{mutableStateOf("")}
    var loaded by remember{mutableStateOf(!eligible)}
    var arrange by remember{mutableStateOf(false)}
    var busy by remember{mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    fun close(){if(!busy)app.threadDialog=false}
    LaunchedEffect(Unit){
        if(eligible)try {
            val detail=app.engine.obj("gizmo.info",jobj("coords" to "object"))
            if(detail.optBoolean("single") && !detail.optBoolean("part")){
                val dims=detail.getJSONArray("size")
                if(last==null){
                    diameter=dims.getDouble(0).mm()
                    outside=(diameter.number()*1.7).mm()
                    pitch=when{diameter.number()<=4->"0.5";diameter.number()<=6->"1";diameter.number()<=8->"1.25";diameter.number()<=12->"1.5";else->"2"}
                }
                height=dims.getDouble(2).mm()
                val scale=detail.getJSONArray("scale")
                factors=DoubleArray(3){scale.getDouble(it)/100.0}
            }
        }catch(e:Exception){message=e.message.orEmpty()}finally{loaded=true}
    }
    fun commit(replace:Boolean){
        if(!loaded || busy)return
        val spec=ThreadSpec(diameter.number(),height.number(),pitch.number(),clearance.number(),left,kind,outside.number())
        val scale=if(replace)factors?:return else doubleArrayOf(1.0,1.0,1.0)
        busy=true
        scope.launch {
            try{
                spec.checkSize()
                val path=withContext(Dispatchers.Default){
                    val dir=File(requireNotNull(app.appContext).cacheDir,"threads/"+java.util.UUID.randomUUID())
                    check(dir.mkdirs())
                    File(dir,spec.filename()).also{spec.save(it,scale)}
                }
                check(!app.slicing && app.progress==null && app.project===original){"Selection changed. Reopen Threads and try again."}
                val next=if(replace)app.engine.obj("object.replace",jobj("path" to path.absolutePath))
                else app.engine.obj("project.load",jobj("paths" to JSONArray().put(path.absolutePath),
                    "names" to JSONArray().put(path.name),"new_project" to false))
                if(!next.optBoolean("canceled")){
                    app.project=next
                    app.sliceResults.clear()
                    app.gizmo=null
                    app.redraw()
                    if(!replace && arrange)app.projectCall("arrange")
                    else if(!replace && original.optJSONArray("objects")?.length()!=0)
                        app.toast="Check spacing before slicing. Use Tools → Arrange all."
                    app.threadDialog=false
                }
            }catch(e:Exception){message=e.message?:"Unable to generate thread."}finally{busy=false}
        }
    }
    @Composable fun RowScope.input(label:String,value:String,change:(String)->Unit){
        OutlinedTextField(value,change,Modifier.weight(1f),label={Text(label,fontSize=12.sp)},singleLine=true,
            keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal))
    }
    val update=factors!=null && kind==oldKind
    AlertDialog(onDismissRequest={close()},title={Text("Threads  ·  mm")},text={
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(5.dp)){
                for(k in kinds)FilterChip(kind==k,{kind=k},{Text(k)})
            }
            if(!loaded)LinearProgressIndicator()
            else {
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    input("Diameter",diameter){diameter=it}
                    input("Height",height){height=it}
                }
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    input("Pitch",pitch){pitch=it}
                    input("Radial gap",clearance){clearance=it}
                }
                if(kind!="Post")Row{input(if(kind=="Hex nut")"Across flats" else "Outside diameter",outside){outside=it}}
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    FilterChip(!left,{left=false},{Text("Right hand")})
                    FilterChip(left,{left=true},{Text("Left hand")})
                }
                if((original.optJSONArray("objects")?.length() ?: 0)>0)Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically){
                    Checkbox(arrange,{arrange=it});Text("Arrange all after Add new",fontSize=13.sp)
                }
                if(update)Text("Apply replaces the selected mesh. Use Undo to restore it.",fontSize=13.sp)
                Text("Use the same diameter, pitch and hand on both parts. The two radial gaps add together.",fontSize=13.sp)
                if(message.isNotBlank())Text(message,color=MaterialTheme.colorScheme.error)
            }
        }
    },dismissButton={TextButton(onClick={close()},enabled=!busy){Text("Cancel")}},confirmButton={
        Row{
            TextButton(onClick={commit(false)},enabled=loaded && !busy){Text("Add new")}
            if(update)Button(onClick={commit(true)},enabled=!busy){Text("Apply")}
        }
    })
}
