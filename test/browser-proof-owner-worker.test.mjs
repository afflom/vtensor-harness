// Exercise the complete compiled gather, the generated proof port, the
// shared WASM ownership program and the allocator together. Hold one
// delegated reply across the other write. No synthetic proof is issued.
import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveObjectURL} from 'node:buffer';
import {readFileSync} from 'node:fs';
import {prelude as residual} from '../tools/proof-owner/lower.mjs';
import {prelude as physical} from '../tools/proof-owner/placement.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

const suite=readFileSync(new URL('./browser-pins.test.mjs',import.meta.url),'utf8');
function code(begin,end){
  const a=suite.indexOf(begin),b=suite.indexOf(end,a);
  assert(a>=0&&b>a);
  return suite.slice(a,b);
}
const fixture=Function('assert',code('function fixture(','const rows=')+';return fixture;')(assert);
const experts=Function('kappa','viewAddress',code('function experts(','test(')+';return experts;')(kappa,viewAddress);
for(const [name,compile] of Object.entries({residual,physical})){
  const program=await compile();
  for(const damage of [false,true]){
    test(name+' joins the exact delegated receipt before '+(damage?'rejection':'publication'),async()=>{
      const hold=Promise.withResolvers(),posted=Promise.withResolvers();
      class Port{
        constructor(url){
          const self={postMessage:(data,transfer)=>{
            const result=structuredClone(data,{transfer});
            if(result.buffer){
              posted.resolve();
              if(damage)result.relative++;
              hold.promise.then(()=>this.onmessage({data:result}));
            }else this.onmessage({data:result});
          }};
          this.start=resolveObjectURL(url).text().then(script=>{
            Function('self',script)(self);return self;
          });
        }
        postMessage(data){
          const message=structuredClone(data);
          this.start.then(port=>port.onmessage({data:message})).catch(e=>this.onerror(e));
        }
        terminate(){}
      }
      const host=Function('Worker',program+';return PrismFrame;')(Port);
      await host.payloadReady;
      const data=Uint32Array.of(711,922,55,68,55);
      const stride=data.BYTES_PER_ELEMENT;
      const read=experts(data),issued=[];
      const count=2,grant=async(...args)=>({...await read(...args),lanes:count,spare:0,capacity:data.byteLength});
      const {pool,words,run}=fixture(data.byteLength,grant,r=>issued.push(r),host);
      await run([0,stride],[1,1,0,0,0]);
      pool.unlock();
      const before=pool.stats();
      const first=Array.from(words.slice(0,3));
      const next=run([2*stride,3*stride,4*stride],[0,0,1,1,1]);
      await Promise.race([posted.promise,next.then(()=>assert.fail('early publication'))]);
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(issued.length,1);
      assert.deepEqual([...words.slice(0,3)],first);
      assert.equal(pool.stats().operandCommittedBytes,before.operandCommittedBytes);
      assert.throws(()=>pool.unlock(),/lease/);
      hold.resolve();
      if(damage){
        await assert.rejects(next,/Invalid concurrent proof/);
        assert.equal(issued.length,1);
        assert.deepEqual([...words.slice(0,3)],first);
        assert.equal(pool.stats().operandAbandonedBytes,2*stride);
      }else{
        await next;
        assert.equal(issued.length,2);
        assert.equal(words[0],words[2]);
        assert.notEqual(words[0],words[1]);
        assert.equal(words[words[0]/stride],data[2]);
        assert.equal(words[words[1]/stride],data[3]);
        pool.unlock();
        const after=pool.stats();
        assert.equal(after.operandShares,1);
        assert.equal(after.operandCommittedBytes,before.operandCommittedBytes+2*stride);
        assert.equal(after.operandPins,after.operandDrains);
        assert.equal(after.demandProofJobs,1);
      }
      pool.resize(0);
      assert.equal(pool.stats().poolLiveBytes,0);
    });
  }
}
