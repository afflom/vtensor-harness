import {readFileSync} from 'node:fs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {applyPlanes} from '../src/prism/plane-kernel.mjs';
import {planeProvider,planeDomain} from '../src/prism/planes.mjs';
import {residency} from '../src/prism/residency.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import assert from 'node:assert/strict';
import trunk from '../prism/trunk.json' with {type:'json'};
import layers from '../prism/decoder-operands.json' with {type:'json'};
import reference from '../prism/equations-trunk.json' with {type:'json'};
import candidate from '../prism/planes-trunk.json' with {type:'json'};

export function* planeCases(){
  function guest(name,control){
    const bytes=readFileSync('dist/'+name+'.wasm');
    assert.equal(kappa(bytes),control.activation);
    return activationGraph(bytes,process.availableMemory(),nonlinearLaws);
  }
  const old=guest('equations',reference),current=guest('planes',candidate);
  const attention=trunk.parameters.attention,muse=layers.muse.config;
  const shapes=[
    [attention,attention.d,attention.rotary,attention.heads],
    [attention,attention.d,attention.rotary,attention.groups],
    [attention,attention.idx,attention.rotary,attention.idxHeads],
    [muse,muse.d,muse.d,muse.heads],
    [muse,muse.d,muse.d,muse.groups]
  ];
  const bits=Int32Array.BYTES_PER_ELEMENT*8;
  const positions=new Set([0,1,...candidate.steps.map((_,i)=>i),muse.window-1,muse.window,
    2**(bits-1)-1]);
  for(const [model,width,dim,heads] of shapes){
    const {theta}=model;
    const advanced=model===attention;
    for(const position of positions){
      const input=Float32Array.from({length:width*heads},(_,i)=>Math.sin(i+position));
      input[0]=-0;input[dim/2]=0;
      const weights=new Float32Array(dim),half=dim/2;
      let expected;
      if(advanced){
        current.phase(theta,position,weights);
        expected=old.spectrum(input,width,dim,theta,position);
      }else{
        // Recompute each complete output from the prior scalar definition.
        expected=input.slice();
        const f=Math.fround;
        for(let j=0;j<half;j++){
          const angle=f(position*f(theta**(-2*j/dim)));
          const c=weights[j]=f(Math.cos(angle)),s=weights[j+half]=f(Math.sin(angle));
          for(let i=j;i<input.length;i+=width){
            expected[i]=f(input[i]*c)-f(input[i+half]*s);
            expected[i+half]=f(input[i]*s)+f(input[i+half]*c);
          }
        }
      }
      const plane=planeDomain(advanced?'spectrum':'rotary',{width:'width',dimensions:'dim'},
        {theta,width,dim},nonlinearLaws.spectrum);
      const provider=planeProvider(residency(weights.byteLength));
      const actual=provider.execute({plane,position,kernels:current},input);
      const inplace=input.slice();
      applyPlanes(inplace,width,weights,inplace);
      for(const data of [actual,inplace])assert.deepEqual(new Uint32Array(data.buffer),new Uint32Array(expected.buffer));
      yield {width,input,weights,expected,position,advanced};
    }
  }
}
