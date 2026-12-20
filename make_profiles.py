"""Read the public Orca 2.5.4 source archive, never user or paired profiles."""
from pathlib import Path
import csv, json, zipfile, sys, hashlib, re, collections
src=Path(sys.argv[1])
ui=Path(__file__).parent/'ui'
z=zipfile.ZipFile(src)
pre='OrcaSlicer-2.5.4/resources/profiles/'
def read(f):return json.loads(z.read(pre+f))
def dump(d):return json.dumps(d,ensure_ascii=False,separators=(',',':'))
def vendor(v):
 return {'BBL':'Bambu Lab','Flashforge':'Flashforge'}.get(v,v)
vendors=sorted([i[len(pre):-5] for i in z.namelist() if i.startswith(pre) and i.endswith('.json') and '/' not in i[len(pre):] and i!=pre+'blacklist.json'])
rows=[];modelset={};errors=[];keys=collections.defaultdict(set);done=set()
out=zipfile.ZipFile(ui/'presets.zip','w',zipfile.ZIP_DEFLATED,compresslevel=7)
def conditional(m,d):
 # The bundled Prusa profiles use a limited set of explicit predicates.
 # Unknown conditions are never evaluated or treated as a match.
 if d.get('compatible_printers'):return False
 condition=d.get('compatible_printers_condition')
 if not isinstance(condition,str) or not condition:return False
 notes=m.get('printer_notes','')
 if isinstance(notes,list):notes='\\n'.join(notes)
 if not notes:return False
 for token in condition.split(' and '):
  token=token.strip()
  if token.startswith('nozzle_diameter[0]=='):
   if token.split('==')[1]!=m['nozzle_diameter'][0]:return False
  elif token in ('printer_notes=~/.*HF_NOZZLE.*/','printer_notes!~/.*HF_NOZZLE.*/'):
   if ('HF_NOZZLE' in notes)!=('=~' in token):return False
  elif token=='single_extruder_multi_material':
   if str(m.get(token))!='1':return False
  elif token=='printer_notes=~/.*MK4S.*/':
   if 'PRINTER_MODEL_MK4S' not in notes.splitlines():return False
  elif token in ('printer_notes=~/.*PRINTER_MODEL_COREONE[^_a-zA-Z0-9].*/','printer_notes=~/.*PRINTER_MODEL_COREONE_L[^_a-zA-Z0-9].*/'):
   if token.split('.*')[1].split('[')[0] not in notes.splitlines():return False
  else:return False
 return True
def add(d):
 # Normalize metadata on publicly bundled presets only.
 if d.get('from') in ('System',''):d={**d,'from':'system'}
 b=dump(d).encode()
 k=hashlib.sha256(b).hexdigest()
 if k not in done:
  out.writestr(k+'.json',b);done.add(k)
 return k
