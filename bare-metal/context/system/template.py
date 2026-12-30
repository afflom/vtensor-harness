"""Bind the text-only, non-thinking turn grammar to authenticated GGUF metadata."""
from pathlib import Path
import sys,struct,hashlib,json
from media import Image,BASE
sys.path.insert(0,str(BASE))
from index import files,PAGE
from inputs import validate
validate()
shard=files()[0]
leaf=(BASE/'.local/0.pages').read_bytes()
f=shard.open('rb')
data=bytearray()
pos=0
def take(n):
    global pos
    while len(data)<pos+n:
        page=f.read(PAGE)
        i=len(data)//PAGE
        if not page or hashlib.sha256(page).digest()!=leaf[i*32:(i+1)*32]:raise ValueError('GGUF admission')
        data.extend(page)
    pos+=n
    return bytes(data[pos-n:pos])
def scalar(fmt):return struct.unpack('<'+fmt,take(struct.calcsize('<'+fmt)))[0]
def text():return take(scalar('Q')).decode()
def value(t):
    if t==8:return text()
    if t==9:
        typ=scalar('I')
        return [value(typ) for _ in range(scalar('Q'))]
    return scalar({0:'B',1:'b',2:'H',3:'h',4:'I',5:'i',6:'f',7:'?',10:'Q',11:'q',12:'d'}[t])
if take(4)!=b'GGUF' or scalar('I')!=3:raise ValueError('GGUF version')
tensors=scalar('Q')
metadata={}
for i in range(scalar('Q')):
    name=text()
    metadata[name]=value(scalar('I'))
tpl=metadata['tokenizer.chat_template']
for fragment in ("'<|im_start|>' + role + '\\n'", "'<|im_end|>\\n'", "'<|im_start|>assistant\\n'", "effort == 'off'", "'<think>'", "'</think>'"):
    if fragment not in tpl:raise ValueError(fragment)
stops=(BASE/'.local/terminal.bin').read_bytes()
vocab=metadata['tokenizer.ggml.tokens']
if len(stops)!=len(vocab): raise ValueError('vocab size')
out=[]
for field,token in [('OPEN','<|im_start|>'),('CLOSE','<|im_end|>'),('THINK','<think>'),('END_THINK','</think>')]:
    if vocab.count(token)!=1:raise ValueError(token)
    i=vocab.index(token)
    if bool(stops[i])!=(field=='CLOSE'):raise ValueError('terminal mismatch')
    out.append(f'pub const {field}:usize={i};')
out.append('pub const SYSTEM:&str='+json.dumps(json.loads((BASE/'checkpoint.json').read_text())['systemPrompt'])+';')
with Image(sys.argv[1],(BASE/'checks/volume.sha256').read_text().strip()) as img:
    if img.info['root']!=(BASE/'.local/system/root').read_text():raise ValueError('wrong volume')
    out.append(f'#[cfg(target_os="linux")]\npub const HEADER:usize={img.base};')
    out.append('#[cfg(target_os="linux")]\npub const VOLUME:[u8;32]='+str(list(bytes.fromhex(img.stamp)))+';')
(BASE/'src/chat_binding.rs').write_text('// GGUF chat template SHA256 '+hashlib.sha256(tpl.encode()).hexdigest()+'\n'+'\n'.join(out)+'\n')
