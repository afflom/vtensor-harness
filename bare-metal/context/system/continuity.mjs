// Derive both directions of an ordered product codec from the same type tree.
// The host ABI binds role names to typed values. Only ordinal locals reach Rust.
import assert from 'node:assert/strict';

const ports={
  authority:{contract:'digest',producer:'digest'},
  sequence:{history:'tokens',pending:'tokens'},
  layer:{memory:'vector',partial:'vector',history:'rows',conditioning:'rows',tail:'rows'},
  reference:{length:'word',address:'address'},
  address:{offset:'word',digest:'digest'},
  count:{value:'word'},
  lane:{value:'half'}
};
export const roles=method=>Object.keys(ports[method]);
const names=object=>Object.keys(object).sort();

function layout(type) {
  if(Array.isArray(type)) {
    assert.equal(type.length,2,'invalid list');
    const [kind,element]=type;
    assert.equal(kind,'sequence','unknown collection type');
    const inner=layout(element);
    return {type:'Vec<'+inner.type+'>',min:'size_of::<usize>()',
      extent:v=>inner.extent
        ? '('+v+').iter().try_fold(size_of::<usize>(),|n,item|n.checked_add('+inner.extent('item')+'))?'
        : 'size_of::<usize>().checked_add(('+v+').len().checked_mul('+inner.min+')?)?',
      encode:v=>'self.0.extend(('+v+').len().to_le_bytes());for item in '+v+' {'+inner.encode('item')+'}',
      decode:'{let n=usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap());'+
        'assert!(n<=self.0.len()/('+inner.min+'));'+(element==='token'?'assert!(n<=CONTEXT);':'')+
        '(0..n).map(|_|'+inner.decode+').collect::<Vec<_>>()}'
    };
  }
  if(type==='blake3')return {type:'[u8;32]',min:'32',
    encode:v=>'self.0.extend_from_slice('+v+');',
    decode:'<[u8;32]>::try_from(self.take(32)).unwrap()'};
  if(type==='coordinate')return {type:'Address',min:'size_of::<usize>()+32',
    encode:v=>'self.address(&('+v+').offset,&('+v+').digest);',
    decode:'{let (offset,digest)=self.address();Address{offset,digest}}'};
  const scalars={word:'usize',token:'usize',finite32:'f32',binary16:'f16'};
  assert.ok(Object.hasOwn(scalars,type),'unsupported scalar codec');
  const rust=scalars[type];
  const guard=v=>type==='finite32'?'assert!(('+v+').is_finite());':
    type==='token'?'assert!('+v+'<lex::count());':'';
  return {type:rust,min:'size_of::<'+rust+'>()',
    encode:v=>guard('*'+v)+'self.0.extend(('+v+').to_le_bytes());',
    decode:'{let x='+rust+'::from_le_bytes(self.take(size_of::<'+rust+'>()).try_into().unwrap());'+guard('x')+'x}'};
}

// The SDK requires typed slots. Their order on the wire is declared separately
// so a permutation changes both directions and the checkpoint identity.
export function codec(contract,observation,stream) {
  if(observation!==undefined)assert.deepEqual(observation,['authority','contract']);
  assert.deepEqual(names(contract),['domain','endian','records','types','wordBits']);
  assert.match(contract.domain,/^uor:\/\/.+/);
  assert.equal(contract.endian,'little','unsupported byte order');
  assert.equal(contract.wordBits,64,'unsupported coordinate width');
  const {types,records}=contract;
  assert.deepEqual(names(records),names(ports),'unbound record');
  const expected={digest:'blake3',tokens:['sequence','token'],vector:['sequence','finite32'],
    word:'word',address:'coordinate',half:'binary16'};
  expected.rows=['sequence',expected.vector];
  assert.deepEqual(types,expected,'incompatible state representation');
  const write=[],read=[],sizes=[];
  for(const [method,abi] of Object.entries(ports)) {
    const fields=records[method];
    assert.ok(Array.isArray(fields),'expected ordered record');
    const roles=Object.keys(abi);
    assert.deepEqual(fields.map(f=>f[0]).sort(),names(abi),'incomplete record');
    const order=fields.map(pair=>{
      assert.equal(pair.length,2);
      const [role,key]=pair;
      assert.equal(abi[role],key,'incorrect field domain');
      return roles.indexOf(role);
    });
    const slots=roles.map(k=>layout(types[abi[k]]));
    const args=slots.map(({type},i)=>'a'+i+':&'+type);
    write.push('fn '+method+'(&mut self,'+args.join(',')+'){',
      ...order.map(i=>slots[i].encode('a'+i)),'}');
    // The same field permutation determines the encoded length and its
    // bytes. Fixed-size lists need only their cardinality. Ragged shapes
    // visit the component lengths, never the scalar contents.
    if(stream){
      const dynamic=slots.some(slot=>slot.extent);
      const terms=order.map(i=>slots[i].extent?.('a'+i)??slots[i].min);
      const result=terms.reduce((sum,v)=>sum+'.checked_add('+v+')?','0usize');
      sizes.push('fn '+method+'('+(dynamic?args.join(','):'')+')->Option<usize>{Some('+result+')}');
    }
    const output=roles.map((role,i)=>{
      const value='a'+i;
      return method===observation?.[0]&&role===observation[1]?'resident::resolve_contract('+value+')':value;
    });
    read.push('fn '+method+'(&mut self)->('+slots.map(x=>x.type).join(',')+',){',
      ...order.map(i=>'let a'+i+'='+slots[i].decode+';'),
      '('+output.join(',')+',)}');
  }
  return ['const _:()=assert!(usize::BITS=='+contract.wordBits+');',
    ...(stream?['struct Extent;','impl Extent {',...sizes,'}']:[]),
    stream?"impl Record<'_> {":'impl Record {',...write,'}',"impl Scan<'_> {",...read,'}',''].join('\n');
}

// The installation identity includes host tooling and release provenance.
// The continuation relation binds numerical/causal semantics, wire layout,
// grants, and the as-yet trusted implementations of those operations.
export function stateIdentity({model,weights,program,authority,artifacts},kappa,canonicalJson) {
  const {implementation,runtime,...semantics}=program;
  const {platform,...relations}=runtime;
  for(const address of [model,weights,implementation,platform])
    assert.match(address,/^blake3:[a-f0-9]{64}$/);
  codec(semantics.continuation);
  assert.ok(authority.grants.length && Object.keys(artifacts).length,'missing state evidence');
  for(const address of Object.values(artifacts))assert.match(address,/^blake3:[a-f0-9]{64}$/);
  return kappa(Buffer.from(canonicalJson({
    model,weights,semantics,relations,authority,artifacts
  })));
}
