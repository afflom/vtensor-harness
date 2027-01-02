import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,readdirSync} from 'node:fs';
import {link} from '../prism/obligations/volume.mjs';
import {backing} from '../prism/obligations/backing.mjs';
import {checkBundle} from '../tools/image/check-bundle.mjs';
import {seal} from '../tools/backing/seal.mjs';
import {archive} from '../tools/backing/archive.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');
test('page evidence partitions exactly the union, including shared and partial pages',()=>{
  const {partition}=backing();
  const size=7,page=3;
  const bits=x=>Array.from({length:Math.ceil(size/page)},(_,i)=>(x>>i)&1);
  const spans=[{start:4,end:7},{start:0,end:1},{start:2,end:5},{start:2,end:3}];
  for(let a=0;a<2**bits(0).length;a++)for(let b=0;b<2**bits(0).length;b++){
    const before=bits(a),after=bits(b);
    const result={bytes:0,pages:3,retained:0,lost:0,arrived:0,absent:0};
    for(let x=0;x<size;x++){
      if(!spans.some(({start,end})=>start<=x&&x<end))continue;
      const i=Math.floor(x/page);
      result.bytes++;
      result[before[i]?(after[i]?'retained':'lost'):(after[i]?'arrived':'absent')]++;
    }
    assert.deepEqual(partition(spans,size,page,before,after),result);
  }
  assert.throws(()=>partition(spans,size,page,[],bits(0)),/geometry/);
  assert.throws(()=>partition(spans,size,page,[2,0,0],bits(0)),/page state/);
  assert.throws(()=>partition([{start:0,end:size+1}],size,page,bits(0),bits(0)),/interval/);
});

function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'prism-pax-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const folder=join(root,'grant'),site=join(folder,'site'),image=join(folder,'prism.img');
  mkdirSync(site,{recursive:true});
  const bodies=['Xabc','Ydef'];
  const model={root:'test',shards:bodies.map(s=>({bytes:s.length,sha256:sha(s)}))};
  const volume={root:model.root,start:1,bytes:6,size:9};
  const plan=link(model,volume,{sources:bodies.map(sha),regions:[[0,1,1,3],[3,0,1,3]]});
  const catalog=JSON.stringify({...plan,headers:sha('XY')});
  const pin={volume,relation:plan.relation,headerBytes:2,catalogBytes:catalog.length,catalog:sha(catalog)};
  writeFileSync(join(site,'headers.bin'),'XY');
  writeFileSync(join(site,'catalog.json'),catalog);
  writeFileSync(image,'!defabc??');
  writeFileSync(join(folder,'unsafe'),'private');
  return {root,folder,image,pin,model,proof:seal(folder,pin,model)};
}

test('one standard browser archive survives removal of every input and carries no adjacent data',t=>{
  const {root,folder,image,pin,model,proof}=fixture(t);
  t.mock.method(globalThis,'fetch',()=>assert.fail('Network dependency'));
  const target=join(root,'release.tar');
  const result=archive(folder,target,proof,pin,model);
  assert.equal(proof.sha256,sha('defabc'));
  assert.equal(result.operandBytes,pin.volume.bytes);
  const payload=readFileSync(target);
  assert.equal(result.sha256,sha(payload));
  assert.equal(result.bytes,payload.length);
  assert.throws(()=>archive(folder,target,proof,pin,model),/already exists/);
  writeFileSync(image,'#defabc!!');
  assert.deepEqual(archive(folder,join(root,'second.tar'),proof,pin,model),result);
  rmSync(folder,{recursive:true});
  const out=join(root,'out');
  mkdirSync(out);
  execFileSync('tar',['-xf',target,'-C',out]);
  assert.deepEqual(checkBundle(out,pin,model).certificate,proof.result.certificate);
  assert.equal(readFileSync(join(out,'model/prism.img'),'latin1'),'\x00defabc\x00\x00');
  assert(!readdirSync(join(out,'model')).includes('unsafe'));
});

test('archive publication requires the same numerical content, placement and source',t=>{
  const {root,folder,image,pin,model,proof}=fixture(t);
  const run=()=>archive(folder,join(root,'bad.tar'),proof,pin,model);
  assert.throws(()=>archive(folder,join(root,'bad.tar'),proof,{...pin,relation:'other'},model));
  writeFileSync(image,'!defabQ??');
  assert.throws(run,/Command failed/);
  assert.throws(()=>seal(folder,pin,model));
  assert.deepEqual(readdirSync(root),['grant']);
});

test('Prism binds the browser delivery and independent physical observations',async()=>{
  const {verify,inspect}=await import('../tools/backing/verify.mjs');
  const dir='prism/backing';
  const read=name=>JSON.parse(readFileSync(join(dir,name+'.json')));
  const run=read('first');
  inspect(run);
  run.first.demand.retained++;
  assert.throws(()=>inspect(run));
  assert.equal(await verify(dir),read('equivalence').checkpoint.checkpointKappa);
});
