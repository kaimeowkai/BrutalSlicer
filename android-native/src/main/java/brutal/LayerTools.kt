package brutal

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.*
import org.orcaport.mobile.AppState
import org.orcaport.mobile.engine.jobj
import kotlin.math.abs

@Composable fun LayerTools(app:AppState) {
    val layers=app.preview.optJSONArray("layers") ?: return
    val count=layers.length()
    if(count==0)return
    var open by remember{mutableStateOf(false)}
    var inches by remember{mutableStateOf(false)}
    var height by remember{mutableStateOf("")}
    var play by remember(count,app.project.optInt("current_plate")){mutableStateOf(false)}
    val current=app.preview.optJSONArray("layer_range")?.optInt(1)?:count-1
    fun jump(to:Int){app.sliderKey=jobj("what" to "specific","target" to to);open=false}
    LaunchedEffect(play,count,app.project.optInt("current_plate")){
        if(play){
            var next=if(current>=count-1)0 else current+1
            while(next<count){
                jump(next++)
                kotlinx.coroutines.delay(160)
            }
            play=false
        }
    }
    TextButton(onClick={if(play)play=false else open=true},contentPadding=PaddingValues(horizontal=4.dp),modifier=Modifier.widthIn(min=50.dp)){
        Text(if(play)"Pause" else "Layers",fontSize=13.sp,color=Color.White)
    }
    if(open)AlertDialog(onDismissRequest={open=false},title={Text("Layer "+(current+1)+" of "+count)},text={
        Column(Modifier.verticalScroll(rememberScrollState())){
            Row{
                TextButton(onClick={jump(0)}){Text("First")}
                TextButton(onClick={jump(count-1)}){Text("Full")}
                TextButton(onClick={play=true;open=false}){Text("Play")}
            }
            OutlinedTextField(height,{height=it},label={Text("Measured height")},singleLine=true,
                keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal))
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                FilterChip(!inches,{inches=false},{Text("mm")})
                FilterChip(inches,{inches=true},{Text("inches")})
            }
            val z=height.replace(',','.').toDoubleOrNull()?.times(if(inches)25.4 else 1.0)
            if(z!=null && z.isFinite() && z>=0){
                val closest=(0 until count).minBy{abs(layers.getDouble(it)-z)}
                val actual=layers.getDouble(closest)
                Text("Layer "+(closest+1)+" · %.3f mm (%+.3f mm)".format(actual,actual-z))
                Row{
                    TextButton(onClick={jump(closest)}){Text("Go to layer")}
                    TextButton(onClick={jump(closest+1)},enabled=closest+1<count){Text("Next layer")}
                }
            }
        }
    },confirmButton={TextButton(onClick={open=false}){Text("Close")}})
}
