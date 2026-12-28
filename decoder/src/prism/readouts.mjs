// The causal frontier, its vocabulary scores and the decision are separate
// demands. Only the frontier consumes its own predecessor on the next input.
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {identity} from './intent.mjs';
import {inference} from './inference.mjs';

function check(ok,reason){if(!ok)throw Error(reason);}
const digest=x=>kappa(new Uint8Array(x.buffer,x.byteOffset,x.byteLength));
const freeze=Object.freeze;

export function readouts(sequence,sources,retention){
  const {hidden,scores,selection,relation}=sequence.partition;
  const members=scores?[hidden,scores,selection]:[hidden,selection];
  const backing=Array.from(sources);
  const family=inference(members,backing,retention);
  function open(host){
    const verified=host.coverage.descriptor.scope==='execution';
    function start(signal,observe){
      const chain=host.start(hidden,observe,signal);
      let current,values,decision,projection,origin,realization,occupied=false;
      function forget(){
        projection?.close();
        projection=values=decision=realization=undefined;
      }
      function detach(){
        forget();
        current=origin=undefined;
      }
      chain.signal.addEventListener('abort',detach,{once:true});
      function close(){
        chain.close();
        detach();
      }
      function permit(lease){
        if(!lease)return;
        const {store,address,binding}=lease;
        const request=freeze({binding,verified,action:'consume',scope:store.scope,subject:address});
        check(!store.signal.aborted&&store.authorize(request)===true&&!store.signal.aborted,
          'Revoked readout dependency');
      }
      function guard(usesScores){
        chain.signal.throwIfAborted();
        permit(origin);
        if(usesScores)permit(realization);
        for(const source of backing)source.check();
        chain.signal.throwIfAborted();
      }
      function use(action,usesScores=true){
        check(!occupied,'Occupied readout');
        occupied=true;
        try{
          guard(usesScores);
          const value=action();
          check(!chain.signal.aborted,'Revoked readout');
          guard(usesScores);
          return value;
        }catch(error){close();throw error;}
        finally{occupied=false;}
      }
      function move(action){
        // A new token may be supplied externally. No score from the
        // previous decision is an implicit input of this transition.
        check(!occupied,'Occupied readout');
        forget();
        return use(()=>{
          current=action();
          const {successor,costs}=current;
          return freeze({...successor,costs});
        });
      }
      function restore(pin,store){
        check(!current,'Occupied causal frontier');
        const {address,key,equivalent,position}=pin;
        return move(()=>{
          const result=chain.restore(address,store);
          check(result.successor.key===key&&result.successor.position===position&&
            result.equivalent===equivalent,'Changed causal root');
          origin={store,address,binding:hidden.binding};
          return result;
        });
      }
      function reader(){
        check(current&&scores,'No independent score demand');
        return projection??=host.start(scores,undefined,chain.signal);
      }
      // A readout manifest commits to its exact input value. A different
      // history producing identical residual bytes may consume that same
      // realization with its own independent authority for the root.
      function scoped(lease){
        const {scope,capacity,signal,get,put,flush,authorize}=lease;
        check(typeof scope==='string'&&scope,'Invalid readout scope');
        const dependency=identity({binding:scores.binding,input:digest(current.output)});
        return freeze({scope:identity({scope,dependency}),capacity,signal,get,put,flush,
          authorize:r=>authorize(freeze({...r,scope,dependency}))});
      }
      function evaluate(){
        check(current,'Missing causal frontier');
        if(!values)values=scores?reader().advance(current.output):current;
        return values;
      }
      function establish(pin,store,pricing){
        check(!values&&!decision,'Occupied readout');
        const {address,key,equivalent}=pin;
        const run=reader(),lease=scoped(store);
        const read={kind:'restore',address,store:lease};
        if(pricing){
          const {demand,measurements,trust}=pricing;
          const choices=measurements.map(measurement=>measurement.origin.kind==='restore'?
            {...read,measurement}:{kind:'prefill',inputs:[current.output],measurement});
          values=run.recover({key,demand},choices,trust);
        }else values=run.restore(address,lease);
        check(values.successor.position===0&&values.successor.key===key,'Changed readout');
        if(values.costs){
          check(values.equivalent===equivalent,'Changed readout state');
          realization={store:lease,address,binding:scores.binding};
        }
        return freeze({key,costs:values.costs,receipt:values.receipt,schedule:values.schedule});
      }
      function keep(run,result,store){
        const {address,equivalent,costs}=run.retain(store);
        const {key,position}=result.successor;
        return freeze({pin:freeze({address,equivalent,key,position}),costs});
      }
      function token(){
        if(!decision){
          const row=evaluate();
          const ranking=host.start(selection,undefined,chain.signal);
          try{
            const {output,successor}=ranking.advance(row.output);
            const key=identity({relation,hidden:current.successor.key,
              scores:row.successor.key,selection:successor.key});
            decision=freeze({key,position:current.successor.position,token:output[0]});
          }finally{ranking.close();}
        }
        return decision;
      }
      return freeze({close,signal:chain.signal,stats:chain.stats,
        advance:x=>move(()=>chain.advance(x)),prefill:xs=>move(()=>chain.prefill(xs)),restore,
        retain:store=>use(()=>keep(chain,current,store),false),
        scores:()=>use(()=>evaluate().output.slice()),token:()=>use(token),
        retainScores:store=>use(()=>keep(reader(),evaluate(),scoped(store))),
        restoreScores:(pin,store,pricing)=>use(()=>establish(pin,store,pricing)),
        pricing:store=>use(()=>freeze({context:reader().pricing,scope:scoped(store).scope})),
        // The decision depends on the projection's evidence, even when its
        // full score array is no longer required by a consumer.
        settle:()=>use(()=>{
          check(decision,'Missing readout decision');
          projection?.close();
          projection=values=undefined;
        }),
        releaseScores:()=>use(forget,false)});
    }
    return freeze({...host,start});
  }
  return freeze({relation,coverage:family.coverage,describe:family.describe,
    calibrate:(...args)=>open(family.calibrate(...args)),
    selectBound:options=>open(family.selectBound(options))});
}
