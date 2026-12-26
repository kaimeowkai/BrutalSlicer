package brutal

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.*
import kotlinx.coroutines.launch
import org.json.JSONObject
import org.orcaport.mobile.*
import org.orcaport.mobile.engine.jobj

@Composable fun QuickSettings(app:AppState){
    if (app.tab==MainTab.Prepare && !app.assembleView && (app.project.optJSONArray("selection")?.length() ?: 0)>0 &&
        app.gizmo in listOf(null,"Scale","Rotate","Move") && !(org.orcaport.mobile.ui.isCompact() && app.sidebarCollapsed==false)){
        SelectionTools(app)
        return
    }
    if (app.tab==MainTab.Preview) {
        var options by remember { mutableStateOf(false) }
        Row(Modifier.fillMaxWidth().height(44.dp).background(Color(0xff191c21)),
            verticalAlignment=Alignment.CenterVertically, horizontalArrangement=Arrangement.SpaceBetween) {
            org.orcaport.mobile.prepare.SectionViewButton(app)
            LayerTools(app)
            Box {
                TextButton(onClick={options=true}) { Text("View ▾",color=Color.White) }
                org.orcaport.mobile.prepare.CanvasMenu(app,true,options){options=false}
            }
            if(app.viewOptions.optBoolean("show_canvas_zoom_button",true)){
                TextButton(onClick={org.orcaport.mobile.engine.Native.vpZoomTo("plate");app.redraw()}){Text("Fit",color=Color.White)}
            }
            TextButton(onClick={app.tab=MainTab.Prepare}){Text("Edit",color=orange)}
        }
        return
    }
    val scope=rememberCoroutineScope()
    var values by remember{mutableStateOf<JSONObject?>(null)}
    var busy by remember{mutableStateOf(false)}
    LaunchedEffect(app.presets,app.editing,app.progress,app.tab) {
        if(app.editing==null && app.progress==null && !app.slicing)
            runCatching{app.engine.obj("config.get",jobj("type" to "print")).getJSONObject("values")}.onSuccess{values=it}
    }
    val v=values
    val ok=!busy && !app.slicing && app.progress==null && v!=null
    val trees=v?.optString("support_type")?.startsWith("tree")==true
    Row(Modifier.fillMaxWidth().background(Color(0xff1d2127)).height(42.dp).padding(horizontal=10.dp),verticalAlignment=Alignment.CenterVertically){
        Checkbox(v?.optString("enable_support")=="1",enabled=ok,onCheckedChange={on->
            busy=true
            scope.launch {
                try{
                    values=app.engine.obj("config.set",jobj("type" to "print","key" to "enable_support","value" to if(on)"1" else "0")).getJSONObject("values")
                    app.sliceResults.clear()
                    app.tab=MainTab.Prepare
                    app.redraw()
                }catch(e:Exception){app.toast=e.message}finally{busy=false}
            }
        })
        Text(if(trees)"Tree supports" else "Supports",color=Color.White,fontSize=13.sp)
        Spacer(Modifier.weight(1f))
        Text(app.presets.optJSONArray("filaments")?.optJSONObject(0)?.optString("type").orEmpty(),color=subtle,fontSize=12.sp)
        TextButton(enabled=ok,onClick={app.editing="print"}){
            Text((v?.optString("layer_height")?:"")+" mm  •  Edit",color=orange,fontSize=13.sp)
        }
    }
}

