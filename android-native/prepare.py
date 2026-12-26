"""Pin and adapt the AGPL Orca Android editor and native core. No third party APK is installed."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib, io, json, re, shutil, sys, urllib.request
root=Path(__file__).resolve().parent
cache=Path(sys.argv[1]).resolve()
cache.mkdir(parents=True,exist_ok=True)
main=root/'src/main'
assets=main/'assets'
assets.mkdir(parents=True,exist_ok=True)
version='v0.2.16-preview'
upstream='LucasCoraca/orcaslicer-android'
def fetch(name,url,sha):
    file=cache/name
    if not file.is_file():
        with urllib.request.urlopen(url) as r, file.open('wb') as f: shutil.copyfileobj(r,f)
    with file.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=sha.lower(): raise RuntimeError('Digest mismatch for '+name)
    return ZipFile(file)
src=fetch('src.zip',f'https://codeload.github.com/{upstream}/zip/refs/tags/{version}','20FF0972F47FE226C32C01BC77F13B45D8B758B7928D3DA63A082C6C345B9AB0')
def replace(s,key,val):
    if key not in s: raise ValueError('Upstream source changed at '+key)
    return s.replace(key,val)
for n in src.namelist():
    if '/mobile/app/app/src/main/java/' not in n or not n.endswith('.kt'):continue
    suffix=n.split('/src/main/java/')[1]
    if '..' in suffix or not suffix.startswith('org/orcaport/mobile/'):raise ValueError(n)
    if suffix.endswith(('/MainActivity.kt','/DataFolderProvider.kt','/Native.kt')):continue
    s=src.read(n).decode()
    if n.endswith('/AppState.kt'):
        s=replace(s,'if (firstRun) wizard = "welcome"','if (firstRun) brutal.configurePrinter(engine)')
        s=replace(s,'checkUpdates(false)','// Updates are distributed by Brutal Slicer.')
        s=replace(s,'call("cloud.state") { if (it is JSONObject) cloud = it }','// Offline startup')
        s=replace(s,".replace('/', '_')", """.replace('/', '_').replace('\\\\', '_').takeLast(180).let { if(it.isBlank() || it=="." || it=="..") "model.stl" else it }""")
        s=replace(s,'catch (e: Exception) {\n            startupError =','catch (e: Throwable) {\n            startupError =')
        s=s.replace('            loadPluginPages()\n','')
    if n.endswith('/engine/Engine.kt'):
        s=s[:s.index('        // the plugin terminal')]+s[s.index('        progress("Loading printer'):]
        s=replace(s,'startsWith(dest.canonicalPath)','startsWith(dest.canonicalPath + File.separator)')
        s=s.replace('runCatching { Runtime.getRuntime().exec(arrayOf("/system/bin/sync")).waitFor() }','')
    if n.endswith('/ui/MainScreen.kt'):
        s=replace(s,'            Box(Modifier.weight(1f).fillMaxWidth().navigationBarsPadding())','            brutal.QuickSettings(app)\n            Box(Modifier.weight(1f).fillMaxWidth().navigationBarsPadding())')
        s=replace(s,'Text("Orca Slicer",','Text("Brutal Slicer",')
        s=replace(s,'MainTab.Device -> DeviceScreen(app)','MainTab.Device -> LaunchedEffect(Unit) { brutal.Routes.go(2) }')
        s=replace(s,'MainTab.Home -> HomeScreen(app)','MainTab.Home -> LaunchedEffect(Unit) { brutal.Routes.go(0) }')
        s=replace(s,'"send" -> app.sendGcode()','"send" -> brutal.enqueue(app, ctx)')
        s=replace(s,'app.checkUpdates(true)','brutal.Routes.go(3)')
        s=replace(s,'app.wizard = "models"','brutal.Routes.go(3)')
    if n.endswith('/ui/Frame.kt'):
        i=s.index('        val actions = app.device')
        k=s.index('        val current = menu',i)
        s=s[:i]+'''        val menu = listOf("Add to queue" to "send","Export 3MF" to "plate_3mf","Export G-code" to "gcode")
'''+s[k:]
        s=replace(s,'if (tab != MainTab.Home && !compact)','if (!compact)')
    if n.endswith('/AppState.kt'):
        s=replace(s,'if (firstRun) brutal.configurePrinter(engine)','if (firstRun || !ctx.getSharedPreferences("brutal",0).getBoolean("configured",false)) { brutal.configurePrinter(engine); ctx.getSharedPreferences("brutal",0).edit().putBoolean("configured",true).apply() }')
    if n.endswith('/ui/Frame.kt') or n.endswith('/ui/Theme.kt'):
        s=s.replace('0xFF009688','0xFFD6571C').replace('0xFF262E30','0xFF191C21').replace('0xFF3B4446','0xFF282D35')
    if n.endswith('/MixedFilamentDialog.kt'):
        s=replace(s,'mutableStateOf(r.optJSONArray("curve")','mutableStateOf<List<Anchor>>(r.optJSONArray("curve")')
    if n.endswith('/ui/WebPage.kt'):
        s="""package org.orcaport.mobile.ui
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
class WebPageHandle { fun run(js:String) {} }
@Composable fun OrcaWebPage(url:String,startScript:String,modifier:Modifier,handle:WebPageHandle,
        remote:Boolean=false,keepOrigin:Boolean=false,html:String?=null,onMessage:(String)->Unit) {
    androidx.compose.material3.Text("Online extensions are unavailable in the native preview.",modifier)
}
fun fileUrl(f:java.io.File)=android.net.Uri.fromFile(f).toString()
"""
    if n.endswith('/ui/WebDialog.kt'):
        s=s.replace('handle.view?.post { handle.view?.loadUrl(u) }','onClose()')
    if n.endswith('/ui/DeviceScreen.kt'):
        s=s[:s.index('/**')]+s[s.index('/** PhysicalPrinterDialog'):]
    if n.endswith(('/ui/HomeScreen.kt','/ui/UpdateVersionDialog.kt')):
        s='package org.orcaport.mobile.ui\n'
    if n.endswith('/ui/MainScreen.kt'):
        s=s[:s.index('        MenuItem(tr("Preset Bundle")')]+s[s.index('        // generate_help_menu'):]
        s='\n'.join(l for l in s.splitlines() if not any(v in l for v in ('UpdateVersionDialog(', 'MenuItem(tr("Publish 3MF"', 'MenuItem(tr("Show Configuration Folder"','MenuItem(tr("Check for Updates"')))
        s=replace(s,'MainTab.Project -> ProjectInfoScreen(app)','MainTab.Project -> LaunchedEffect(Unit) { brutal.Routes.go(1) }')
        s=replace(s,'if (!app.ready) { Startup(app); return }','if (!app.ready) { Startup(app); val startupAsks by app.engine.host.asks.collectAsState(); AskHost(startupAsks); return }')
        s=replace(s,'Text(app.startup, color = FrameColors.textDim)','Text(app.startup, color = FrameColors.textDim); TextButton(onClick={ brutal.Routes.go(0) }) { Text("Back to Studio") }')
    if n.endswith('/AppState.kt'):
        s=replace(s,'fun openPrinterHost() = call("printhost.dialog") { if (it is JSONObject) printerHost = it }','fun openPrinterHost() = brutal.Routes.go(2)')
        s=replace(s,'fun sendGcode() = call("printhost.send_prepare", jobj("plate" to project.optInt("current_plate")))','fun sendGcode() { appContext?.let { brutal.enqueue(this,it) } }')
        s=replace(s,'projectUri = uris[0]','projectUri = null')
    if n.endswith('/ui/Frame.kt'):
        s=s.replace('if (!compact)\n                Text(tr(tab.label)', 'if (tab == MainTab.Project || !compact)\n                Text(if(tab == MainTab.Project) "Queue" else tr(tab.label)')
    target=root/'vendor'/suffix
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text('// Adapted for Brutal Slicer 2.0, 2026-12-25. See THIRD_PARTY.md.\n'+s,encoding='utf-8',newline='\n')
if '--source-only' in sys.argv:sys.exit()
trees=(root.parent/'ui/easy-trees.json').read_bytes()
(assets/'easy-trees.json').write_bytes(trees)
shutil.copyfile(root/'LICENSE',assets/'LICENSE.txt')
for abi,hashval in [('x86_64','DDAA2B2F22B24EECEB31969663D16ACD201FD812CB2F2644FD1AF71D16747074'),('arm64','190B90BB966DE4EDD45E434DE3B0657F046F60963DD29A491A145CFE9F7379E2')]:
    z=fetch(abi+'.apk',f'https://github.com/{upstream}/releases/download/{version}/OrcaSlicer-android-{abi}-preview.apk',hashval)
    platform='arm64-v8a' if abi=='arm64' else abi
    libs=main/'jniLibs'/platform
    libs.mkdir(parents=True,exist_ok=True)
    for lib in ('libc++_shared','liborcacore','libpython3.14','libcrypto_python','libssl_python','libsqlite3_python'):
        (libs/(lib+'.so')).write_bytes(z.read('lib/'+platform+'/'+lib+'.so'))
    if abi!='x86_64': continue
    (assets/'settings_layout.json').write_bytes(z.read('assets/settings_layout.json'))
    data=ZipFile(io.BytesIO(z.read('assets/resources.zip')))
    counts=[0,0]
    with ZipFile(assets/'resources.zip','w',ZIP_DEFLATED,compresslevel=3) as out:
        for n in data.namelist():
            if n.endswith('/') or n.split('/')[0] in ('hms','i18n','handy_models','tooltip','web'):continue
            d=data.read(n)
            if n.startswith('profiles/') and '/process/' in n and n.endswith('.json'):
                j=json.loads(d)
                if j.get('instantiation')=='true' and j.get('type')=='process':
                    preset=json.loads(trees)
                    if re.search(r'0\.(25|6|8) [nN]ozzle',n):preset.pop('support_line_width',None)
                    j.update(preset)
                    if 'AD5X' in n:j.update(sparse_infill_pattern='grid',sparse_infill_density='15%')
                    counts[0]+=1
                    d=json.dumps(j).encode()
            if '/machine/Flashforge AD5X ' in n and n.endswith('.json'):
                j=json.loads(d)
                code=j.get('machine_start_gcode','')
                if 'G1 X50 Y220 Z0.25' in code:
                    j['machine_start_gcode']=code.replace('G1 X50 Y220 Z0.25','G1 X50 Y1.5 Z0.25').replace('G0 Y219.6','G0 Y1.1')
                    counts[1]+=1
                    d=json.dumps(j).encode()
            out.writestr(n,d)
    if min(counts)==0:raise ValueError(counts)
    print('Preset defaults and front prime profiles',counts)
