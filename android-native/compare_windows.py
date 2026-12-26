"""Compare the desktop checkout to entries in a built Android release. Read only."""
import sys, json, csv, collections, re, io, html
from pathlib import Path
from zipfile import ZipFile
win,apk,probe=map(Path,sys.argv[1:4])
out=apk.parent
src=(win/'README.md').read_text(encoding='utf-8')
schema=json.loads(probe.read_text(encoding='utf8'))
with ZipFile(apk) as ar:
    layout=json.loads(ar.read('assets/settings_layout.json'))
    z=ZipFile(io.BytesIO(ar.read('assets/resources.zip')))
    assert not any(b'ProfileAudit' in ar.read(n) for n in ar.namelist() if n.endswith('.dex'))
machines={}
processes=0
trees=json.loads(Path('../ui/easy-trees.json').read_text(encoding='utf8'))
for name in z.namelist():
    if name.startswith('profiles/') and name.endswith('.json') and ('/machine/' in name or '/process/' in name):
        entry=json.loads(z.read(name))
        if entry.get('instantiation')!='true':continue
        if '/process/' in name and entry.get('type')=='process':
            processes+=1
            for k,v in trees.items():
                if k=='support_line_width' and re.search(r'0\.(25|6|8) [nN]ozzle',name):continue
                assert entry.get(k)==v,(name,k)
        if '/machine/' in name:
            preset=entry.get('name',Path(name).stem)
            machines[preset.casefold()]=name
            if 'ad5x' in preset.casefold():
                gcode=entry['machine_start_gcode']
                assert re.search(r'G1 X50 Y1\.5 Z0\.25.*?G1 X200 E.*?G0 Y1\.1.*?G1 X130 E',gcode,re.S),preset
print('Process defaults verified',processes)
controls=[]
for label,area,unit,k in re.findall(r"^\| (.+?) \| (.+?) \| (.*?) \| `([^`]+)` \|",src,re.M):
    t={'Process':'print','Machine':'printer','Filament':'filament'}[area]
    loc=[]
    for p in layout[t]:
        for g in p['groups']:
            for l in g['lines']:
                keys=[l.get('option'),l.get('custom')]+[o['key'] for o in l.get('options',[])]+schema['lists'].get(l.get('expand'),[])
                if k in keys:loc.append(p['title']+' / '+g['title'])
    status='Absent' if k not in schema['schema'] else 'Unverified' if k not in schema[t] or not loc else 'Mapped'
    controls.append([area,label+' · '+k,status,' · '.join(dict.fromkeys(loc)) or 'No matching settings entry'])
assert len(controls)==428
profiles=[]
with (win/'Printer-coverage.csv').open(encoding='utf-8-sig') as f:
    for m in csv.DictReader(f):
        n=m['Nozzle preset']
        path=machines.get(n.casefold())
        profiles.append([m['Vendor'],n,'Matched' if path else 'Unverified',path or 'No exact preset name match'])
