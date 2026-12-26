package brutal

import android.content.Context
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.*
import java.io.File
import java.text.DateFormat
import java.util.Date

// The queue is an index. Removing a job from the active view never removes the user's plate.
private fun Context.jobs()=getSharedPreferences("production",0)
fun recordTransfer(ctx:Context,plate:Plate,index:Int,start:Boolean){
    val db=ctx.jobs()
    val history=JSONArray(db.getString("history","[]"))
    val items=JSONArray().put(JSONObject().put("name",plate.file.name).put("sha",plate.hash)
        .put("printer",index+1).put("time",System.currentTimeMillis()).put("start",start))
    for(i in 0 until history.length()){
        val old=history.getJSONObject(i)
        if(old.getString("sha")!=plate.hash && items.length()<30)items.put(old)
    }
    db.edit().putString("history",items.toString()).putBoolean("sent."+plate.file.name,
        !db.getBoolean("star."+plate.file.name,false)).apply()
    Routes.refresh++
}

private fun Double.grams()="%.1f g".format(this)
private fun String.amount(fallback:Double)=replace(',','.').toDoubleOrNull()?.takeIf{it.isFinite() && it>=0}?:fallback
@Composable private fun RowScope.number(label:String,value:String,onEdit:(String)->Unit){
    OutlinedTextField(value,{if(it.length<=8 && it.all{c->c.isDigit() || c=='.' || c==','})onEdit(it)},
        modifier=Modifier.weight(1f),singleLine=true,label={Text(label)},keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal))
}
@Composable fun Production(files:List<File>,review:(File)->Unit){
    val ctx=LocalContext.current
    val db=remember{ctx.jobs()}
    val scope=rememberCoroutineScope()
    var revision by remember{mutableIntStateOf(0)}
    var query by remember{mutableStateOf("")}
    var filter by remember{mutableStateOf("All")}
    var sort by remember{mutableStateOf("Newest")}
    var plan by remember{mutableStateOf(false)}
    var problem by remember{mutableStateOf("")}
    var stats by remember(files){mutableStateOf<List<Plate>?>(null)}
    LaunchedEffect(files){
        stats=withContext(Dispatchers.IO){files.map{f->
            runCatching{readPlate(f,summaryOnly=true)}.getOrElse{Plate(f,"","",emptyList(),0,listOf("Cannot read metadata"),null,"")}
        }}
    }
    val rows=stats ?: run { LinearProgressIndicator();return }
    fun change(key:String,value:Boolean){db.edit().putBoolean(key,value).apply();revision++}
    fun field(key:String,default:String)=db.getString(key,default)?:default
    fun update(key:String,v:String){db.edit().putString(key,v).apply();revision++}
    fun starred(f:File)=db.getBoolean("star."+f.name,false)
    fun sent(f:File)=db.getBoolean("sent."+f.name,false)
    fun qty(p:Plate)=if(plan)field("qty."+p.file.name,"1").toIntOrNull()?.coerceIn(0,999)?:0 else 1
    fun weight(p:Plate)=p.tools.sumOf{it.grams}
    val r=revision
    val visible=remember(rows,query,filter,sort,r,Routes.refresh){
        val matching=rows.filter{p->!sent(p.file) && (filter!="Starred" || starred(p.file)) &&
            (filter!="Warnings" || p.issues.isNotEmpty()) &&
            (p.file.name+" "+p.machine+" "+p.nozzle+" "+p.tools.joinToString{"${it.material} ${it.color}"}+" "+p.issues.joinToString()).contains(query.trim(),true)}
        when(sort){
            "Oldest"->matching.reversed()
            "Name"->matching.sortedBy{it.file.name.lowercase()}
            "Time"->matching.sortedByDescending{it.seconds}
            "Weight"->matching.sortedByDescending{weight(it)}
            else->matching
        }
    }
    @Composable fun choices(opts:List<String>,active:String,set:(String)->Unit){
        Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
            opts.forEach{v->FilterChip(active==v,{set(v)},{Text(v)})}
        }
    }
    choices(listOf("All","Starred","Warnings","Sent"),filter){filter=it;problem=""}
    if(filter=="Sent"){
        val history=JSONArray(db.getString("history","[]"))
        if(history.length()==0) Hint("No transfers recorded yet.")
        for(i in 0 until history.length()){
            val h=history.getJSONObject(i)
            val name=h.getString("name")
            val f=files.find{it.name==name}
            Panel{
                Text(name)
                Hint("AD5X 0"+h.getInt("printer")+" · "+(if(h.getBoolean("start"))"Print" else "Upload")+" · "+DateFormat.getDateTimeInstance().format(Date(h.getLong("time"))))
                if(f==null)Hint("Original file unavailable")
                else if(!sent(f)) Hint("In queue")
                else Secondary("Restore to queue"){
                    scope.launch{
                        if(withContext(Dispatchers.IO){runCatching{f.digest()==h.getString("sha")}.getOrDefault(false)})
                            change("sent."+name,false)
                        else problem="File changed or missing. Import the current plate for review."
                    }
                }
            }
        }
        if(problem.isNotBlank())Hint(problem)
        return
    }
    if(files.isEmpty()){Hint("Slice a plate and choose Add to queue in the editor.");return}
    OutlinedTextField(query,{query=it},Modifier.fillMaxWidth(),label={Text("Search plates, colors or materials")},singleLine=true)
    choices(listOf("Newest","Oldest","Name","Time","Weight"),sort){sort=it}
    val grams=visible.sumOf{weight(it)*qty(it)}
    val mins=visible.sumOf{it.seconds.toLong()*qty(it)}/60
    Label("${visible.sumOf{qty(it)}} jobs    ·    ${mins/60} h ${mins%60} min    ·    "+grams.grams())
    Row(verticalAlignment=Alignment.CenterVertically){
        Switch(plan,{plan=it});Text("   Batch & stock")
    }
    if(plan){
        Hint("Quantities only affect planning. Review and send each job separately.")
        Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){
            number("Reserve %",field("reserve","10")){update("reserve",it)}
            number("Price / kg",field("price","")){update("price",it)}
        }
        val price=field("price","").amount(0.0)
        if(price>0)Hint("Estimated cost %.2f before reserve".format(grams*price/1000.0))
        val byStock=sortedMapOf<String,Double>()
        for(p in visible)if(qty(p)>0)for(tool in p.tools){
            val key=tool.material+" "+tool.color
            byStock[key]=byStock.getOrDefault(key,0.0)+tool.grams*qty(p)
        }
        for((stock,total) in byStock){
            val needed=total*(1+field("reserve","10").amount(0.0)/100)
            val avail=field("stock."+stock,"")
            Text(stock+" · "+needed.grams()+" needed")
            Row{number("Available grams",avail){update("stock."+stock,it)}}
            if(avail.isNotBlank())Hint(if(avail.amount(0.0)<needed)"Short by "+(needed-avail.amount(0.0)).grams() else "Enough on hand")
        }
    }
    Hint("Warnings filter uses file metadata. Review runs the full file checks.")
    for(p in visible)key(p.file.name){
        Panel{
            Text(p.file.name)
            Hint(p.machine+" · "+(p.seconds/60)+" min · "+weight(p).grams())
            Hint(p.tools.joinToString{"${it.material} ${it.color}"})
            Row(verticalAlignment=Alignment.CenterVertically){
                Checkbox(starred(p.file),{change("star."+p.file.name,it)})
                Text("Keep after sending")
            }
            if(plan)Row{number("Copies (0–999)",field("qty."+p.file.name,"1")){if(it.length<=3 && it.all(Char::isDigit))update("qty."+p.file.name,it)}}
            Secondary("Review plate"){review(p.file)}
        }
    }
}
