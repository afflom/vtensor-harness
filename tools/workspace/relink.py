from pathlib import Path
from shutil import copy
from sys import argv
import shlex,subprocess,hashlib
d=Path(argv[1]).resolve()
build=Path('.local/build/native').resolve()
src=build/'build/src'
recipes=src/'CMakeFiles/llama.dir'
ctx='llama.cpp/src/llama-context.cpp'
flags=sum([shlex.split(s.split(' = ',1)[1]) for s in (recipes/'flags.make').read_text().splitlines() if s.startswith('CXX_')],[])
link=shlex.split((recipes/'link.txt').read_text())
out=link.index('-o')+1
old=src/link[out]
index=link.index('CMakeFiles/llama.dir/llama-context.cpp.o')
def compile(name,cpp):
  obj=str(d/'context.o')
  output=d/name/'libllama.so.1'
  output.parent.mkdir(exist_ok=True)
  args=link[:]
  args[out]=str(output)
  args[index]=obj
  flags2=flags+['-ffile-prefix-map='+str(d/'llama.cpp')+'=llama.cpp']
  subprocess.run([args[0],*flags2,'-c',str(cpp),'-o',obj],cwd=src,check=True)
  subprocess.run([a for a in args if not a.startswith('-Wl,--dependency-file=')],cwd=src,check=True)
  Path(obj).unlink()
  print(name,hashlib.sha256(output.read_bytes()).hexdigest(),flush=True)
  return output
control=compile('control',build/ctx)
assert control.read_bytes()==old.read_bytes()
(d/'native').mkdir(exist_ok=True)
(d/ctx).parent.mkdir(parents=True,exist_ok=True)
copy(build/ctx,d/ctx)
copy('native/concurrent.patch',d/'native')
for name,extra in [('native/concurrent.patch',['-R']),(argv[2],[]),(d/'native/concurrent.patch',[])]:
  subprocess.run(['patch','--fuzz=0','--batch','-p1','-d',str(d),*extra],input=Path(name).read_bytes(),check=True)
compile('candidate',d/ctx)
