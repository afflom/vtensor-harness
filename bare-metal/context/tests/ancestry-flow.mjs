// Independent recovery of the ordered prefix relation, including its
// observations, movement between epochs and optional early exits.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {inspectRegions} from './resolution-flow.mjs';

const module='.local/system/ancestry.rs',adapter='src/paths.rs';
const methods=['default','len','get','touch','terminal','resolve','publish','trim','prune'];
const syntax={
  edges:{emptyEdges:'BTreeMap::new()',edges:'@.edges'},
  ordered:{emptyOrder:'BTreeSet::new()',order:'@.order'},
  extent:{zero:'0',next:'@.next',bytes:'@.bytes',length:'@.len()',matched:'@.matched',
    one:'1',add:'@.checked_add(@).unwrap()',charge:'@.charge'},
  index:{initial:'Self{edges:@,order:@,next:@,bytes:@}'},
  edge:{pair:'(@,@)'},key:{key:'&@'},
  'optional:node':{lookup:'@.get(@)'},
  'optional:mutable':{lookupMut:'@.get_mut(@)',held:'Some(@)',access:'@.touch(@,@)'},
  mutable:{present:'@?'},epoch:{last:'@.last'},
  flag:{changed:'@!=@',erase:'@.remove(@)',insert:'@.insert(@)',sameWords:'@.eq(@)',
    exceeds:'@>@',pinned:'@==@',equal:'@==@'},
  prefix:{id:'@.id',root:'ROOT',tip:'@.tip',live:'@.live',identity:'Prefix(@)'},
  reverse:{descending:'Reverse(@)'},rank:{rank:'(@,@,@)'},reference:{rankKey:'&@'},
  effect:{require:'assert!(@)',removeRank:'assert!(@)',placeRank:'assert!(@)',stamp:'@=@',
    moveTip:'@=@',increment:'@+=@',remember:'@=@',attach:'@=@',issue:'@=@',account:'@=@',
    publish:'@.insert(@,@)',settle:'@.prune(@,@)',debit:'@-=@'},
  'optional:value':{output:'@.readout',owned:'Some(@)'},
  'optional:borrowed':{view:'@.as_ref()',absent:'None',selected:'@.readout',found:'Some(@)',borrow:'&@'},
  borrowed:{available:'@?',shared:'@'},
  outcome:{outcome:'(@,@)'},
  'optional:prefix,borrowed':{confirmed:'Some(@)',terminal:'@.terminal(@,@,@)'},
  cursor:{cursor:'Resolution{matched:@,tip:@,live:@,readout:@}'},
  'optional:&symbol,each:&symbol':{split:'@.split_last()'},
  scalars:{scalars:'@.iter()'},word:{bits:'@.to_bits()'},words:{words:'@.map(@)'},
  entry:{node:'Node{@,@,@,last:@,@}',remove:'@.remove(@).unwrap()'},
  'optional:epoch':{unrestricted:'None',guard:'Some(@)'}
};
const grammar=new Map();
for(const [type,terms] of Object.entries(syntax))for(const [op,syntax] of Object.entries(terms)){
  assert.ok(!grammar.has(op));
  grammar.set(op,{type,syntax});
}
const language={methods,grammar,prefix:'ancestry',references:{prefix:0,split:0},
  functions:{projection:['conversion','|v|','',['v']]},
  calls:{access:'touch',terminal:'terminal',settle:'prune'}};

function tokens(source){
  const parts=source.replace(/\/\/[^\n]*/g,'').match(/\w+|::|->|=>|==|!=|\+=|-=|\S/g);
  return parts.filter((t,i)=>!(t===','&&['}',')'].includes(parts[i+1])));
}
export function recoverAncestry(kappa,rule,files,receipt){
  const dirs=readdirSync('checks').map(name=>'checks/'+name+'/')
    .filter(dir=>existsSync(dir+'continuation.json')&&kappa(readFileSync(dir+'continuation.json'))===rule.evidence);
  assert.equal(dirs.length,1);
  const archive=JSON.parse(readFileSync(dirs[0]+'continuation.json'));
  const old=readFileSync(dirs[0]+'paths.rs','utf8');
  const hash=s=>kappa(Buffer.from(s));
  assert.equal(hash(old),archive.artifacts[adapter]);
  assert.equal(archive.modelKappa,receipt.modelKappa);
  const offset=old.indexOf('impl<T>');
  assert.ok(offset>0);
  assert.equal(files[adapter],old.slice(0,offset)+'include!("../'+module+'");\n');
  const prior=tokens(old.slice(offset)),current=tokens(files[module]);
  assert.deepEqual(current,prior,'changed prefix relation');
  const proof={prior:hash(old),adapter:hash(files[adapter]),unit:hash(files[module]),
    count:current.length,resolution:rule.resolution};
  assert.equal(proof.adapter,receipt.artifacts[adapter]);
  assert.equal(proof.unit,receipt.artifacts[module]);
  assert.deepEqual(proof,receipt.witness.ancestry);
  return proof;
}
export function inspectAncestry({graphs,authority},source,bind,root){
  const phases=Object.fromEntries(methods.map(k=>[k,{entry:'held',exit:'held',steps:authority[k]??{}}]));
  return inspectRegions({graphs,authority:phases},source,bind,root,language);
}
export function ancestryFlow(bind,kappa,decoder,files,receipt){
  const rule=decoder.execution.equivalence.substitutions.ancestry;
  assert.equal(rule.relation,'interned ancestry');
  const witness=recoverAncestry(kappa,rule,files,receipt);
  const root=bind('ancestry.domain',{evidence:rule.evidence,authority:rule.domain.authority},
    ['continuity.ancestry','frontier.closed']);
  const {proof,ends}=inspectAncestry(rule.domain,files[module],bind,root);
  assert.equal(kappa(Buffer.from(JSON.stringify([proof,files[module]]))),rule.resolution);
  return bind('ancestry.closed',witness,ends);
}