lib={f['name']:read('OrcaFilamentLibrary/'+f['sub_path']) for f in read('OrcaFilamentLibrary.json')['filament_list']}
for v in ['OrcaFilamentLibrary']+[v for v in vendors if v!='OrcaFilamentLibrary']:
 manifest=read(v+'.json')
 for record in manifest.get('machine_model_list',[]):
  m=read(v+'/'+record['sub_path'])
  modelset[v,m['name']]=m
 sets={}
 for kind in ['machine','process','filament']:
  pool={}
  for f in manifest.get(kind+'_list',[]):
   try:d=read(v+'/'+f['sub_path'])
   except Exception as ex: errors.append(str(ex));continue
   pool[d['name']]=d
  def resolve(n,chain=()):
   if n in chain or len(chain)>16:raise ValueError(n)
   raw=pool[n] if n in pool else lib[n] if kind=='filament' else pool[n]
   merged=resolve(raw['inherits'],chain+(n,)) if raw.get('inherits') else {}
   for inc in raw.get('include',[]):
    merged.update({k:x for k,x in resolve(inc,chain+(n,)).items() if k not in ['type','name','from','instantiation','setting_id','description']})
   merged.update({k:x for k,x in raw.items() if k not in ('inherits','include')})
   return merged
  profiles={}
  for n,d in pool.items():
   if str(d.get('instantiation','true')).lower()!='true':continue
   try:resolved=resolve(n)
   except Exception as ex:errors.append((v,n,str(ex)));continue
   if any(resolved.get(k) for k in ['post_process','post_process_script']):continue
   profiles[n]=resolved
   keys[kind].update(resolved)
  sets[kind]=profiles
  if kind=='filament':
   if v=='OrcaFilamentLibrary':shared=profiles
   else:
    for m in sets['machine'].values():
     defaults=m.get('default_filament_profile',[])
     for default in ([defaults] if isinstance(defaults,str) else defaults):
      if default in shared and default not in profiles:profiles[default]=shared[default]
 for n,m in sets['machine'].items():
  model=m.get('printer_model')
  if not model:continue
  meta=modelset.get((v,model),{})
  try:
   if isinstance(m.get('printable_area'),str):m['printable_area']=m['printable_area'].split(',')
   poly=[[float(t) for t in p.split('x')] for p in m['printable_area']]
   x,y=zip(*poly);w=max(x)-min(x);h=max(y)-min(y);zheight=float(m['printable_height'])
  except Exception as ex:errors.append((n,str(ex)));continue
  def matches(k):
   ps=sets[k]
   default=m.get('default_print_profile' if k=='process' else 'default_filament_profile','')
   if isinstance(default,str):default=[default]
   matched=[p for p,d in ps.items() if n in d.get('compatible_printers',[]) or (p in default and not d.get('compatible_printers') and not d.get('compatible_printers_condition'))]
   if v=='Prusa' and k=='process' and not matched:
    matched=[p for p,d in ps.items() if conditional(m,d)]
   if k=='filament':matched=[p for p in matched if ps[p].get('filament_type') and not re.search(r'support|soluble',p,re.I)]
   def priority(p):
    pla=k=='filament' and ps[p].get('filament_type',[''])[0]=='PLA'
    return (not pla,p not in default,'Standard' not in p,p)
   return [[p,add(ps[p])] for p in sorted(matched,key=priority)]
  ps=matches('process');fs=matches('filament')
  bed=meta.get('default_bed_type','') or m.get('curr_bed_type') or 'Textured PEI Plate'
  rectangular=len(poly)==4 and len(set(x))==2 and len(set(y))==2
  rows.append(dict(vendor=vendor(v),model=model,name=n,nozzle=m.get('nozzle_diameter',[''])[0],size=[round(w,2),round(h,2),zheight],origin=[min(x),min(y)],bed=bed,machine=add(m),process=ps,filament=fs,rect=rectangular,excluded=m.get('bed_exclude_area') not in [None,'','0x0',[],['0x0']],heads=len(m.get('nozzle_diameter',[]))))
out.close()
rows.sort(key=lambda r:(r['vendor'],r['model'],r['nozzle']!='0.4',r['nozzle']))
# These two material leaves must come from the matching local Flash Studio
# installation. Only their identities are included in the public profile pack.
for r in rows:
 if r['model'] not in ('Flashforge Creator 5','Flashforge Creator 5 Pro') or r['nozzle']!='0.25':continue
 pro=r['model'].endswith(' Pro')
 name='Flashforge PLA Basic @FF '+('C5P' if pro else 'C5')
 match=next(x for x in rows if x['model']==r['model'] and x['nozzle']=='0.4')
 r['externalBase']=next(id for label,id in match['filament'] if label==name)
 leaf='c91d1e7679da86163e61bca9994a59d37942a7444872214bc82c3a2f75ed5232' if pro else '4b735f9007466ed35c7b0653d36dabc3d72402bf79834078af00ea1df499683c'
 r['filament']=[[name+' 0.25 nozzle',leaf]]
(ui/'profiles.json').write_text(dump(rows),encoding='utf8')
(ui/'fields.json').write_text(dump({k:sorted(x) for k,x in keys.items()}),encoding='utf8')
print(len(modelset),len(rows),len(set(r['model'] for r in rows)),len(set(r['vendor'] for r in rows)),len(done),len(errors),errors[:4])
print('matched',sum(bool(r['filament'] and r['process']) for r in rows),'vendor exceptions',[(r['name'],len(r['filament']),len(r['process'])) for r in rows if r['vendor'] in ['Bambu Lab','Flashforge'] and not (r['filament'] and r['process'])][:12])
print('missing',set(m for v,m in modelset)-set(r['model'] for r in rows))
print(collections.Counter(r['bed'] for r in rows),collections.Counter(r['heads'] for r in rows))
print('keys',{k:len(x) for k,x in keys.items()})
