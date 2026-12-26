package brutal

import android.content.Context
import android.os.Bundle
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.compose.*
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import org.orcaport.mobile.*
import org.orcaport.mobile.R
import org.orcaport.mobile.ui.OrcaTheme
import org.orcaport.mobile.ui.MainScreen

class MainActivity:ComponentActivity(){
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(statusBarStyle=androidx.activity.SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        val app=(application as OrcaApp).state
        setContent { Dashboard(app,this) }
    }
}
val base=Color(0xff101216)
val panel=Color(0xff1c2027)
val subtle=Color(0xffaab3c2)
val orange=Color(0xffff884a)
val ice=Color(0xff6cd7ff)
val accent @Composable get()=MaterialTheme.colorScheme.primary
val corners=RoundedCornerShape(20.dp)
@Composable fun Label(value:String) = Text(value,color=accent,fontFamily=FontFamily.Monospace,fontSize=12.sp,letterSpacing=1.5.sp,fontWeight=FontWeight.Bold)
@Composable fun Head(value:String)=Text(value,fontWeight=FontWeight.Bold,fontSize=28.sp,lineHeight=33.sp,letterSpacing=(-0.7).sp)
@Composable fun Hint(value:String)=Text(value,color=subtle,fontSize=14.sp,lineHeight=21.sp)
@Composable fun Panel(content:@Composable ColumnScope.()->Unit){
    Column(Modifier.fillMaxWidth().background(panel,corners).padding(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp),content=content)
}
@Composable fun Action(title:String,on:Boolean=true,click:()->Unit){
    Button(onClick=click,enabled=on,modifier=Modifier.fillMaxWidth().heightIn(min=52.dp),shape=RoundedCornerShape(14.dp)){
        Text(title,fontWeight=FontWeight.Bold,fontSize=16.sp)
    }
}
@Composable fun Secondary(title:String,click:()->Unit){
    OutlinedButton(onClick=click,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),shape=RoundedCornerShape(14.dp)){Text(title)}
}

