// Factor an exact integer dot over the signed fibres of its varying input.
// A fibre is known before any coefficient is fetched. Its value still
// depends on every corresponding signed coefficient in this output row.
import {identity} from '../../src/prism/intent.mjs';
import {demand} from './demand.mjs';
const admitted=new WeakMap();
function require(test,message){if(!test)throw Error(message);}
export function magnitude({width,input,coefficient,bits,...extra}){
  require(!Object.keys(extra).length&&[width,bits,input,coefficient].every(n=>Number.isSafeInteger(n)&&n>0),'Invalid integer domain');
  const bound=BigInt(width)*BigInt(coefficient);
  const product=bound*BigInt(input);
  require(product<=BigInt(Number.MAX_SAFE_INTEGER)&&product.toString(2).length<bits,'Integer overflow');
  const domain={width,input,coefficient,bits};
  const law=operation=>identity({domain,operation});
  const block=['column','block'],code=[...block,'lane'],basis=[...block,'magnitude'];
  const graph=demand({
    axes:['row',...basis,'lane'],
    sources:[['alphabet','magnitude','seed',['magnitude']],['codes','signed','seed',code],['coefficient','scaled','immutable',['row','block','lane']]],
    instructions:{
      split:{inputs:['signed'],output:'coordinate',law:law('abs and orientation')},
      fibre:{inputs:['coordinate','scaled','magnitude'],output:'sum',reduce:true,law:law('signed scatter add')},
      weighted:{inputs:['sum','magnitude'],output:'integer',reduce:true,law:law('sum magnitude times class')}
    },
    nodes:{partition:['split','codes'],sums:['fibre',['lane'],'partition','coefficient','alphabet'],
      value:['weighted',['magnitude'],'sums','alphabet']},
    observations:[['value','integer',['row',...block]]]
  });
  const result={domain,graph,maxSum:Number(bound),maxProduct:Number(product)};
  admitted.set(result,identity(result));
  return result;
}

// Backend receives one preimage per lane, never a dense incidence matrix.
export function lowerMagnitude(plan,bind){
  require(admitted.has(plan)&&admitted.get(plan)===identity(plan),'Unbound factorization');
  const {domain,graph:{manifest:{steps,reads}}}=plan;
  const [partition,scatter,fold]=steps;
  require(reads.length===1&&reads[0].step===scatter.step&&
    !partition.axes.includes(fold.axes[0])&&partition.axes.includes(scatter.bound[0])&&
    scatter.axes.includes(fold.bound[0]),'Incompatible contribution support');
  const coordinate=bind.partition(domain);
  const terms=bind.scatter(coordinate,domain);
  return bind.fold(terms,domain);
}
