"""Run with python test_faces.py PATH_TO_ORCA NEW_DIRECTORY.
Cross-check six bed faces using four adjoining bodies, four bands,
a tiled block and a raised row. All paths are local and offline.
"""
import test_colors as t
import csv, struct, zipfile, re
from itertools import groupby

# Coordinate limits in model space, in mm.
models={
 'Stripes':[(i*12-24,(i+1)*12-24,-9,9,0,4) for i in range(4)],
 'Bands':[(-12,12,-10,10,i*3,(i+1)*3) for i in range(4)],
 'Tiles':[(x,x+12,y,y+9,0,6) for x in [-12,0] for y in [-9,0]],
 'Badge':[(-18,18,-6,6,0,3)]+[(x,x+8,-5,5,3,4.8) for x in [-16,-4,8]]
}
faces={'Bottom':(1,2,3),'Top':(1,-2,-3),'Left':(-3,2,1),'Right':(3,2,-1),'Front':(1,-3,2),'Back':(1,3,-2)}
def orient(part,face):
 return tuple((part[2*i-2],part[2*i-1]) if i>0 else (-part[-2*i-1],-part[-2*i-2]) for i in face)
def write_model(parts,face):
 blocks=[orient(b,face) for b in parts]
 shift=[110-(min(b[i][0] for b in blocks)+max(b[i][1] for b in blocks))/2 for i in [0,1]]+[-min(b[2][0] for b in blocks)]
 for number,block in enumerate(blocks):
  buf=t.box(.5,.5,1,1)
  for j in range(84,len(buf),50):
   for k in range(j+12,j+48,4):
    axis=((k-j-12)//4)%3
    struct.pack_into('<f',buf,k,block[axis][int(struct.unpack_from('<f',buf,k)[0])]+shift[axis])
  (t.out/f'{number}.stl').write_bytes(buf)
 t.save('plate.json',dict(plates=[dict(plate_name='Face test',need_arrange=False,objects=[dict(path=f'{i}.stl',count=1,filaments=[i+1],assemble_index=[1]) for i in range(4)])]))
with (t.out/'report.csv').open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.writer(f);w.writerow(['Nozzle mm','Process','Shape','Bed face','Tower','Result','Sliced grams','Tool changes','First channel','Last channel','Layers','G-code SHA256'])
 for t.r in t.rows:
  if t.r['model']!='Flashforge AD5X':continue
  machine=t.get(t.r['machine'])
  mat=next(t.get(k) for _,k in t.r['filament'] if t.get(k)['filament_type'][0]=='PLA')
  for label,key in t.r['process']:
   for name,parts in models.items():
    for face,order in faces.items():
     write_model(parts,order)
     for mode in ['standard','off']:
      try:
       weight,count=t.run(machine,t.get(key),[mat]*4,mode)
       with zipfile.ZipFile(t.out/'sample.gcode.3mf') as z:
        g=z.read('Metadata/plate_1.gcode')
       seq=[int(k)+1 for k,_ in groupby(re.findall(rb'^T([0-3])(?:\s|;|$)',g,re.M))]
       assert len(seq)==count+1 and len(set(seq))==4 and count>=3
       if (name=='Stripes' and face in ('Left','Right')) or (name=='Bands' and face in ('Bottom','Top')):
        assert seq==([1,2,3,4] if face in ('Left','Bottom') else [4,3,2,1]),'unexpected channel order'
       result=['Pass',weight,count,seq[0],seq[-1],g.count(b';LAYER_CHANGE'),t.hashlib.sha256(g).hexdigest()]
      except Exception as e:result=[str(e)[:100] or type(e).__name__]+['']*6
      w.writerow([t.r['nozzle'],label,name,face,mode,*result]);f.flush()

