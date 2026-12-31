// Inverse of the admitted ledger projection. Split the actual compiled
// module at method boundaries and read its data and control dependencies.
// The reference lexer, signatures and grammar are independent of lowering.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {inspectRegions} from './resolution-flow.mjs';

const adapter='src/reuse.rs',unit='.local/system/residency.rs';
const methods=['contains','inventory','ready','get','input_charge','result_charge','retain','settle'];
const physical={
  owners:{owners:'@.inputs'},index:{index:'@.operators'},
  extent:{shared:'@.shared_bytes',charge:'@.charged',count:'@.len()',keyExtent:'@.bytes()',
    valueExtent:'@.bytes()',required:'@.unwrap()',vector:'size_of::<Vec<f32>>()',
    word:'size_of::<usize>()',ownerLayout:'size_of::<Input>()',keyLayout:'size_of::<Key>()',
    itemLayout:'size_of::<Product>()',opLayout:'size_of::<Operator>()',counters:'2',
    multiply:'@*@',plus:'@+@',less:'@-@',free:'@.saturating_sub(@)',
    keyCharge:'Self::input_charge(@)',outputCharge:'Self::result_charge(@)',zero:'0',unit:'1',
    backing:'@.bytes',length:'@.len()',split:'@.div_ceil(@)',stored:'@.bytes',group:'(@)',
    scale:'usize::MAX',deref:'*@'},
  epoch:{epoch:'@.epoch',last:'@.last',advance:'@.checked_add(@).unwrap()'},
  address:{address:'&@'},flag:{registered:'@.contains_key(@)',some:'@.is_some_and(@)',
    known:'@.contains_key(@)',exceeds:'@>@',fits:'@<=@',not:'!@',either:'@||@',
    price:'@(@,@)',yes:'true',no:'false',vacant:'@.is_empty()',equal:'@==@'},
  'optional:owner':{find:'@.get(@)',lookup:'@.get_mut(@)'},
  owner:{present:'@?',current:'@.get()',owner:'Input{bytes:@,results:@}',
    acquire:'@.or_insert_with(@)',expectOwner:'@.get_mut(@).unwrap()'},
  members:{members:'@.results',empty:'BTreeMap::new()'},
  'optional:item':{seek:'@.get_mut(@)'},
  item:{found:'@?',item:'Product{output:@,@,@,last:@,uses:@}',remove:'@.remove(@).unwrap()'},
  uses:{uses:'@.uses',nextUse:'@.saturating_add(@)',initial:'1'},
  effect:{visit:'@=@',touch:'@=@',unique:'assert!(@,"duplicate result",)',publish:'@.insert(@,@)',
    increment:'@+=@',clear:'@.clear()',reset:'@.clear()',assign:'@=@',append:'@.push(@)',
    debit:'@-=@',retire:'@.remove(@)',forget:'@.remove(@)'},
  payload:{payload:'@.output',encode:'@.store(@)'},borrowed:{reference:'&@'},value:{load:'T::load(@)'},
  'optional:value':{deliver:'Some(@)'},'extent extent':{product:'(@,@)'},
  grant:{allocation:'crate::platform::charge(@)'},owned:{clone:'@.clone()'},entry:{entry:'@.entry(@)'},
  status:{snapshot:'&@'},slot:{slot:'@.entry(@)'},counter:{ensure:'@.or_default()',ownersLeft:'@.get_mut(@).unwrap()'},
  list:{list:'Vec::new()'},'each:key,owner':{inputs:'&@'},'each:&operator,item':{results:'&@'},
  ticks:{cost:'@.cost'},duration:{ticks:'u128::from(@)'},frequency:{frequency:'@ as u128'},
  benefit:{benefit:'@*@'},size:{size:'@ as u128'},distance:{distance:'@-@',interval:'(@)'},
  span:{span:'@ as u128'},rent:{rent:'@*@'},scaled:{scaled:'@.saturating_mul(@)'},
  priority:{ratio:'@/@'},ordinal:{ordinal:'@.len()'},rank:{tuple:'(@,@,@,@,@)'},
  reverse:{minimum:'Reverse(@)'},queue:{order:'BinaryHeap::from(@)'},key:{borrow:'&@'}
};
const grammar=new Map();
for(const [type,expressions] of Object.entries(physical))for(const [op,syntax] of Object.entries(expressions)){
  assert.ok(!grammar.has(op));
  grammar.set(op,{type,syntax});
}
const language={
  methods,prefix:'store',grammar,
  calls:{keyCharge:'input_charge',outputCharge:'result_charge'},
  functions:{create:['builder','||','',[]],predicate:['test','|x|','',['x']]},
  references:{results:0},variants:{empty:'Entry::Vacant',full:'Entry::Occupied'},
  preamble:{retain:'use alloc::collections::btree_map::Entry;'}
};
function lex(text){
  const parts=text.replace(/\/\/[^\n]*/g,'').match(/"[^"]*"|\w+|::|->|=>|==|\|\||\+=|-=|<=|\S/g);
  return parts.filter((part,i)=>!(part===','&&[')', '}'].includes(parts[i+1])));
}
export function recoverStore(kappa,rule,files,receipt){
  const matches=readdirSync('checks').map(x=>'checks/'+x+'/continuation.json')
    .filter(p=>existsSync(p)&&kappa(readFileSync(p))===rule.evidence);
  assert.equal(matches.length,1);
  const prior=JSON.parse(readFileSync(matches[0]));
  assert.equal(prior.modelKappa,receipt.modelKappa);
  const original=readFileSync(matches[0].replace('continuation.json','reuse.rs'),'utf8');
  const hash=s=>kappa(Buffer.from(s));
  assert.equal(hash(original),prior.artifacts[adapter]);
  const before=original.slice(0,original.indexOf('impl Products {'));
  assert.equal(files[adapter],before+'include!("../'+unit+'");\n');
  const tokens=lex(files[unit]);
  assert.deepEqual(tokens,lex(original.slice(before.length)),'store behavior changed');
  const proof={prior:hash(original),adapter:hash(files[adapter]),unit:hash(files[unit]),
    count:tokens.length,resolution:rule.resolution};
  assert.deepEqual(receipt.witness.residency,proof);
  assert.equal(proof.unit,receipt.artifacts[unit]);
  assert.equal(proof.adapter,receipt.artifacts[adapter]);
  return proof;
}
export function inspectStore({graphs,authority},source,bind,root){
  const phases=Object.fromEntries(methods.map(name=>[name,{entry:'held',exit:'held',steps:authority[name]??{}}]));
  return inspectRegions({graphs,authority:phases},source,bind,root,language);
}
export function storeFlow(bind,kappa,decoder,files,receipt){
  const rule=decoder.execution.equivalence.substitutions.residency;
  assert.equal(rule.relation,'shared backing');
  const witness=recoverStore(kappa,rule,files,receipt);
  const root=bind('store.domain',{authority:rule.domain.authority,evidence:rule.evidence},
    ['continuity.residency','product.closed']);
  const {proof,ends}=inspectStore(rule.domain,files[unit],bind,root);
  assert.equal(kappa(Buffer.from(JSON.stringify([proof,files[unit]]))),rule.resolution);
  return bind('store.closed',witness,ends);
}
