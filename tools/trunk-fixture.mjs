import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import manifest from '../prism/qwen.json' with {type:'json'};
import {filenames} from './probe-browser.mjs';

export function fixture(dir,{parameters:p,operands},trial){
  const {attention:a,embedding:e}=p;
  const settings={...p,att_d:a.d,att_heads:a.heads,att_groups:a.groups,idx:a.idx,idxHeads:a.idxHeads,
    top:a.top,rotary:a.rotary,theta:a.theta,ngram:e.ngram,perOrder:e.perOrder,eos:e.eos,ple_kernel:e.kernel};
  for(const [name,values] of Object.entries({buckets:e.buckets,offsets:e.offsets,
    multiplier:e.multipliers,pool:p.compression}))for(const [j,v] of values.entries())settings[name+j]=v;
  const sources=new Map(manifest.shards.map(({sha256},i)=>[sha256,filenames[i]]));
  mkdirSync(join(dir,'reference'),{recursive:true});
  writeFileSync(join(dir,'settings.txt'),Object.entries(settings).filter(([,v])=>typeof v==='number')
    .map(([k,v])=>k+' '+v).join('\n')+'\n');
  writeFileSync(join(dir,'weights.txt'),operands.map(w=>[w.name,JSON.stringify(sources.get(w.source)),w.offset,
    w.format,w.bytes,...w.shape].join(' ')).join('\n')+'\n');
  writeFileSync(join(dir,'prompt.txt'),trial.join(' ')+'\n');
}
