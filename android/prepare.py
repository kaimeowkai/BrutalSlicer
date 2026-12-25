"""Generate platform-only host fragments from the sibling Windows source."""
from pathlib import Path
import hashlib,sys,urllib.request,shutil
root=Path(__file__).resolve().parent
out=root/'obj/port'; out.mkdir(exist_ok=True,parents=True)
assets=root/'obj/assets'; assets.mkdir(exist_ok=True,parents=True)
def read(name):return (root.parent/name).read_text(encoding='utf-8-sig')
def cut(text,a,b,sub=''):
 i=text.index(a);return text[:i]+sub+text[text.index(b,i):]
p=read('Program.cs')
p=cut(p,'using Microsoft','using System.Text.Regular')
p=cut(p,'partial class Studio:Form',' Settings prefs','partial class Studio{\n')
p=cut(p,' CoreWebView2Frame',' static string Explain',' readonly bool test=false;\n')
p=cut(p,' void Send(object',' void Save(')
p=cut(p,' string Pick(',' static void ApplyAcceleration')
p=cut(p,' ProcessStartInfo Orca()', ' async Task Slice(', ' ProcessStartInfo Orca()=>new();\n')
p=p.replace('var path=Pick(', 'var path=await Pick(').replace('&&WindowState!=FormWindowState.Minimized','').replace('!IsDisposed','!activity.IsDestroyed')
p=cut(p,'  if(action=="appUpdateStatus"', '  if(action=="cancelLocal")')
p=cut(p,'   if(test){try{await Verify','   loading=true;')
p=cut(p,'   case "modCheck"','   case "hostNew"')
p=cut(p,'   case "folder":','   case "slice":')
p=p.replace('SetBrand(r);','').replace('Editor(r);','throw new Exception("Use Export to open this model in a desktop slicer.");').replace('under your Windows account','on this phone')
p=cut(p,'   useTrees=contour','   manual=', '''   useTrees=contour&&j.Yes("enable_support");
   ''')
p=p.replace('throw new Exception("Use Export to open this model in a desktop slicer.");return;', 'throw new Exception("Use Export to open this model in a desktop slicer.");')
(out/'Host.cs').write_text(p,encoding='utf-8')
(out/'Profiles.cs').write_text(cut(read('Profiles.cs'),' static string Installed',' void ExportGcode'),encoding='utf-8')
(out/'Jobs.cs').write_text(cut(read('SliceJobs.cs'),' async Task<(int exit',' void QueueResults'),encoding='utf-8')
(out/'Design.cs').write_text(read('Design.cs'),encoding='utf-8')
page=read('ui/index.html').replace('Tested slice','Desktop tested').replace('Use Design &amp; slice for new parts, Quick slice for a trusted Orca 3MF project, or add a sliced 3MF.', 'Open file accepts unsliced models and sliced 3MF plates. Quick slice uses embedded settings from trusted Orca projects.').replace('</body>','<script src="formats.js"></script></body>').replace("frame-src https://workshop.invalid;","worker-src 'self' blob:; frame-src https://workshop.invalid;").replace('</head>','<link rel="stylesheet" href="android.css"><script src="android.js"></script></head>').replace('<script src="updates.js"></script>','').replace('OrcaSlicer 2.5.4','OrcaWasm 2.4.2').replace('THIS COMPUTER','THIS PHONE')
(assets/'index.html').write_text(page,encoding='utf-8')
for name,digest in [('slicer.js','14f811376d71bdfee6703cc57ff96e06d9e9f95c987434c1638d3398593e295b'),('slicer.wasm','d245cfb01d20dfe964f54a5146c1362ed7bc4dc53c595338d9cb39f99910b8cf')]:
 f=assets/name
 if not f.exists():
  if len(sys.argv)>1:shutil.copyfile(Path(sys.argv[1])/name,f)
  else:urllib.request.urlretrieve('https://github.com/Hiosdra/OrcaWasm/releases/download/wasm-v2.4.2-patch24/'+name,f)
 if hashlib.sha256(f.read_bytes()).hexdigest()!=digest:raise ValueError('Unexpected engine checksum '+name)

app=read('ui/app.js').replace('Windows protects it on this PC.', 'Android protects it with the device keystore.').replace('For AD5X projects with supports enabled, a 0.4 mm nozzle and PLA.', 'For all filaments with supports enabled.').replace('For STEP use Advanced.', 'For STEP use Open file.')
(assets/'app.js').write_text(app,encoding='utf-8')
lib=read('ui/library.js').replace('Test slice passed','Desktop preset check passed').replace('The test covers the first preset pair only.','Review the result on Android before use.').replace("...(current.nozzle==='0.4'?hollow:{})","...treeDefaults()").replace("ad5()?adDefaults():{}","ad5()?adDefaults():treeDefaults()")
lib=lib.replace(' let hollow;',""" let hollow;
 const treeDefaults=()=>{const t={...hollow};if(current?.nozzle!=='0.4')delete t.support_line_width;return t};""").replace("!ad5()||current.nozzle!=='0.4'||pending","pending").replace("get('treePreset').hidden=!ad5()||current.nozzle!=='0.4';","get('treePreset').hidden=false;").replace("Object.assign(changes,hollow,","Object.assign(changes,treeDefaults(),")
(assets/'library.js').write_text(lib,encoding='utf-8')

dist=root/'node_modules/occt-import-js/dist'
for name in ('occt-import-js.js','occt-import-js.wasm','license.occt-import-js.txt','license.occt.txt'):
 shutil.copyfile(dist/name,assets/name)
for name in ('Manifold LICENSE.txt','OrcaSlicer LICENSE.txt','Three.js LICENSE.txt','Workshop AGPL-3.0.txt','Workshop NOTICE.md','Workshop packages.txt'):
 shutil.copyfile(root.parent/'Notices'/name,assets/name.replace(' ','-'))
shutil.copyfile(root/'node_modules/fflate/LICENSE',assets/'fflate-LICENSE.txt')
