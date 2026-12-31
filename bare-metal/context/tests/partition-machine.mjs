// Derive a streaming reference for an ordered scalar grammar. Each
// alternative consists of finite symbol sets, optionally repeated.
// The occurrence number breaks ties between productions. The longest
// match wins within a production. No user strings enter the compiler.
import assert from 'node:assert/strict';

const scalar=x=>{
  assert.ok(typeof x==='string'&&x.isWellFormed()&&[...x].length===1,'expected scalar');
  return x.codePointAt(0);
};
const limit=0x110000; // exclusive Unicode upper bound

// Split only at category, literal and case-map boundaries. Quotient those
// intervals by the predicates the grammar actually observes.
function alphabet({ranges,lower},tests){
  const cuts=new Set([limit]);
  const usesFold=tests.some(([tag])=>tag==='fold');
  const folds=new Map(usesFold?lower:[]);
  function isolate(p){
    assert.ok(Number.isInteger(p)&&p>=0&&p<limit,'invalid scalar');
    cuts.add(p);cuts.add(p+1);
  }
  assert.ok(ranges.length&&ranges[0][0]===0);
  for(const [i,[p]] of ranges.entries()){
    assert.ok(Number.isInteger(p)&&p>=0&&p<limit&&(!i||ranges[i-1][0]<p));
    cuts.add(p);
  }
  if(usesFold)assert.equal(folds.size,lower.length);
  for(const [p,q] of folds){isolate(p);isolate(q);}
  for(const [,points] of tests)if(Array.isArray(points))for(const p of points)isolate(p);
  const classes=new Map(),intervals=[];
  let index=0;
  for(const p of [...cuts].sort((a,b)=>a-b)){
    if(p===limit)break;
    while(index+1<ranges.length&&ranges[index+1][0]<=p)index++;
    const kind=ranges[index][1];
    const signature=tests.map(([tag,value])=>{
      switch(tag){
        case 'kind':return kind===value;
        case 'literal':return value.includes(p);
        case 'fold':return value.includes(folds.get(p)??p);
        case 'except':return !value.includes(p);
        default:throw Error('unresolved alphabet predicate');
      }
    }).map(Number).join('');
    if(!classes.has(signature))classes.set(signature,classes.size);
    const symbol=classes.get(signature);
    if(intervals.at(-1)?.[1]!==symbol)intervals.push([p,symbol]);
  }
  return {intervals,labels:[...classes.keys()]};
}

// Lower ordered alternatives to residual sets. An accepting occurrence
// records the current end, the preceding end for trailing context, or an
// end-of-input obligation. Lower-priority alternatives cease to be live
// as soon as a stronger unconditional result exists.
export function residuals(labels,patterns){
  const positions=[],starts=[];
  for(const [rank,{terms,save}] of patterns.entries()){
    assert.ok(['end','prior','finish'].includes(save));
    assert.ok(terms.some(t=>!t.repeat),'nullable production');
    if(save==='prior')assert.ok(terms.filter(t=>!t.repeat).length>1,'zero-width output');
    starts.push(positions.length);
    for(const {test,repeat} of terms){
      assert.ok(Number.isInteger(test)&&test>=0&&labels.every(row=>test<row.length));
      positions.push({test,repeat,rank});
    }
    positions.push({rank,save});
  }
  function closure(seeds){
    const out=new Set(seeds);
    for(const id of out)if(positions[id].repeat)out.add(id+1);
    return [...out].sort((a,b)=>a-b);
  }
  const states=[],seen=new Map(),table=[];
  function intern(active,best){
    const key=JSON.stringify([active,best]);
    if(!seen.has(key)){
      seen.set(key,states.length);
      states.push({active,best});
    }
    return seen.get(key);
  }
  const initial=intern(closure(starts),patterns.length);
  for(const {active,best} of states){
    const finish=active.some(i=>positions[i].save==='finish'&&positions[i].rank<best);
    const row=labels.map(label=>{
      const pending=[];
      for(const i of active){
        const {test,repeat,save}=positions[i];
        if(!save&&label[test]==='1')pending.push(repeat?i:i+1);
      }
      const next=closure(pending);
      let winner=best,mark=null;
      for(const i of next){
        const {rank,save}=positions[i];
        if(save&&save!=='finish'&&rank<=winner){
          winner=rank;mark=save;
        }
      }
      const live=next.filter(i=>{
        const {rank,save}=positions[i];
        return rank<=winner&&(!save||save==='finish');
      });
      assert.ok(live.length||winner<patterns.length,'uncovered input');
      return [mark,live.length?intern(live,winner):null];
    });
    assert.ok(active===states[initial].active||best<patterns.length||finish,
      'unresolved incomplete input');
    table.push({finish,row});
  }
  return {initial,table};
}

