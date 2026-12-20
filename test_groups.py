"""Offline 2/3/4-color batch trials. Run with the same arguments as test_faces.py.
Retain local slices for independent replay of the read-only timing model.
"""
import test_colors as t
import csv,struct,zipfile,re,hashlib,shutil
def prepare(n,layout):
 rotated=layout=='Four on edge'
 count=1 if layout=='One flat' else 4
 bounds=[]
 for which in range(count):
  cx=110+(which-1.5)*12 if rotated else 110
  cy=110 if count==1 or rotated else 110+(which-1.5)*26
  bounds.append((cx,cy,2 if rotated else 6*n,9))
 for col in range(n):
  buf=bytearray(80)+struct.pack('<I',12*count)
  for cx,cy,_,__ in bounds:
   data=t.box(.5,.5,1,1)
   for k in range(96,len(data),50):
    for j in range(k,k+36,12):
     a,b,c=struct.unpack_from('<3f',data,j)
     x,y,z=12*(col+a-.5*n),18*(b-.5),c*4
     if rotated:x,z=2-z,x+6*n
     struct.pack_into('<3f',data,j,cx+x,cy+y,z)
   buf+=data[84:]
  (t.out/f'{col}.stl').write_bytes(buf)
 t.save('plate.json',dict(plates=[dict(plate_name='Grouped stripes',need_arrange=False,objects=[dict(path=f'{i}.stl',count=1,filaments=[i+1],assemble_index=[1]) for i in range(n)])]))
 return bounds
def check(data,bounds,n):
 tools=[set() for b in bounds];feature=b'';current=0;layers=0
 for line in data.splitlines():
  if line.startswith(b';LAYER_CHANGE'):layers+=1
  if line.startswith(b';TYPE:'):feature=line[6:].strip()
  if re.fullmatch(rb'T\d+',line):current=int(line[1:])
  if not layers or feature not in [b'Inner wall',b'Outer wall'] or not line.startswith(b'G1 X'):continue
  p=re.match(rb'G1 X([0-9.]+) Y([0-9.]+) E([0-9.]+)',line)
  if not p or float(p[3])<=0:continue
  x,y=float(p[1]),float(p[2])
  for i,(cx,cy,w,h) in enumerate(bounds):
   if abs(x-cx)<=w+.1 and abs(y-cy)<=h+.1:tools[i].add(current)
 assert all(st==set(range(n)) for st in tools),'missing copy or wall color'
 return layers
with (t.out/'report.csv').open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.writer(f);w.writerow(['ID','Nozzle mm','Process','Colors','Layout','Strategy','Result','Sliced grams','Switches','Layers','G-code SHA256'])
 ix=0
 for t.r in t.rows:
  if t.r['model']!='Flashforge AD5X':continue
  machine=t.get(t.r['machine'])
  pla=next(t.get(k) for _,k in t.r['filament'] if t.get(k)['filament_type'][0]=='PLA')
  for name,k in t.r['process']:
   for n in [2,3,4]:
    for layout in ['One flat','Four flat','Four on edge']:
     bounds=prepare(n,layout)
     for strategy in ['standard','off','inside']:
      ix+=1
      try:
       grams,switches=t.run(machine,t.get(k),[pla]*n,strategy)
       file=t.out/'sample.gcode.3mf'
       with zipfile.ZipFile(file) as z:g=z.read('Metadata/plate_1.gcode')
       layers=check(g,bounds,n)
       if layout=='Four on edge':assert switches==n-1,'unexpected switching order'
       shutil.copyfile(file,t.out/f'group-{ix}.gcode.3mf')
       result=['Pass',grams,switches,layers,hashlib.sha256(g).hexdigest()]
      except Exception as e:result=[str(e)[:85] or type(e).__name__]+['']*4
      w.writerow([ix,t.r['nozzle'],name,n,layout,strategy,*result]);f.flush()

