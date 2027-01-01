// A source view belongs to the physical read, never to the demand for
// its result. Specialize only after closing the complete caller relation.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {demand} from '../../prism/obligations/demand.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {lowerTransport,fields as prior} from '../joins/lower.mjs';
import {relations} from '../joins/relations.mjs';
import {prelude as bundle,replace} from '../ready/lower.mjs';
import verifier from '../../prism/verifier.json' with {type:'json'};

export const extra={
  'vtensor.transport.opened_views':'openedViews',
  'vtensor.transport.joined_views':'joinedViews',
  'vtensor.transport.requested_views':'requestedViews',
  'vtensor.transport.opened_bytes':'openedBytes'
};
export const fields={...prior,...extra};
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const original=lowerTransport(read('../ready/transport.mjs'),relations());
const catalog=read('../../src/prism/gather.mjs');
const expression=catalog.match(/const blob=proof\?\.blob \?\? (Blob\.prototype\.slice\.call\(source,relative,relative\+stride\));/)[1];
const leaf=['leaf'],use=['leaf','incidence'];
export const plan=demand({
  axes:use,
  sources:[['address','coordinate','immutable',leaf],['issued','ownership','state',leaf],
    ['scope','authority','seed',use],['drain','release','seed',[]]],
  instructions:{
    match:{inputs:['coordinate','ownership'],output:'obligation',law:identity(original)},
    acquire:{inputs:['obligation'],output:'bytes',law:identity({expression,source:identity(catalog)})},
    check:{inputs:['bytes'],output:'verified',law:verifier.source},
    join:{inputs:['verified'],output:'barrier',reduce:true,law:identity(read('../pins/owner.mjs'))},
    publish:{inputs:['verified','barrier','authority','release'],output:'lease',law:identity(catalog)}
  },
  nodes:{claim:['match','address','issued'],physical:['acquire','claim'],value:['check','physical'],
    all:['join',leaf,'value'],view:['publish','value','all','scope','drain']},
  observations:[['view','lease',use]]
});
const {steps,roots,release}=plan.manifest;
const view=steps[roots[0].step];
const [value,barrier]=view.args.map(ref=>steps[ref.step]);
const physical=steps[value.args[0].step],claim=steps[physical.args[0].step];
assert.equal(barrier.args[0].step,value.step);
assert.deepEqual(barrier.bound,physical.axes);
assert.deepEqual(claim.axes,view.axes.slice(0,-1));
assert.deepEqual(release[physical.step],[claim.step]);
assert.deepEqual(release[view.step],[value.step,barrier.step]);
assert.deepEqual(physical.axes,value.axes);

// The existing transport already branches on exact ownership after match
// or withdrawal. Move the sole consumer's expression into its unresolved arm.
export function transportSource(source=original){
  assert.equal(source,original);
  const open=expression.replace('(source,','(source.source,');
  let code=replace(source,'const stats={issuedBytes:0','const stats={'+Object.values(extra).map(k=>k+':0').join(',')+',issuedBytes:0');
  code=replace(code,'const blob='+open+';', 'const blob='+open+';stats.openedViews++;stats.openedBytes+=stride;');
  code=replace(code,'if(!job)return new Uint8Array(await read(span.blob));',`stats.requestedViews++;
    if(!job){
      const {relative}=span;
      const blob=${open};
      stats.openedViews++;stats.openedBytes+=stride;
      return new Uint8Array(await read(blob));
    }`);
  code=replace(code,'stats.joinedBytes+=stride;', 'stats.joinedViews++;stats.joinedBytes+=stride;');
  assert(!code.includes('span.blob'));
  return code;
}
export function project(text){
  text=replace(text,'const blob='+expression+';','');
  text=replace(text,'spans.set(payload,{relative,blob,proof});','spans.set(payload,{relative,proof});');
  text=replace(text,'const {relative,blob,proof}=spans.get(key);','const {relative,proof}=spans.get(key);');
  const body=text.slice(text.indexOf('async function materialize('),text.indexOf('export function tensorGather('));
  assert(body.includes('ahead.match(generation,spans)')&&body.includes('await ahead.withdraw()'));
  assert(!/\bblob\b/.test(body),'Another consumer requires the view');
  assert(body.indexOf('ahead.match(')<body.indexOf('ahead.consume('));
  return text;
}
const parent=new URL('../joins/lower.mjs?critical',import.meta.url);
const hook=registerHooks({load(url,context,next){
  const r=next(url,context);
  if(url!==parent.href)return r;
  return {...r,source:replace(Buffer.from(r.source).toString(),'return original(format,{','return ((_,pass)=>pass)(format,{')};
}});
const base=(await import(parent).finally(()=>hook.deregister())).prelude();
export function prelude(format){
  return bundle(format,{
    modules(b){
      b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:transportSource(),loader:'js'}));
    },
    lower(name,text){
      const input=base.lower(name,text);
      return name==='gather.mjs'?project(input):input;
    }
  });
}
