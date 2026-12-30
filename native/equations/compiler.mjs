// Pure scalar operations over ordered, borrowed views. Only primitive
// operations and access patterns have Rust spellings. No expression in the
// input may contain target code. Local names never enter generated code.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import arithmetic from '../../bare-metal/context/system/arithmetic.json' with {type:'json'};
import domain from './domain.json' with {type:'json'};

const binary = (type,op)=>[[type,type],type,(a,b)=>'('+a+' '+op+' '+b+')'];
const scalar = {
  mul32:binary('f32','*'),add32:binary('f32','+'),sub32:binary('f32','-'),
  add64:binary('f64','+'),div64:binary('f64','/'),
  widen:[['f32'],'f64',x=>'f64::from('+x+')'],
  round:[['f64'],'f32',x=>'('+x+' as f32)'],
  width64:[['size'],'f64',x=>'('+x+' as f64)'],
  width32:[['size'],'f32',x=>'('+x+' as f32)'],
  choose:[['bool','f32','f32'],'f32',(p,a,b)=>'(if '+p+' { '+a+' } else { '+b+' })'],
  finite:[['f32'],'f32',x=>'{let checked = '+x+'; checked.is_finite().then_some(checked)?}'],
  inverseRoot:[['f32'],'f32',x=>'inverse_root('+x+')?'],
  sigmoid:[['f32'],'f32',x=>'sigmoid('+x+')?'],
  exp:[['f32'],'f32',x=>'exponential('+x+')?'],
  exact:[['row','factors'],'f32',(row,factors)=>'radix::reduce('+row+', '+factors+', Some)?']
};
const f32=code=>['f32',code];
const constants={zero32:f32('0.0f32'),zero64:['f64','0.0f64']};
const width=['size','n'];
const abi={
  rms:{ports:{width,epsilon:f32('eps')},effects:['output']},
  hyper:{ports:{scale:f32('scale'),gated:['bool','gated']},effects:['return']},
  delta:{ports:{width,gain:f32('d.gain')},effects:['decay','keys','queries','rows','state','state','project']}
};

