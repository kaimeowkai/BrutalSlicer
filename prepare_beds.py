"""Extract centered build envelopes from the included sliced profile library."""
import json,hashlib,zipfile,math
from pathlib import Path
d=Path(__file__).resolve().parent/'ui'
source=json.loads((d/'profiles.json').read_text(encoding='utf8'))
data={}
with zipfile.ZipFile(d/'presets.zip') as z:
 for row in source:
  if row['rect'] and not row['excluded']:continue
  key=row['machine']
  if 'externalBase' in row:continue
  raw=z.read(key+'.json')
  assert hashlib.sha256(raw).hexdigest()==key
  preset=json.loads(raw)
  cx,cy=[row['origin'][i]+row['size'][i]*.5 for i in (0,1)]
  def poly(k):
   p=preset.get(k,[])
   if isinstance(p,list):p=','.join(p)
   out=[]
   for token in p.split(','):
    if not token.strip():continue
    x,y=[float(a) for a in token.split('x')]
    assert all(math.isfinite(n) for n in (x,y))
    pt=[round(x-cx,5),round(y-cy,5)]
    if not out or out[-1]!=pt:out.append(pt)
   return out
  boundary=poly('printable_area')
  assert len(boundary)>=3
  excluded=poly('bed_exclude_area')
  if len(excluded)<3:excluded=[]
  if excluded or not row['rect']:data[key]={'shape':boundary,'blocked':excluded}
(d/'beds.json').write_text(json.dumps(data,separators=(',',':')),encoding='utf8')
print(len(data),'custom envelopes,',sum(bool(b['blocked']) for b in data.values()),'exclusions')