@Composable fun Dashboard(app:AppState,act:MainActivity){
    val prefs=remember{act.getSharedPreferences("brutal",0)}
    var setup by remember{mutableIntStateOf(if(prefs.getBoolean("intro",false)) -1 else 0)}
    var tone by remember{mutableIntStateOf(prefs.getInt("tone",0))}
    val colors=listOf(orange,ice,Color(0xffa0df88),Color(0xffccabff))
    val tab=Routes.page
    fun studio(uri:Uri?=null){
        Routes.pending=uri
        if(app.tab==MainTab.Device||app.tab==MainTab.Home||uri!=null)app.tab=MainTab.Prepare
        Routes.go(4)
        if(!app.starting && !app.ready){
            app.starting=true
            app.start(act.applicationContext)
        }
    }
    val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->if(uri!=null)studio(uri)}
    if(tab==4){
        BackHandler { Routes.go(0) }
        OrcaTheme {
            // Consume cutout and system bars at the shared frame, including side navigation.
            Box(Modifier.fillMaxSize().background(panel).safeDrawingPadding()) {
                MainScreen(app,act)
            }
            LaunchedEffect(app.ready,Routes.pending){
                if(app.ready){
                    app.call("app.appearance",org.json.JSONObject().put("dark",true)){app.redraw()}
                    val uri=Routes.pending
                    if(uri!=null){ Routes.pending=null;app.importUris(act,listOf(uri)) }
                }
            }
        }
        return
    }
    MaterialTheme(colorScheme=darkColorScheme(primary=colors[tone],onPrimary=base,background=base,surface=panel,onBackground=Color.White,onSurface=Color.White)){
        Surface(color=base,modifier=Modifier.fillMaxSize()){
            val names=listOf("Studio","Queue","Printers","Settings")
            val icons=listOf(Icons.Rounded.Layers,Icons.Rounded.ViewList,Icons.Rounded.Print,Icons.Rounded.Tune)
            BackHandler(enabled=tab!=0||setup>0){if(setup>0)setup-- else Routes.go(0)}
            fun finish(pair:Boolean){
                prefs.edit().putBoolean("intro",true).apply();setup=-1;Routes.go(if(pair)2 else 0)
            }
            Column(Modifier.fillMaxSize().safeDrawingPadding()){
                Row(Modifier.padding(horizontal=16.dp,vertical=10.dp).fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                    Image(painterResource(R.drawable.mark),null,Modifier.size(40.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("BRUTAL",fontSize=18.sp,fontWeight=FontWeight.Black)
                    Text(" SLICER",fontSize=18.sp,color=subtle)
                    Spacer(Modifier.weight(1f))
                    if(setup>=0)TextButton(onClick={finish(false)}){Text("Skip")}
                    else IconButton(onClick={setup=0}){Icon(Icons.Rounded.HelpOutline,"Setup guide",tint=subtle)}
                }
                HorizontalDivider(color=Color(0xff292c34))
                key(tab,setup){
                    Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
                        if(setup>=0)Guide(setup,{setup++},::finish)
                        else{
                            if(Routes.note.isNotEmpty()){
                                Text(Routes.note,Modifier.fillMaxWidth().background(accent.copy(alpha=.12f),corners).clickable{Routes.note=""}.padding(15.dp),color=accent)
                                LaunchedEffect(Routes.note){delay(6500);Routes.note=""}
                            }
                            when(tab){
                                0->{
                                    val lan=act.getSharedPreferences("lan",0)
                                    val slot=lan.getInt("picked",0)
                                    val configured=lan.contains("p"+slot)
                                    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                                        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(6.dp)){
                                            Head(if(app.hasObjects)"Current plate" else "New plate")
                                            Hint(if(app.hasObjects)app.project.optString("project").ifBlank{"Untitled"} else "STL, 3MF, OBJ, STEP and more")
                                        }
                                        Image(painterResource(R.drawable.printer),"AD5X",Modifier.size(104.dp))
                                    }
                                    Action("Open model"){picker.launch(arrayOf("*/*"))}
                                    Secondary(if(app.hasObjects)"Resume plate" else "Open 3D editor"){studio()}
                                    HorizontalDivider(color=panel)
                                    Text("Print profile",fontWeight=FontWeight.Bold,fontSize=19.sp)
                                    Row(Modifier.fillMaxWidth().clickable{studio();app.editing="print"}.padding(vertical=8.dp),verticalAlignment=Alignment.CenterVertically){
                                        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(6.dp)){
                                            Text(app.presets.optJSONObject("printer")?.optString("name")?:"Flashforge AD5X · 0.4 mm",fontWeight=FontWeight.Medium)
                                            Hint(app.presets.optJSONObject("print")?.optString("name")?:"PLA · 0.20 mm · 15% grid")
                                        }
                                        Icon(Icons.Rounded.Tune,"Edit print settings",tint=accent)
                                    }
                                    HorizontalDivider(color=panel)
                                    Row(Modifier.fillMaxWidth().clickable{Routes.go(2)}.padding(vertical=10.dp),verticalAlignment=Alignment.CenterVertically){
                                        Icon(Icons.Rounded.Print,null,tint=subtle)
                                        Spacer(Modifier.width(12.dp))
                                        Text(if(configured)"AD5X 0${slot+1} · Printer status" else "Connect an AD5X",Modifier.weight(1f))
                                        Icon(Icons.Rounded.ChevronRight,null,tint=subtle)
                                    }
                                }
                                1->QueuePage()
                                2->Printers()
                                3->{
                                    Head("Settings")
                                    Panel{
                                        Label("DASHBOARD ACCENT")
                                        Row(horizontalArrangement=Arrangement.spacedBy(12.dp)){
                                            colors.forEachIndexed{i,c->
                                                IconButton(onClick={tone=i;prefs.edit().putInt("tone",i).apply()},modifier=Modifier.background(c,RoundedCornerShape(24.dp))){
                                                    Icon(if(tone==i)Icons.Rounded.Check else Icons.Rounded.Circle,"Accent "+(i+1),tint=if(tone==i)base else c)
                                                }
                                            }
                                        }
                                        Secondary("Replay setup"){setup=0}
                                    }
                                    Panel{
                                        Label("NATIVE PREVIEW")
                                        Text("Brutal Slicer "+BuildConfig.VERSION_NAME,fontWeight=FontWeight.Bold)
                                        Hint(android.os.Build.MODEL+" · Android "+android.os.Build.VERSION.RELEASE+"\n"+android.os.Build.SUPPORTED_ABIS.first()+" · OpenGL ES 3")
                                        Hint("The editor and slicing core are adapted from OrcaSlicer for Android 0.2.16 and OrcaSlicer. Distributed under GNU AGPL v3.")
                                        var license by remember{mutableStateOf(false)}
                                        TextButton(onClick={license=!license}){Text("License & sources")}
                                        if(license){
                                            SelectionContainerText("github.com/LucasCoraca/orcaslicer-android/releases/tag/v0.2.16-preview\n"+act.assets.open("LICENSE.txt").bufferedReader().use{it.readText()})
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                if(setup<0)NavigationBar(containerColor=panel,windowInsets=WindowInsets(0,0,0,0)){
                    names.forEachIndexed{i,n->
                        NavigationBarItem(selected=tab==i,onClick={Routes.go(i)},icon={Icon(icons[i],null)},label={Text(n)},colors=NavigationBarItemDefaults.colors(selectedIconColor=accent,indicatorColor=accent.copy(alpha=.14f),selectedTextColor=accent))
                    }
                }
            }
        }
    }
}
@Composable private fun SelectionContainerText(s:String){androidx.compose.foundation.text.selection.SelectionContainer{Hint(s)}}
@Composable fun Grid(){
    val color=accent.copy(alpha=.12f)
    Canvas(Modifier.fillMaxWidth().height(150.dp)){
        for(i in 1..14) {
            val y=size.height*i/14
            drawLine(color,Offset(0f,y),Offset(size.width,y))
            val x=size.width*i/14
            drawLine(color,Offset(x,0f),Offset(x,size.height))
        }
    }
}
@Composable fun Guide(step:Int,next:()->Unit,finish:(Boolean)->Unit){
    val steps=listOf(
        "Slice on your phone" to "Prepare a model, inspect its layers and save it offline. Connecting a printer is optional.",
        "Enable LAN Only" to "Connect the phone and AD5X to the same Wi-Fi. When the printer is idle, open Settings → Network → Network Mode → LAN Only on its screen. Cloud access pauses in this mode.",
        "Pair your printer" to "In Printers, tap Find printers. Select your AD5X or enter its IP address and serial manually. Type the separate Printer ID from LAN Only exactly as shown, then tap Test & save.",
        "Check the plate" to "Open your model and check the nozzle and filament. Tap Slice plate, review supports and the front prime line in Preview, then add it to the queue. Confirm the spool mapping and clear bed before sending."
    )
    Label("SETUP    /    0"+(step+1)+" OF 04")
    Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){repeat(4){
        Spacer(Modifier.weight(1f).height(4.dp).background(if(it<=step)accent else panel,corners))
    }}
    Box(Modifier.fillMaxWidth().background(panel,corners),contentAlignment=Alignment.Center){
        Grid()
        Image(painterResource(R.drawable.printer),null,Modifier.height(184.dp).padding(12.dp))
    }
    Head(steps[step].first)
    Text(steps[step].second,color=Color(0xffc7cfd9),fontSize=16.sp,lineHeight=24.sp)
    if(step==3){
        Action("Pair an AD5X"){finish(true)}
        Secondary("Continue offline"){finish(false)}
    }else Action(if(step==0)"Get started" else "Next"){next()}
}

