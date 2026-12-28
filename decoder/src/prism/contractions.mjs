// Each equation denotes one complete reduction over equally indexed
// weight and activation packets. The adapter binds byte access separately.
// The existing contract names remain stable for compatible realizations.
import {identity} from './intent.mjs';
const mul=(a,b)=>['mul32',a,b];
const product=mul('coefficient','activation');
const wide={state:{total:['add64','total',['widen',product]]},output:['round','total']};
const term=mul(mul('scale','factor'),['round','integer']);
const scaled={state:{total:['add32','total',term]},output:'total'};
const grouped={state:{
  lanes:['add32','lanes',mul(mul('scale','factor'),['round','partial'])],
  total:['sub32','total',mul(mul('minimum','factor'),['round','correction'])]
},output:['fold32','total','lanes']};
const exact={state:{lanes:grouped.state.lanes},output:['fold32','zero','lanes']};

export const contracts={
  F32:{domain:'ordered wide accumulation of binary32 products',programs:{Plain:wide}},
  BF16:{domain:'nearest even BF16 inputs then ordered wide accumulation of binary32 products',programs:{Bfloat:wide}},
  symmetric:{domain:'Verdant SymmetricBlock, binary16 scale, ties away, ordered binary32 terms',
    programs:{Symmetric:scaled}},
  grouped:{domain:'Verdant GroupedQ8Block, first signed maximum, ties even, ordered K sums',
    programs:{AffineFour:grouped,AffineFive:grouped,SignedSix:exact}},
  expert:{domain:'grouped activation, IQ3 signed grid integer products, ordered binary32 scale and fold',
    programs:{Explicit:scaled,Indexed:{state:scaled.state,output:['div32','total','gridWidth']}}}
};
export const encodedArithmetic=identity(Object.fromEntries(Object.entries(contracts)
  .map(([name,{domain}])=>[name,domain])));
// The operand type never determines how the activation is rounded. These
// views expose one coefficient at a time with a binary32 activation.
// Packet observations such as "integer" can be shared before the reduction.
const scaledCode=mul('scale',['round','integer']);
const affineCode=['sub32',scaledCode,mul('minimum',['round','correction'])];
export const coefficientViews={
  Plain:'value',Bfloat:'value',Symmetric:scaledCode,
  AffineFour:affineCode,AffineFive:affineCode,SignedSix:scaledCode,
  Explicit:scaledCode,Indexed:mul(['div32','scale','gridWidth'],['round','integer'])
};
export const coefficientReduction={state:{total:['add32','total',product]},output:'total'};
export const reductionIdentity=identity({contracts,coefficientViews,coefficientReduction});
