"""Read the ADC DNL plot from a pinned article. Output grouped moments only."""
import hashlib
import json
import math
from pathlib import Path
import sys
import urllib.request

url='https://pico-adc.markomo.me/INL-DNL/'
digest='f45dda576e827af1215f90dd442294fd225cb9d01d9823f658dca2adc64ac935'
body=Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urllib.request.urlopen(url,timeout=45).read()
if hashlib.sha256(body).hexdigest()!=digest:
    raise ValueError('Source changed, recheck plot identity, axes and data')
prefix='mpld3.draw_figure("fig_el2381614266422751522979352247", '
line=next(line.strip() for line in body.decode('utf8').splitlines() if line.strip().startswith(prefix))
fig=json.JSONDecoder().raw_decode(line[len(prefix):])[0]
assert [t['text'] for t in fig['axes'][0]['texts']]==['ADC code','DNL (LSBs)','ADC DNL']
points=fig['data']['data01']
assert len(points)==4095 and all(x==i for i,(x,y) in enumerate(points))
assert [x for x,y in points if not math.isfinite(y)]==[0,4094]
data=[(int(x),y) for x,y in points if math.isfinite(y)]
def moments(values):
    return dict(count=len(values),sum=math.fsum(values),squares=math.fsum(y*y for y in values))
groups=[]
for bit in range(12):
    rows=[(k,y) for k,y in data if (k+1)%(2**(bit+1))==2**bit]
    quarters=[moments([y for k,y in rows if k//1024==q]) for q in range(4)]
    groups.append(dict(bit=bit,**moments([y for k,y in rows]),quarters=quarters))
# Independent direct leave-one-quarter-out predictions.
errors=[]
for k,y in data:
    j=((k+1)&-(k+1)).bit_length()-1
    if j==11:
        continue
    train=[v for code,v in data if (code+1)%(2**(j+1))==2**j and code//1024!=k//1024]
    errors.append((y-math.fsum(train)/len(train))**2)
payload=dict(url=url,sha256=digest,bits=12,count=len(data),groups=groups,
             checkRms=math.sqrt(math.fsum(errors)/len(errors)))
path=Path(__file__).resolve().parents[1]/'src/pico.mjs'
path.write_text('export const pico = '+json.dumps(payload,indent=2,allow_nan=False)+'\n',encoding='utf8')
print(len(data),len(errors),payload['checkRms'])
