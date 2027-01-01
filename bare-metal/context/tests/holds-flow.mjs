// Link each observed activation to a single physical reader and a single
// admitted immutable scope. An activation log is not evidence of a DMA join.
import assert from 'node:assert/strict';

export function lending(bind,rule,receipt,plan,prior){
  assert.deepEqual(rule,receipt.witness.lease);
  const {adapter,unit,current,projection,domain}=rule;
  assert.equal(adapter,'src/resident.rs');
  assert.equal(unit,'.local/system/holds.rs');
  const replacement=receipt.witness.algebra?.bindings[adapter];
  if(replacement)assert.deepEqual(replacement,[current,receipt.artifacts[adapter]]);
  else assert.equal(receipt.artifacts[adapter],current);
  assert.equal(receipt.artifacts[unit],projection);
  assert.equal(plan.holds.address,projection);
  assert.equal(domain.access,'immutable');
  assert.match(domain.kernel,/^blake3:[0-9a-f]{64}$/);
  const definition=bind('lending.program',{domain,projection,current},[prior]);
  return (name,text,trace)=>{
    const lines=text.split('\n');
    const unique=prefix=>{
      const matches=lines.filter(line=>line.startsWith(prefix+' '));
      assert.equal(matches.length,1,name+' '+prefix);
      return matches[0];
    };
    const surface=unique('SURFACE');
    assert.equal('blake3:'+surface.split(' ')[1],receipt.surfaceId);
    const kernel=unique('LENDING');
    assert.equal(kernel,'LENDING '+domain.kernel);
    assert(lines.indexOf(surface)<lines.indexOf(kernel));
    assert(lines.indexOf(kernel)<lines.indexOf(unique('COORDINATES')));
    return bind('lending.'+name.replaceAll('/','.'),{trace,kernel:domain.kernel},[definition]);
  };
}
