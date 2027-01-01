// Specialize the common program at a provider's exclusive lending boundary.
// One instance per borrow, not one global view. The concrete identity is
// carried by the enclosing lease. No ephemeral key survives its invocation.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.env.HARNESS||'../..');
const load=p=>import(pathToFileURL(resolve(root,p)));
const {compile}=await load('prism/obligations/compile.mjs');
const {identity}=await load('src/prism/intent.mjs');
export const inputs=['prism/obligations/compile.mjs','prism/obligations/equations.json','prism/obligations/demand.mjs','prism/obligations/observation.mjs','prism/obligations/support.mjs','prism/obligations/finite.mjs','src/prism/intent.mjs'];
export const hashes=kappa=>inputs.map(p=>[p,kappa(readFileSync(resolve(root,p)))]);
export const adapter='src/resident.rs',unit='.local/system/holds.rs';

function template(access) {
  const axes={consumer:'synchronous invocation',operand:'ordered logical intervals',
    representation:'immutable bytes',authority:'bound drive',lease:'exclusive borrow'};
  const bindings=Object.fromEntries(Object.entries(axes).map(([k,v])=>[k,identity({[k]:v})]));
  const binding=identity({binding:axes});
  const graph=compile([{...bindings,port:0,access,requires:[binding]}]);
  return {axes,graph,binding};
}
function definition(access){
  const {axes,graph}=template(access);
  return {access,axes,kernel:graph.key,relations:graph.manifest.equations,
    cover:['nonempty','ordered disjoint sources','source within grant','packed destinations','complete'],
    drain:'synchronous join'};
}
export function instantiate(kappa,access,evidence,prior,reader){
  const domain=definition(access);
  return {domain,evidence,adapter,prior,current:kappa(reader),unit,projection:kappa(Buffer.from(lower(domain)))};
}
export function lower(domain){
  assert.deepEqual(domain,definition(domain.access));
  const {binding,graph:{manifest,program}}=template(domain.access);
  const {facts,outputs,uses:[u],views:[v]}=manifest;
  const fields={permit:u.permit,bound:binding,verified:v.verified,held:u.held};
  const bits=Uint32Array.BYTES_PER_ELEMENT*8;
  assert.deepEqual(Object.values(fields).sort(),facts);
  assert.ok(facts.length<=bits&&outputs.length<=bits);
  const pack=Object.entries(fields).map(([name,key])=>'(('+name+' as u32) << '+facts.indexOf(key)+')').join(' | ');
  const flags=outputs.map(({op},i)=>'const '+op.toUpperCase()+':u32=1<<'+i+';').join('\n');
  const predicates=domain.cover.map(law=>({
    'nonempty':'count!=0',
    'ordered disjoint sources':'first>=end',
    'source within grant':'first<=capacity && count<=capacity-first',
    'packed destinations':'offset==covered && count<=pages-covered',
    'complete':'covered==pages && pages!=0'
  })[law]);
  const final=predicates.pop();
  return `// Generated from the common immutable operand program.
mod holds {
mod kernel {
${program.replace(/^#!\[no_std\]\n/,'')}
}
pub(super) use kernel::PROGRAM_ID;
${flags}
#[inline]
fn decision(permit:bool,bound:bool,verified:bool,held:bool)->u32{
    kernel::resolve(&[${pack}])[0]
}
// Both individual and scatter transfers use the same interval relation.
// Validate the whole domain before the first descriptor becomes visible.
#[inline]
pub(super) fn cover(capacity:usize,pages:usize,parts:impl IntoIterator<Item=(usize,usize,usize)>)->bool {
    let (mut end,mut covered)=(0,0);
    for (first,count,offset) in parts {
        if !(${predicates.join(' && ')}){return false;}
        end=first+count;
        covered+=count;
    }
    ${final}
}
// The physical owner lends one immutable representation. Consumers of a
// shared borrow are joined inside the continuation, including withdrawn work.
// No new borrow is authorized by the existence of a prior hold.
pub(super) struct Scope {
    permit:bool,
    bound:bool,
    verified:bool,
}
impl Scope {
    #[inline]
    pub(super) fn open(permit:bool,bound:bool,verified:bool)->Self {
        let s=Self{permit,bound,verified};
        assert!(s.allows(ELIGIBLE|DEMANDED),"unauthorized operand");
        s
    }
    #[inline]
    fn allows(&self,mask:u32)->bool{
        decision(self.permit,self.bound,self.verified,false)&mask==mask
    }
    #[inline]
    pub(super) fn prepare(&mut self,issue:impl FnOnce()){
        if self.allows(PREPARE){
            issue();
            self.verified=true;
        }
        assert!(self.allows(READABLE),"unpublished operand");
    }
    #[inline]
    pub(super) fn lend(self,bytes:&[u8],consumer:impl FnOnce(&[u8])) {
        assert!(self.allows(ACQUIRE),"unavailable operand");
        // Consume the issuance right, then retain the physical loan through
        // the synchronous join. The consumer cannot take or return the loan.
        let mut loan=Some(bytes);
        let state=|held|decision(false,self.bound,self.verified,held);
        assert_eq!(state(loan.is_some()) & (PINNED|ACQUIRE|PREPARE),PINNED);
        consumer(loan.unwrap());
        loan.take();
        assert_eq!(state(loan.is_some()) & PINNED,0);
    }
}
}
`;
}