export function compile(programs=domain,{admission,surface}=arithmetic){
  const {modelKappa,...model}=admission.prismModel;
  assert(admission.complete && admission.semanticValid && !admission.contradictions.length);
  assert.equal(modelKappa,identity(model));
  assert.equal(modelKappa,surface.modelKappa);
  const {functions,wide,wideResults,semantics}=model.facets.desiredState.execution;
  assert.deepEqual(semantics,{inputs:'typed',state:'ordered',contraction:'separate',ties:'firstOrdinal',effects:'linear'});
  const dependencies=new Set();
  function expr(node,scope,expected,stack=[]){
    if(typeof node==='string'){
      assert(scope.has(node),'unresolved operand '+node);
      const [type,code]=scope.get(node);
      assert.equal(type,expected,node);
      return code;
    }
    assert(Array.isArray(node));
    const [op,...args]=node;
    assert.equal(typeof op,'string');
    if(Object.hasOwn(functions,op)){
      assert(!stack.includes(op),'cyclic equation');
      const {ports,result}=functions[op];
      assert.equal(expected,wideResults.includes(op)?'f64':'f32',op);
      assert.equal(ports.length,args.length,op);
      const bindings=new Map(ports.map((port,i)=> {
        const type=wide[op]?.includes(port)?'f64':'f32';
        return [port,[type,expr(args[i],scope,type,stack)]];
      }));
      assert.equal(bindings.size,ports.length);
      dependencies.add(op);
      return expr(result,bindings,expected,[...stack,op]);
    }
    assert(Object.hasOwn(scalar,op),'unknown primitive '+op);
    const [types,type,emit]=scalar[op];
    assert.equal(type,expected,op);
    assert.equal(args.length,types.length,op);
    return emit(...args.map((arg,i)=>expr(arg,scope,types[i],stack)));
  }
  assert.deepEqual(Object.keys(programs).sort(),Object.keys(abi).sort());
  const bodies={};
  for(const [name,{ports,effects}] of Object.entries(abi)){
    let fresh=0;
    const scope=new Map(Object.entries({...ports,...constants}));
    const lines=[],writes=[];
    const emit=line=>lines.push(line);
    function bind(env,id,type,code){
      assert(typeof id==='string' && !env.has(id),'duplicate binding '+id);
      env.set(id,[type,code]);
    }
    function lower(steps,env,row=false){
      for(const [kind,...args] of steps){
        const [id,input,axis,term]=args;
        const local=new Map(env);
        const value=(node,type='f32')=>expr(node,local,type);
        const variable='t'+fresh++;
        switch(kind){
          case 'fold': {
            assert.equal(args.length,4);
            assert(Object.hasOwn(constants,input));
            const [type,seed]=constants[input];
            bind(env,id,type,variable);
            bind(local,id,type,variable);
            emit('let mut '+variable+' = '+seed+';');
            if(axis==='lanes' && name==='rms')emit('for i in 0..n { let x=read(i)?;');
            else if(axis==='connections' && name==='hyper'){
              emit('for i in 0..count { let (x,w)=pair(i)?;');
              bind(local,'weight','f32','w');
            }else assert.fail('unavailable reduction view');
            bind(local,'value','f32','x');
            emit(variable+' = '+value(term,type)+'; }');
            break;
          }
          case 'let':
            assert.equal(args.length,2);
            emit('let '+variable+' = '+value(input)+';');
            bind(env,id,'f32',variable);
            break;
          case 'map':
            assert.equal(args.length,2);
            writes.push(id);
            if(id==='output' && name==='rms'){
              bind(local,'value','f32','x');
              emit('for i in 0..n { let x=read(i)?; store(i,'+value(input)+')?; }');
            }else if(id==='decay' && name==='delta' && !row){
              bind(local,'logDecay','f32','x');
              emit('for (dst,&x) in factors.iter_mut().zip(d.log_decay) { *dst='+value(input)+'; }');
              bind(env,'decay','broadcast','factors');
            }else{
              assert(row && id==='state');
              bind(local,'element','f32','*s');
              const reads=new Set([input].flat(Infinity));
              const decay=reads.has('decay'),key=reads.has('key');
              assert(decay!==key,'require one aligned view');
              if(decay){
                assert.equal(env.get('decay')?.[0],'broadcast');
                local.set('decay',f32('g'));
                const body='*s='+value(input)+';';
                emit('if let [g]=&*factors { let g=*g; for s in &mut *row { '+body+' } } else { for (s,&g) in row.iter_mut().zip(&*factors) { '+body+' } }');
              }else{
                bind(local,'key','f32','k');
                emit('for (s,&k) in row.iter_mut().zip(d.key) { *s='+value(input)+'; }');
              }
            }
            break;
          case 'prepare': {
            assert.equal(args.length,2);
            assert(name==='delta' && !row);
            writes.push(id);
            const optional=input==='query';
            assert.deepEqual([id,input],optional?['queries','query']:['keys','key']);
            if(optional)emit('let mut projection=if let Some((q,out))=projection { let qs=queries.get_mut(..n)?;');
            else emit('let (keys,queries)=words.split_at_mut_checked(n)?;');
            emit('for (dst,&src) in '+(optional?'qs':'keys')+'.iter_mut().zip('+(optional?'q':'d.key')+') { *dst=radix::Factor::new(src)?; }');
            if(optional)emit('Some((&*qs,out)) } else { None };');
            bind(env,id,optional?'optional':'factors',optional?'q':'keys');
            break;
          }
          case 'rows':
            assert.equal(args.length,1);
            assert(name==='delta' && !row);
            writes.push(kind);
            bind(local,'state','row','row');
            bind(local,'value','f32','v');
            emit('for (j,(row,&v)) in state.chunks_exact_mut(n).zip(d.value).enumerate() {');
            lower(id,local,true);
            emit('}');
            break;
          case 'project': {
            assert(row && args.length===1);
            writes.push(kind);
            for(const [key,[type,code]] of env)if(type==='optional')local.set(key,['factors',code]);
            emit('if let Some((q,out))=&mut projection { out[j]='+value(id)+'; } else if !row.iter().all(|s|s.is_finite()) { return None; }');
            break;
          }
          case 'return':
            assert.equal(args.length,1);
            writes.push(kind);
            emit('Some('+value(id)+')');
            break;
          default: assert.fail('unknown effect '+kind);
        }
      }
    }
    lower(programs[name],scope);
    assert.deepEqual(writes,effects,'ordered ABI effects for '+name);
    if(!writes.includes('return'))emit('Some(())');
    bodies[name]=lines.join('\n');
  }
  const operations=[...dependencies].sort();
  return {bodies,contract:{modelKappa,operations,semantics,program:identity(bodies)}};
}
