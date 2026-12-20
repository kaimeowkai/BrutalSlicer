"""Offline multicolor regression run. Pass trusted Orca executable and empty scratch directory.
No network calls or device communication. Works on Windows with the bundled preset pack."""
import sys,math,json,struct,subprocess,csv,zipfile,re,hashlib
from pathlib import Path
from xml.etree import ElementTree as XML
ui=Path(__file__).resolve().parent/'ui'
exe=Path(sys.argv[1]).resolve(strict=True)
out=Path(sys.argv[2]).resolve()
out.mkdir(parents=True,exist_ok=False)
rows=json.loads((ui/'profiles.json').read_text(encoding='utf8'))
pack=zipfile.ZipFile(ui/'presets.zip')
colors=['#FF5020','#38BDD7','#F8F4DE','#6846A0']
def get(key):
 b=pack.read(key+'.json')
 assert hashlib.sha256(b).hexdigest()==key
 d=json.loads(b)
 assert not d.get('post_process') and not d.get('post_process_script')
 return d
def box(x,y,s,h):
 v=[(x+(s/2 if i&1 else -s/2),y+(s/2 if i&2 else -s/2),h if i&4 else 0) for i in range(8)]
 faces=[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]
 buf=bytearray(80)+struct.pack('<I',12)
 for a,b,c,d in faces:
  for i,j,k in ((a,b,c),(a,c,d)):
   buf+=struct.pack('<12fH',0,0,0,*v[i],*v[j],*v[k],0)
 return buf
def save(name,data):
 (out/name).write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')
def run(machine,process,mats,mode):
 save('machine.json',machine)
 save('process.json',dict(process,flush_into_infill=flag,flush_into_support=flag,enable_prime_tower='1' if mode=='standard' else '0',is_infill_first='1' if mode=='inside' else '0'))
 for i,m in enumerate(mats):
  save(f'f{i}.json',dict(m,filament_colour=[colors[i]],default_filament_colour=[colors[i]]))
 target='sample.gcode.3mf'
 old=out/target
 if old.is_file():old.unlink()
 cmd=[exe,'--datadir',out/'user','--slice','1','--load-settings','machine.json;process.json','--load-filaments',';'.join(f'f{i}.json' for i in range(4)),'--outputdir',out,'--export-3mf',target,'--curr-bed-type',r['bed'],'--load-assemble-list','plate.json']
 test=subprocess.run(cmd,cwd=out,capture_output=True,timeout=60,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 result=(test.stderr+test.stdout).decode(errors='replace')
 if test.returncode or re.search(r'(?i)error:|critical: 1',result):raise RuntimeError('engine exit '+str(test.returncode))
 with zipfile.ZipFile(old) as z:
  j=json.loads(z.read("Metadata/project_settings.config"))
  g=z.read("Metadata/plate_1.gcode")
  plate=XML.fromstring(z.read("Metadata/slice_info.config")).find('.//plate')
  assert hashlib.md5(g).hexdigest().upper()==z.read('Metadata/plate_1.gcode.md5').decode().strip().upper(),'checksum'
  assert plate.find('metadata[@key="outside"]').get('value')=='false','outside'
  assert j['printer_model']==r['model'],'model'
  assert float(j['nozzle_diameter'][0])==float(r['nozzle']),'nozzle'
  assert float(j['layer_height'])==float(process['layer_height']),'layer'
  assert j['enable_prime_tower']==('1' if mode=='standard' else '0'),'tower flag'
  assert (b';TYPE:Prime tower' in g)==(mode=='standard'),'tower paths'
  assert (mode!='inside' or j['is_infill_first']=='1'),'infill'
  for i,m in enumerate(mats):
   assert j['filament_settings_id'][i]==m['name'],'stock'
   assert j['filament_colour'][i].upper()==colors[i],'color'
   assert j['filament_type'][i]=='PLA','type'
   for key in ('filament_flow_ratio','filament_max_volumetric_speed','nozzle_temperature'):
    if key in m:assert math.isclose(float(j[key][i]),float(m[key][0]),abs_tol=.0001),key
  ids=[int(n) for n in re.findall(rb'^T([0-3])(?:\s|;|$)',g,re.M)]
  assert set(ids)==set(range(4)),'missing tool'
  motion=b'\n'.join(x.split(b';')[0].strip() for x in g.splitlines() if re.match(rb'^(?:G[0-9]|T[0-9]|M[0-9])',x))
  assert j['flush_into_infill']==j['flush_into_support']==flag
  return [hashlib.sha256(motion).hexdigest(),plate.find('metadata[@key="weight"]').get('value'),sum(a!=b for a,b in zip(ids,ids[1:]))]
for i in range(4):(out/f'{i}.stl').write_bytes(box(110+14*(i-1.5),110,14,5))
save('plate.json',dict(plates=[dict(plate_name='Test',need_arrange=False,objects=[dict(path=f'{i}.stl',count=1,filaments=[i+1],assemble_index=[1]) for i in range(4)])]))
with (out/'report.csv').open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.writer(f);w.writerow(['Nozzle mm','Process','Strategy','Flush to infill and supports','Command digest','Sliced grams','Tool changes'])
 for r in rows:
  if r['model']!='Flashforge AD5X':continue
  machine=get(r['machine']);pla=[get(key) for _,key in r['filament'] if get(key)['filament_type'][0]=='PLA']
  for name,key in r['process']:
   for mode in ['standard','off','inside']:
    for flag in ('0','1'):
     w.writerow([r['nozzle'],name,mode,flag,*run(machine,get(key),[pla[0]]*4,mode)]);f.flush()