notes="""P|Settings and quick toggle. Slim bed-only trees checked in process presets, overrides can change them.
G|No numeric minimum support-to-model base distance report.
P|AD5X defaults and four prime paths checked. Live IFS needs hardware testing.
G|No integrated set of the 13 Windows Workshop template editors.
G|Full Workshop scene, hinges, component library and .brutal interchange missing.
P|Native printer, filament and process presets. Windows profile notes and interchange differ.
P|3MF, STL, DRC, G-code and toolpath OBJ. Missing the full CAD export list.
P|See printer table. Matching a preset name does not prove slicability.
D|Android signed APK uses a different update mechanism. No in-app update checker.
P|Four slot rows with color and feed state, needs real printer verification.
S|Review lists matching remaining spools. Printer handles refill.
S|Keep after sending flag stored per plate.
S|Accepted jobs leave active queue unless starred. Local files retained.
S|Up to 30 distinct accepted plate hashes, timestamps and destinations.
S|Rechecks saved file hash and restores to queue only.
S|Setup guide, LAN discovery and two local AD5X pairings.
P|Manual address, serial, LAN ID, test and save. Pairing card options differ.
P|Status refresh, temperatures, targets, layer and fault fields. No projected finish.
P|Local camera viewer. Watch relay and frame age indicator missing.
P|Chamber light controls and status refresh. No accessory hiding preferences.
P|Pause, resume and cancel. No speed, cooling or temperature tuning panel.
G|Additional OctoPrint, Moonraker and FlashForge monitors absent.
P|Android Keystore pairing. Missing searchable activity history.
P|Native solids, text and SVG. Missing full Windows primitive and sketch set.
G|No editable freehand sketch and extrusion workflow.
P|Long-press context menu and object list. Desktop overlap picking differs.
P|Tap for dimensions, Move or Rotate. More opens coordinate controls. Plane constraints differ.
P|Native handles and numeric fields. Different drag and roundness constraints.
P|Edit menu has multi-select. Range selection and linked cut behavior unverified.
P|Move supports alignment. Missing dedicated post and stack workflow.
P|Negative volumes and transforms. Missing Windows face drilling wizard.
P|Instances, clones and arrange. Parametric circular and stepped patterns missing.
P|Mesh editing, split and bed checks. No equivalent cavity report.
P|Text and SVG tools. Flush color inlay workflow unverified.
P|Measure panel. Unit and snapping equivalence unverified.
P|Post and nut generator with pitch, gap and handedness. No arbitrary tapped holes.
P|Reapply height through Threads to keep pitch. General Scale transforms the entire mesh.
P|Post and nut settings can be reused. No permanent linkage after general mesh edits.
P|Multi-plate support. Per-plate history and ordering differ.
P|3MF projects, undo and recovery. Missing Windows checkpoints and .brutal format.
S|Project import and STL export use the engine. Windows file limits differ.
P|3MF project loading. Selection and material retention need more fixtures.
S|Cut panel with orientation and part choices.
P|Manual plane cuts. No dedicated recovery wizard.
S|AD5X initial selection with printer, process and filament settings.
P|Open, select plate and slice. Windows acceleration switch absent.
S|Printer setup, nozzle and preset selection. See preset coverage.
S|Process controls and quick supports toggle.
P|Settings search and conditional presets. See all 428 rows below.
P|Native presets and bundles. No .brutalpreset comparison.
S|Local slicing and cancellation, with explicit queue action.
P|Native calibration menu. Missing Windows-specific plate generators.
S|Process settings. Individual speed combinations untested.
S|Machine and process limits, conditional on preset.
S|Filament and printer settings, conditional on preset.
G|No matching Windows AD5X acceleration override.
P|Filament and volume assignment. Windows solid precedence unverified.
P|Native paint tools. Face slab and exact band behavior differ.
P|Multiple filament profiles. Windows color notes and favorites differ.
P|Native filament settings. No matching merge-by-profile workflow.
P|Native nozzle configuration. Missing desktop multihead planner.
P|Manual slots and exact matches. Requires a physical multicolor test.
P|See full name comparison below. Windows slice trials do not transfer.
P|Native Bambu profiles. Windows manual multihead plans unverified.
G|No dedicated H2C and AMS hardware plan.
U|Creator 5 family routing and material compatibility unverified.
P|STL and 3MF export. Missing Windows tool-plan packaging.
G|Auto orient exists. No six-face slice and cost ranking.
P|Instances and arrange. No shared-plate cost comparison.
G|No automatic color-to-plate decomposition.
G|No Windows per-side insert inset workflow.
G|No automatic three-way tower trial.
G|No measured chute waste history.
P|Native flushing settings. No independent lead and mixed-volume simulation matrix.
G|No early-cut simulation.
G|No Cut, First tint and Clean transition markers.
G|No early-cut model.
D|Windows Z-Mod download helper absent.
P|Native orbit, pan, zoom and fit. Desktop 2D mode unverified.
S|Layer handles, play, pause, first, full and isolated layer.
S|Native legend and path display settings.
G|No corresponding statistics graphs by layer.
S|Layers accepts mm or inches and reports nearest and next layer.
P|G-code window and move range. Windows feature annotations differ.
G|No transition and infill inspector.
P|Plate duration, grams, batch costing. Per-tool pricing differs.
U|Large-file thresholds and move limits require stress tests.
S|File menu exports sliced 3MF and G-code.
P|Sliced imports and search. Warnings filter checks metadata, full checks happen at Review.
S|Newest, oldest, name, weight and time with filtered totals.
P|Counts and reserve by material. Missing per-switch adjustment.
P|Manual stock by material and color. No per-preset or slot inventory.
P|Rechecks file, printer state and slot mapping. Physical confirmation still required.
P|Two confirmed transfer modes, leveling and time-lapse options. No matching cooldown.
P|Dashboard accent choices. No full theme, button and type library.
G|No custom background editor.
P|Native preferences. No equivalent Windows appearance preview.
P|Profile key search. No global command finder.
P|Native shortcuts and touch menus. Exact key bindings differ.
P|Gesture navigation and native camera controls.
S|Offline engine, profiles and LAN operations.
P|Native prepare tools. Advanced CAD format and repair equivalence unverified.
P|Native advanced settings and painting. Machine-specific coverage unverified.
P|Native calibration tools. No desktop launcher integration.""".splitlines()
labels=dict(S="In source",P="Partial",G="Gap",U="Unverified",D="Platform")
flows=[]
section=''
for line in src.split('## All 428 profile controls')[0].splitlines():
    if line.startswith('### '):section=line[4:]
    m=re.match(r'^- \*\*(.+?)\*\*',line)
    if m:
        tag,note=notes[len(flows)].split('|',1)
        flows.append([section,m[1],labels[tag],note])
