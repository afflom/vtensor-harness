// The packet is a function of an activation and its numerical contract.
// Consumer names and wire tags do not enter its mathematical identity.
import {identity} from './intent.mjs';
import {contracts,reductionIdentity} from './contractions.mjs';

const grouped={
  peak:'firstSignedMaxAbs',inverse:['div','negativeLimit','peak'],
  scale:['div','one','inverse'],store:'binary32',
  code:['nearestEven',['mul','lane','inverse']],sums:'orderedSigned16'
};
const symmetric={
  peak:'maxAbs',scale:['div','peak','positiveLimit'],
  inverse:['div','one','scale'],store:'binary16',
  code:['nearestAway',['mul','lane','inverse']]
};
export const definitions={
  F32:{copy:'binary32'},BF16:{copy:'nearestEvenBfloat'},
  symmetric,grouped,expert:grouped
};

export function packetPlan(equations=definitions){
  const groups=new Map(),consumers=new Map();
  if(Object.keys(equations).length!==Object.keys(contracts).length)throw Error('Incomplete packet domains');
  for(const [name,contract] of Object.entries(contracts)){
    if(!Object.hasOwn(equations,name))throw Error('Unknown packet equation');
    const equation=equations[name];
    const key=identity({input:'finite binary32',arithmetic:'binary32',coefficients:'signed byte',equation});
    if(!groups.has(key))groups.set(key,{equation,programs:[]});
    for(const method of Object.keys(contract.programs)){
      if(consumers.has(method))throw Error('Duplicate packet consumer');
      groups.get(key).programs.push(method);
      consumers.set(method,key);
    }
  }
  const subject=identity({reductionIdentity,consumers:Object.fromEntries(consumers)});
  return {groups,consumers,subject};
}