export function compilePartition(spec,contractions,domain){
  function newline(){
    const lines=spec.newline.map(scalar);
    assert.ok(lines.length&&new Set(lines).size===lines.length,'invalid line class');
    return lines;
  }
  const names=new Set(domain.ranges.map(([,name])=>name));
  const tests=[],patterns=[];
  function term(tag,value){
    const index=tests.findIndex(([k,v])=>k===tag&&JSON.stringify(value)===JSON.stringify(v));
    return {test:index<0?tests.push([tag,value])-1:index};
  }
  const star=atom=>({...atom,repeat:true});
  const plus=atom=>[atom,star(atom)];
  const add=(terms,save='end')=>patterns.push({terms,save});
  for(const row of spec.rules){
    const [rule,name,prefix,suffix]=row;
    if(rule==='contraction'){
      assert.equal(row.length,1);
      assert.equal(spec.case,'lower');
      const prefix=term('literal',[scalar(spec.prefix)]);
      assert.ok(contractions.length);
      for(const word of contractions){
        assert.ok(typeof word==='string'&&word.length);
        assert.equal(contractions.filter(other=>other.startsWith(word)).length,1,
          'ambiguous folded prefix');
        add([prefix,...[...word].map(ch=>term('fold',[scalar(ch)]))]);
      }
      continue;
    }
    assert.ok(names.has(name),'undeclared class');
    const atom=term('kind',name);
    if(rule==='single'){
      assert.equal(row.length,2);
      add([atom]);
    }else if(rule==='run'){
      assert.ok(Array.isArray(prefix)&&prefix.length===2);
      const [mode,pattern]=prefix;
      assert.ok(mode==='only'||mode==='except');
      assert.ok(row.length===3||(row.length===4&&suffix==='newline'));
      const lead=term(mode==='only'?'literal':'except',pattern==='newline'?newline():[scalar(pattern)]);
      const tail=suffix?[star(term('literal',newline()))]:[];
      // Same-class lead cannot consume more than the unprefixed run.
      add([...plus(atom),...tail]);
      add([lead,...plus(atom),...tail]);
    }else if(rule==='gap'){
      assert.deepEqual(row,['gap',name,'newline']);
      // A complete line outranks the rest. At a delimiter without a
      // newline the last gap scalar can belong to the next production.
      const lines=newline();
      for(const point of lines)assert.equal(domain.ranges.findLast(([begin])=>begin<=point)?.[1],
        name,'line outside its gap class');
      add([star(atom),term('literal',lines)]);
      add(plus(atom),'finish');
      add([...plus(atom),atom],'prior');
      add([atom]);
    }else throw Error('unknown partition rule');
  }
  const {intervals,labels}=alphabet(domain,tests);
  return {intervals,...residuals(labels,patterns)};
}

// Generic execution of the compiled relation. Retain only text whose
// boundary remains undecided and the UTF-8 decoder's partial scalar.
export function scanner({initial,intervals,table},emit){
  let state=initial,start=0,cursor=0,mark=0,closed=false;
  const buffer=[];
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  function symbol(cp){
    let a=0,b=intervals.length;
    while(a+1<b){
      const i=a+Math.floor((b-a)/2);
      if(intervals[i][0]<=cp)a=i;
      else b=i;
    }
    return intervals[a][1];
  }
  function commit(){
    assert.ok(mark>start&&mark<=cursor,'invalid partition');
    emit(buffer.slice(start,mark).join(''));
    start=cursor=mark;state=initial;
  }
  function consume(final){
    while(cursor<buffer.length||final&&start<cursor){
      if(cursor===buffer.length){
        if(table[state].finish)mark=cursor;
        commit();
        continue;
      }
      const cp=buffer[cursor].codePointAt(0);
      const [save,next]=table[state].row[symbol(cp)];
      if(save==='prior')mark=cursor;
      cursor++;
      if(save==='end')mark=cursor;
      if(next===null)commit();
      else state=next;
    }
    if(start){
      buffer.copyWithin(0,start);buffer.length-=start;
      cursor-=start;mark-=start;start=0;
    }
  }
  return {
    push(bytes){
      assert.ok(!closed);
      closed=true;
      for(const scalar of decoder.decode(bytes,{stream:true}))buffer.push(scalar);
      consume(false);
      closed=false;
    },
    finish(){
      assert.ok(!closed);closed=true;
      for(const scalar of decoder.decode())buffer.push(scalar);
      consume(true);
    }
  };
}

// Form the coarsest stable quotient for this machine's observable actions.
// Rows may share a state only if every symbol produces the same mark,
// commitment and successor class, including input exhaustion. Then factor
// columns over those classes and coalesce contiguous scalar intervals.
function classes(keys){
  const seen=new Map(),representatives=[];
  const map=keys.map((key,i)=>{
    const label=JSON.stringify(key);
    if(!seen.has(label)){
      seen.set(label,seen.size);
      representatives.push(i);
    }
    return seen.get(label);
  });
  return {map,representatives};
}

export function quotient({initial,intervals,table}){
  let states=classes(table.map(state=>state.finish));
  const project=([mark,dest])=>[mark,dest===null?null:states.map[dest]];
  for(;;){
    const next=classes(table.map(({row},i)=>[states.map[i],row.map(project)]));
    const settled=next.representatives.length===states.representatives.length;
    states=next;
    if(settled)break;
  }
  const symbols=classes(table[initial].row.map((_,i)=>
    states.representatives.map(j=>project(table[j].row[i]))));
  const ranges=[];
  for(const [point,id] of intervals){
    const column=symbols.map[id];
    if(ranges.at(-1)?.[1]!==column)ranges.push([point,column]);
  }
  const reduced=states.representatives.map(i=>({
    finish:table[i].finish,
    row:symbols.representatives.map(j=>project(table[i].row[j]))
  }));
  return {state:states.map,symbol:symbols.map,
    machine:{initial:states.map[initial],intervals:ranges,table:reduced}};
}