assert len(flows)==len(notes)==104
assert flows[35][1]=='Thread editor' and flows[66][1]=='Handoff formats' and flows[79][1]=='Layer playback'
def table(title,rows):
    counts=collections.Counter(r[2] for r in rows)
    print(title,len(rows),counts)
    head=' · '.join(f'{n} {k.lower()}' for k,n in counts.items())
    body=''.join('<tr data-s="'+r[2]+'">'+''.join('<td>'+html.escape(v)+'</td>' for v in r)+'</tr>' for r in rows)
    return f'<details {"open" if len(rows)<200 else ""}><summary>{title} · {len(rows)}<small>{head}</small></summary><table><thead><tr><th>Area</th><th>Windows</th><th>Android</th><th>Evidence and limits</th></tr></thead><tbody>{body}</tbody></table></details>'
doc="""<!doctype html><html lang="en"><meta charset="utf-8"><title>Brutal Slicer · Windows and Android</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><style>
body{margin:auto;max-width:1150px;background:#14181e;color:#f5f6fa;font:16px/1.48 system-ui;padding:18px}
header{color:#ff9759;font-weight:700;letter-spacing:2px}h1{font-size:clamp(22px,4vw,36px);margin:6px 0}p{max-width:85ch;color:#c4ccd8}
summary{cursor:pointer;font-size:20px;font-weight:650;padding:16px 0}small{display:block;font-size:14px;font-weight:400;color:#b9c5d5}
table{width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed}th,td{padding:10px;text-align:left;vertical-align:top;overflow-wrap:anywhere;border-bottom:1px solid #343d49}th:nth-child(1){width:16%}th:nth-child(2){width:28%}th:nth-child(3){width:13%}
td:nth-child(3){color:#95dcce}tr[data-s=Gap] td:nth-child(3),tr[data-s=Absent] td:nth-child(3){color:#ff958c}tr[data-s=Partial] td:nth-child(3){color:#ffc27a}
nav{position:sticky;top:0;background:#14181e;padding:10px 0}input,select{background:#252b35;color:white;font:inherit;border:1px solid #516073;border-radius:6px;padding:10px;max-width:46%;box-sizing:border-box}
@media(max-width:620px){thead{display:none}tr{display:block;border-bottom:1px solid #434b56;padding:10px 0}td{display:block;border:none;padding:2px}td:nth-child(1){font-size:12px;color:#b9c5d5}td:nth-child(2){font-weight:bold}}[hidden]{display:none}
</style><header>BRUTAL SLICER</header><h1>Windows 0.8.1 / Android 2.0.0-alpha3</h1>
<p>Each row covers one Windows feature description, profile control or printer preset. “In source” identifies an implementation. “Partial” means some behavior differs. “Gap” means the corresponding workflow is missing. Platform entries cover desktop-specific helpers.</p>
<p>Mapped keys appear in the signed APK’s settings layout and in the engine’s AD5X configuration on Android 12. Preset, expert mode and visibility rules still apply. A matched printer name does not establish print compatibility. The checks did not connect to a real printer.</p>
<nav><input id="q" type="search" placeholder="Search features" aria-label="Search features"> <select id="s" aria-label="Status"><option value="">All statuses</option>"""
doc+=''.join('<option>'+s+'</option>' for s in sorted(set(r[2] for r in flows+controls+profiles)))+'</select></nav>'
doc+=table('Feature groups',flows)+table('Profile keys',controls)+table('Printer presets',profiles)
doc+="""<p>Sources include the Windows README and Printer-coverage.csv, native editor, printer and queue source, the signed APK and a diagnostic query of the pinned Android engine’s configuration keys. No user models or printer IDs were collected.</p>
<script>const q=document.getElementById('q'),s=document.getElementById('s');function filter(){for(const d of document.querySelectorAll('details')){let n=0;for(const r of d.querySelectorAll('tbody tr')){r.hidden=(s.value&&r.dataset.s!==s.value)||!r.textContent.toLowerCase().includes(q.value.toLowerCase());if(!r.hidden)n++}d.hidden=!n;d.open=!!(q.value||s.value)||d===document.querySelector('details')}}q.oninput=s.onchange=filter</script></html>"""
(out/'Windows-Android-comparison.html').write_text(doc,encoding='utf8')
