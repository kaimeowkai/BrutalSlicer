package brutal

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.orcaport.mobile.AppState
import org.orcaport.mobile.engine.Native
import org.orcaport.mobile.engine.jobj
import org.orcaport.mobile.ui.OrcaIcon
import org.orcaport.mobile.ui.runSpeedDial

/** Compact command surface for Prepare. All actions share the native editor's project and undo history. */
@Composable
fun PhoneTools(app: AppState, sidebar: () -> Unit) {
    var menu by remember { mutableStateOf("") }
    var details by remember { mutableStateOf(false) }
    val selected = (app.project.optJSONArray("selection")?.length() ?: 0) > 0
    val info = app.project.optJSONObject("object_info")
    var assembly by remember { mutableStateOf(false) }
    LaunchedEffect(app.project) { app.call("assemble.available") { assembly = it == true } }
    @Composable fun item(name: String, enabled: Boolean = true, icon: String = "", active: Boolean = false, action: () -> Unit) {
        DropdownMenuItem(
            text = { Text(name, fontSize=15.sp, fontWeight=if(active) FontWeight.Bold else FontWeight.Normal) },
            enabled = enabled,
            leadingIcon = if(icon.isEmpty()) null else ({ OrcaIcon(icon,21.dp,tint=if(active) orange else subtle,alpha=if(enabled) 1f else .4f) }),
            trailingIcon = if(active) ({ Icon(Icons.Rounded.Check, null, tint=orange) }) else null,
            onClick = { menu=""; action() }
        )
    }
    @Composable fun tool(name: String, icon: String, enabled: Boolean = selected) {
        item(name, enabled, icon, app.gizmo == name) { app.gizmo = if(app.gizmo==name) null else name }
    }
    @Composable fun RowScope.group(name: String, content: @Composable () -> Unit) {
        val open=menu==name
        Box(Modifier.weight(1f)) {
            Row(Modifier.fillMaxWidth().height(46.dp).clickable { menu=name },
                verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.Center) {
                Text(name, color=if(open) orange else Color.White, fontWeight=FontWeight.Medium, fontSize=14.sp,maxLines=1)
                Icon(Icons.Rounded.ArrowDropDown,null,tint=if(open) orange else subtle,modifier=Modifier.size(17.dp))
            }
            MaterialTheme(colorScheme=darkColorScheme(primary=orange,surface=panel,surfaceContainer=panel,onSurface=Color.White)) {
                DropdownMenu(expanded=open,onDismissRequest={menu=""},modifier=Modifier.widthIn(min=192.dp,max=300.dp).heightIn(max=androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp.dp * .78f)) { content() }
            }
        }
    }
    Row(Modifier.fillMaxWidth().background(Color(0xff282d35)),verticalAlignment=Alignment.CenterVertically) {
        IconButton(onClick=sidebar) { Icon(Icons.Rounded.Tune,"Printer and object settings", tint=orange) }
        group("Add") {
            item("Open model",icon="toolbar_open") { app.openImporter() }
            item("New plate",icon="toolbar_add_plate") { app.projectCall("plate.add") }
            HorizontalDivider()
            for(shape in listOf("Cube","Cylinder","Sphere","Cone","Disc","Torus")) {
                item(shape,icon="menu_obj_"+shape.lowercase()) { app.runSpeedDial("add_primitive_"+shape.lowercase(),"") }
            }
            tool("Text shape","toolbar_text",true)
            item("SVG",icon="menu_obj_svg") { app.runSpeedDial("add_primitive_svg","") }
        }
        group("Edit") {
            if(!selected)Text("Select a model to edit",Modifier.padding(horizontal=14.dp,vertical=8.dp),fontSize=13.sp,color=subtle)
            tool("Move","toolbar_move")
            tool("Rotate","toolbar_rotate")
            item("Size",selected,"toolbar_scale"){app.transformMode("Size")}
            item("Scale",selected,"toolbar_scale"){app.transformMode("Scale")}
            item("Add threads"){app.threadDialog=true}
            tool("Lay on face","toolbar_flatten")
            HorizontalDivider()
            item("Select multiple",active=app.multiSelect) { app.multiSelect=!app.multiSelect }
            item("Add instance",selected,"instance_add") { app.runSpeedDial("obj_instances_up","") }
            item("Remove instance",selected,"instance_remove") { app.runSpeedDial("obj_instances_down","") }
            item("Split to objects",selected,"split_objects") { app.runSpeedDial("obj_split_objects","") }
            item("Split to parts",selected,"split_parts") { app.runSpeedDial("obj_split_parts","") }
        }
        group("Tools") {
            item("Add threads"){app.threadDialog=true}
            item("Auto orient",app.hasObjects,"toolbar_orient") { app.projectCall("orient") }
            item("Arrange all",app.hasObjects,"toolbar_arrange") { app.projectCall("arrange") }
            tool("Measure","toolbar_measure",true)
            tool("Cut","toolbar_cut")
            tool("Mesh boolean","toolbar_meshboolean")
            tool("Variable layer height","toolbar_variable_layer_height")
            tool("Brim ears","toolbar_brimears")
            HorizontalDivider()
            tool("Support painting","toolbar_support")
            tool("Seam painting","toolbar_seam")
            tool("Color painting","mmu_segmentation")
            tool("Fuzzy skin painting","toolbar_fuzzy_skin_paint")
            tool("Texture displacement","toolbar_texture_displacement")
            tool("Assemble","toolbar_assembly")
        }
        group("View") {
            item("Fit plate") { Native.vpZoomTo("plate");app.redraw() }
            item("Fit selection",selected) { Native.vpZoomTo("selection");app.redraw() }
            item("Object details",info!=null) { details=true }
            HorizontalDivider()
            for(direction in listOf("Isometric","Top","Front","Right","Rear","Left","Bottom")) {
                item(direction) { app.runSpeedDial(if(direction=="Isometric") "view_default" else "view_"+direction.lowercase(),"") }
            }
            item("Assembly view",assembly,"toolbar_assemble") { app.setAssembleView(true) }
        }
    }
    if(details && info!=null) {
        AlertDialog(onDismissRequest={details=false}, title={Text("Object details")},
            text={Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(info.optString("text").trim())
                if(info.optString("errors").isNotBlank())Text(info.optString("errors"),color=MaterialTheme.colorScheme.error)
            }},confirmButton={TextButton(onClick={details=false}){Text("Done")}})
    }
}
