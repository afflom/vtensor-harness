// The residual domain is a difference of supports, indexed by the
// distinct authorized spans of a single publication barrier.
import {support,lowerSupport} from './support.mjs';

export function proofOwner(){
  const flag='flag';
  return support({inputs:{witness:flag,delegation:flag},
    operators:{either:{args:[flag,flag],result:flag,pure:true},
      absent:{args:[flag],result:flag,pure:true}},
    expressions:{claimed:['either','witness','delegation'],residual:['absent','claimed']},
    roots:['residual']});
}

export function lowerOwner(plan,witness,delegation){
  const {lines,outputs:[output]}=lowerSupport(plan,[witness,delegation],{
    either:(a,b)=>a+'||'+b,absent:x=>'!'+x});
  return lines.join('')+'return '+output+';';
}

// Every newly acquired span has an owner-side placement, including a
// delegated or previously witnessed leaf. Count its completion exactly
// once. Only an unresolved local proof can be moved to a free peer.
export function placementOwner(){
  return support({inputs:{spans:'spans',placed:'spans'},operators:{
    difference:{args:['spans','spans'],result:'spans',pure:true},
    occupied:{args:['spans'],result:'flag',pure:true}
  },expressions:{pending:['difference','spans','placed'],busy:['occupied','pending']},roots:['busy']});
}

export function lowerPlacement(plan,all,done){
  const {lines,outputs:[result]}=lowerSupport(plan,[all,done],{
    difference:(a,b)=>a+'-'+b,occupied:n=>n+'>0'});
  return lines.join('')+'return '+result+';';
}
