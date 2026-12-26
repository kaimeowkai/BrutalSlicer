package brutal

import android.content.Context
import android.net.Uri
import androidx.compose.runtime.*
import kotlinx.coroutines.*
import org.json.*
import java.io.File
import java.util.UUID
import org.orcaport.mobile.AppState
import org.orcaport.mobile.MainTab
import org.orcaport.mobile.engine.*

object Routes {
    var transferring by mutableStateOf(false)
    val transferScope=CoroutineScope(SupervisorJob()+Dispatchers.Main)
    var page by mutableIntStateOf(0)
    var pending by mutableStateOf<Uri?>(null)
    var note by mutableStateOf("")
    var refresh by mutableIntStateOf(0)
    fun go(to:Int) { page=to; refresh++ }
}

suspend fun configurePrinter(engine:Engine) {
    engine.call("guide.open")
    suspend fun guide(command:String,data:Any=JSONObject()) = engine.obj("guide.message",
        jobj("message" to jobj("command" to command,"data" to data).toString()))
    guide("save_userguide_models",JSONArray().put(jobj("model" to "Flashforge AD5X")))
    guide("save_stealth_mode",jobj("action" to "yes"))
    check(guide("user_guide_finish").optString("close")=="ok") { "Printer profiles could not be installed." }
    for((kind,name) in listOf("printer" to "Flashforge AD5X 0.4 nozzle",
            "print" to "0.20mm Standard @FF AD5X","filament" to "Generic PLA @Flashforge")){
        val state=engine.obj("presets.select",jobj("type" to kind,"name" to name))
        check(state.getJSONObject(kind).optString("name")==name) { "Could not load "+name }
    }
}

fun queue(ctx:Context)=File(ctx.filesDir,"Plates").apply { mkdirs() }
fun enqueue(app:AppState,ctx:Context) {
    if(app.progress!=null || app.slicing || !app.canExport)return
    app.scope.launch {
        app.progress="Saving sliced plate…"
        val name=app.project.optString("project").replace(Regex("[^A-Za-z0-9_-]"),"_").take(45).ifBlank{"Plate"}
        val destination=File(queue(ctx),name+"_"+UUID.randomUUID().toString().take(8)+".gcode.3mf")
        val temp=File(ctx.cacheDir,destination.name)
        try {
            app.engine.call("project.export_sliced",jobj("plate" to app.project.optInt("current_plate"),
                "path" to temp.absolutePath,"name" to destination.name))
            withContext(Dispatchers.IO){
                readPlate(temp)
                check(temp.renameTo(destination)){"Could not save the plate."}
            }
            Routes.note="Plate saved on this phone"
            Routes.go(1)
        }catch(e:Exception){app.toast=e.message ?: "Export failed"}
        finally{app.progress=null}
    }
}

