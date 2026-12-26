package brutal

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import org.json.*
import org.orcaport.mobile.AppState
import org.orcaport.mobile.engine.jobj

fun selectedObject(p:JSONObject):JSONObject? {
    val sel=p.optJSONArray("selection") ?: return null
    if(sel.length()!=1)return null
    val i=sel.optJSONObject(0)?.optInt("obj",-1) ?: return null
    return p.optJSONArray("objects")?.optJSONObject(i)
}
fun AppState.transformMode(mode:String) {
    if(mode=="Size" || mode=="Scale"){
        uniformScale=mode=="Scale"
        gizmoCoords="world"
        gizmo="Scale"
    }else gizmo=mode
}

// Run after the picker returns. Keep measurements, cuts, painting and multi-select independent.
fun pickShape(app:AppState,args:JSONObject){
    app.call("selection.set",args){r->
        if(r is JSONObject && r.has("objects")){
            app.project=r
            if(!app.assembleView && app.gizmo==null && !args.optBoolean("add") &&
                (r.optJSONArray("selection")?.length() ?: 0)>0) app.transformMode("Size")
            app.redraw()
        }
    }
}

@Composable fun SelectionTools(app:AppState){
    val focus=LocalFocusManager.current
    val active=if(app.gizmo=="Scale" && !app.uniformScale)"Size" else app.gizmo
    val threadable=canReplaceCylinder(selectedObject(app.project))
    Row(Modifier.fillMaxWidth().height(44.dp).background(Color(0xff1d2127)), verticalAlignment=Alignment.CenterVertically){
        for(mode in listOf("Size","Scale","Rotate","Move") + (if(threadable)listOf("Threads") else emptyList())){
            val on=active==mode
            Box(Modifier.weight(if(mode=="Threads")1.32f else 1f).fillMaxHeight()
                .background(if(on)Color(0xff4b3227) else Color.Transparent)
                .clickable {
                    focus.clearFocus()
                    when {
                        mode=="Threads" -> app.threadDialog=true
                        on -> app.gizmo=null
                        else -> app.transformMode(mode)
                    }
                },contentAlignment=Alignment.Center){
                Text(mode,color=if(on)orange else Color.White,fontWeight=FontWeight.Medium,
                    fontSize=if(threadable)12.sp else 14.sp,maxLines=1)
            }
        }
        Box(Modifier.width(45.dp).fillMaxHeight().clickable {
            focus.clearFocus();app.gizmo=null
            app.projectCall("selection.set",jobj("items" to JSONArray(),"add" to false))
        },contentAlignment=Alignment.Center){Text("Done",color=orange,fontSize=12.sp)}
    }
}

@Composable fun TransformInputs(app:AppState,mode:String,info:JSONObject,more:()->Unit){
    val linked=mode=="Scale" && app.uniformScale
    val field=when(mode){"Rotate"->"rotation";"Move"->"position";else->if(linked)"scale" else "size"}
    val unit=when(field){"rotation"->"°";"scale"->"%";else->"mm"}
    val local=mode=="Scale" && !linked
    val axes=if(local)listOf("Width","Depth","Height") else listOf("X","Y","Z")
    val group=if(mode=="Rotate")"Turn" else if(mode=="Move")"Position" else if(linked)"Linked" else "Size"
    val focus=LocalFocusManager.current
    Column(Modifier.fillMaxWidth().background(Color(0xff22272f),androidx.compose.foundation.shape.RoundedCornerShape(9.dp)).padding(horizontal=8.dp,vertical=4.dp)){
        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)){
            for(i in 0..2){
                val value=info.optJSONArray(field)?.optDouble(i,0.0)?:0.0
                Column(Modifier.weight(1f)){
                    Text(axes[i]+" "+unit,color=Color.White,fontSize=12.sp,maxLines=1)
                    key(value,field,i){
                        org.orcaport.mobile.ui.DeskInput(String.format(java.util.Locale.US,"%.2f",value),true,true,Modifier.fillMaxWidth()){raw->
                            val x=raw.trim().replace(',','.').toDoubleOrNull()
                            if(x==null || !x.isFinite() || kotlin.math.abs(x)>100000 || (mode=="Scale" && x<=0))
                                app.toast="Check the value for "+axes[i]
                            else if(kotlin.math.abs(x-value)>0.00001)
                                app.projectCall("gizmo.input",jobj("field" to field,"axis" to i,"value" to x,"coords" to "world","uniform" to linked))
                        }
                    }
                }
            }
            Column(Modifier.clickable{focus.clearFocus();more()}.padding(4.dp),horizontalAlignment=Alignment.CenterHorizontally){
                Text(group,color=subtle,fontSize=11.sp)
                Text("More",color=orange,fontSize=14.sp)
            }
        }
    }
}
