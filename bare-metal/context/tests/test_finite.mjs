// Independent effect comparison of the physical adapter, SDK and
// declared finite graph. No reference to Rust's enum layout or its niches.
import {finiteFunction,projection} from '../system/protocol.mjs';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

export function challengeController({states,events,cells},sdk,controller){
  const dir=mkdtempSync(join(tmpdir(),'prism-domain-'));
  try{
    const fixture=[[[0,-1],[1,2]],[[2,1],[-1,0]]];
    const kernel=finiteFunction('sample',[2,2,2],3,fixture);
    const law=projection([2,2,2],3,fixture);
    const changed=structuredClone(fixture);
    changed[1][1][1]=-1;
    const replacement=projection([2,2,2],3,changed);
    assert.notEqual(law.key,replacement.key);
    assert.deepEqual(law.manifest,replacement.manifest);
    assert.ok(kernel.includes(law.key.split(':')[1]));
    assert.equal(kernel.replaceAll('sample','renamed'),finiteFunction('renamed',[2,2,2],3,fixture));
    assert.equal(law.manifest.steps.filter(s=>s.operation==='bound').length,law.shape.length);
    const [read]=law.manifest.steps.filter(s=>s.operation==='read');
    assert.deepEqual(law.manifest.outputs,read.results);
    for(const bad of [[],[...fixture,fixture[0]],[[[0,-1]],fixture[1]],
      [[[3,-1],[1,2]],fixture[1]],[[[-2,-1],[1,2]],fixture[1]]])
      assert.throws(()=>finiteFunction('sample',[2,2,2],3,bad));
    const body=[
      'mod lifecycle {',sdk,'}',
      'mod protocol {',controller,
      'pub fn verify(){',
      'let states=['+states.map(x=>'State::'+x)+'];',
      'let events=['+events.map(x=>'Event::'+x[0].toUpperCase()+x.slice(1))+'];',
      'let relation='+JSON.stringify(cells)+';',
      'for (s,&initial) in states.iter().enumerate(){',
      ' for (e,&event) in events.iter().enumerate(){',
      '  let mut actual=initial;',
      '  let updated=actual.step(event).map(|_|actual);',
      '  let expected=usize::try_from(relation[s][e]).ok().map(|j|states[j]);',
      '  assert_eq!(updated,expected);',
      '  assert_eq!(resolve(initial,event),expected);',
      '  assert_eq!(actual,expected.unwrap_or(initial));',
      ' }',
      ' for bad in [events.len(),usize::MAX]{assert_eq!(prism_transition(s,bad),states.len());}',
      '}',
      'for bad in [states.len(),usize::MAX]{assert_eq!(prism_transition(bad,0),states.len());}',
      '}}',kernel,
      'fn main(){protocol::verify();',
      'let expected='+JSON.stringify(fixture)+';',
      'for (i,m) in expected.iter().enumerate(){for (j,r) in m.iter().enumerate(){',
      'for (k,&v) in r.iter().enumerate(){assert_eq!(sample(i,j,k),usize::try_from(v).unwrap_or(3));}}}',
      '}'
    ].join('\n');
    const path=join(dir,'check.rs'),bin=join(dir,'check');
    writeFileSync(path,body);
    execFileSync('rustc',['--edition=2021','-Adead-code',path,'-o',bin]);
    execFileSync(bin,[]);
  }finally{rmSync(dir,{recursive:true,force:true});}
}
