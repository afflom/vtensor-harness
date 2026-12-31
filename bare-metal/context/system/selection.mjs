// Lower ordered minima over finite index relations. Quantities have separate
// physical dimensions until a price maps them to a common tick numerator.
import assert from 'node:assert/strict';

// Only the physical port and unit are provided by the target. The
// issuer supplies the demand expression. The interval proof partitions
// its domain at the union of the changes of all decreasing ceiling terms.
const domains={
  width:{input:'pages:usize',type:'pages',axis:'interval'},
  prefix:{input:'spans:&[Span]',type:'index',axis:'prefixes'}
};

function frontier(expr,scope,atoms=new Set()){
  assert.ok(Array.isArray(expr),'missing interval demand');
  const [op,a,b]=expr;
  assert.equal(expr.length,3);
  if(op==='sum'){
    frontier(a,scope,atoms);
    frontier(b,scope,atoms);
  }else{
    assert.equal(op,'ceil','unproved plateau');
    assert.equal(b,'ordinal','nonlinear width');
    // No decision variable in the numerator. Every plateau therefore
    // has a fixed request count, including at a zero numerator.
    atoms.add(term(a,scope,'pages'));
  }
  return atoms;
}

function positive(expr){
  if(!Array.isArray(expr))return expr==='one';
  const [op,...args]=expr;
  return op==='max'?args.some(positive):op==='min'&&args.every(positive);
}

function term(value,scope,unit) {
  if(typeof value==='string'){
    if(['one','zero'].includes(value))return value==='one'?'1usize':'0usize';
    assert.equal(scope[value],unit,'unbound or mistyped '+value);
    return value;
  }
  assert.ok(Array.isArray(value),'invalid selection expression');
  const [op,...args]=value;
  const get=(i,u=unit)=>term(args[i],scope,u);
  const expect=(n,u=unit)=>{assert.equal(args.length,n);assert.equal(unit,u)};
  switch(op){
    case 'min':case 'max':
      assert.ok(args.length>=2);
      return args.map(a=>term(a,scope,unit)).reduce((a,b)=>'('+a+').'+op+'('+b+')');
    case 'pred':expect(1);return '('+get(0)+').saturating_sub(1)';
    case 'excess':expect(2);return '('+get(0)+').saturating_sub('+get(1)+')';
    case 'ifZero':expect(3);return '(if '+get(0)+'==0{'+get(1)+'}else{'+get(2)+'})';
    case 'sum':expect(2);return '('+get(0)+').checked_add('+get(1)+').unwrap()';
    case 'nonempty':expect(1,'issues');return 'usize::from('+get(0,'index')+'!=0)';
    case 'ceil':expect(2,'issues');assert.ok((scope.ordinal==='pages'&&args[1]==='ordinal')||positive(args[1]),'unproved positive denominator');return '('+get(0,'pages')+').div_ceil('+get(1,'pages')+')';
    case 'extent':{
      expect(1,'pages');
      assert.equal(args[0],'ordinal','unbounded span index');
      const n=get(0,'index');
      return '(if '+n+'==0{0usize}else{spans['+n+'-1].end()})';
    }
    case 'suffix':{
      expect(2,'issues');
      assert.equal(args[0],'ordinal','unbounded suffix');
      const start=get(0,'index');
      const body=term(args[1],{...scope,length:'pages'},unit);
      // Positive lengths whose sum fits in the page domain. Above the
      // largest length each ceiling is one, so the fold is the cardinality.
      const [op,a,b]=args[1];
      assert.ok(op==='ceil'&&a==='length'&&positive(b),'unproved suffix divisor');
      const width=term(b,scope,'pages');
      return '(if '+width+'>=largest{spans.len()-'+start+'}else{spans['+start+
        '..].iter().map(|s|{let length=s.count;'+body+'}).sum::<usize>()})';
    }
    default:assert.fail('unresolved selection operator '+op);
  }
}

function minimum(port,rule,objective){
  const {input,type,axis:required}=domains[port];
  assert.deepEqual(Object.keys(rule).sort(),['displaced','domain','limit','requests']);
  assert.equal(rule.domain.length,3);
  assert.equal(rule.domain[0],required);
  const scope={held:'pages',capacity:'pages'};
  if(type==='pages')scope.pages='pages';
  const setup=['let limit='+term(rule.limit,scope,'pages')+';'];
  scope.limit='pages';
  const [axis,a,b]=rule.domain;
  let points;
  switch(axis){
    case 'interval':{
      // Geometry and displacement are checked against the arena ABI.
      // A single extent uses the provider's independent read slot.
      assert.deepEqual(rule.limit,['min','pages','capacity']);
      assert.deepEqual(a,['max','one',['min','held','limit']]);
      assert.equal(b,'limit');
      assert.deepEqual(rule.displaced,['ifZero',['pred','ordinal'],'zero',['excess','ordinal','held']]);
      const first=term(a,scope,type),end=term(b,scope,type);
      setup.push('if '+end+'==0{return 0;}','let first='+first+';');
      // A decreasing ceiling has only O(sqrt(n)) distinct values.
      // For q=ceil(n/w)>1 its next lower level starts at ceil(n/(q-1)).
      const jumps=[...frontier(rule.requests,scope)].map(n=>
        '{let q=('+n+').div_ceil(i);(q>1).then(||('+n+').div_ceil(q-1))}');
      const next=jumps.length===1?jumps[0]:'['+jumps.join(',')+'].into_iter().flatten().min()';
      points='core::iter::successors(Some(first),|&i|'+next+').take_while(|&i|i<='+end+')';
      break;
    }
    case 'prefixes':{
      assert.equal(a,'spans');
      assert.equal(b,'capacity');
      assert.equal(rule.limit,b);
      assert.deepEqual(rule.displaced,['excess',['extent','ordinal'],'held']);
      const cap='limit';
      setup.push('let largest=spans.iter().map(|s|s.count).max().unwrap_or(0);');
      // Empty means independent delivery. A gather combines at least two
      // whole descriptors, never a fractional page or a partial descriptor.
      points='core::iter::once(0usize).chain(2..=spans.partition_point(|s|s.end()<='+cap+'))';
      break;
    }
    default:assert.fail('unbound domain');
  }
  scope.ordinal=type;
  const displaced=term(rule.displaced,scope,'pages');
  const requests=term(rule.requests,scope,'issues');
  const cost='transfer_cost(displaced as u128,single,issue,requests as u128)';
  const key=objective.map(k=>k==='price'?cost:k).join(',');
  // On an unmeasured provider only nondisplacing candidates are
  // admissible. Within that class use the cardinalities, with no time guess.
  return [type==='index'?'#[cfg(any(test,target_os="none"))]':'',
    'pub fn '+port+'(&self,'+input+',held:usize,capacity:usize)->usize{',
    'let held=held.min(capacity);',...setup,
    'let tariff=prices(self.singles.into(),self.single_ticks,self.runs.into(),self.run_pages.into(),self.run_ticks);',
    points+'.map(|ordinal|(ordinal,'+displaced+'))',
    '.take_while(|&(_,d)|d==0||tariff.is_some_and(|(_,saving)|saving>0))',
    '.map(|(ordinal,displaced)|{let requests='+requests+';',
    'let key=tariff.map(|(single,issue)|('+key+'));',
    '((key,requests,ordinal),ordinal)}).min().unwrap().1','}'].join('\n');
}

export function selection(spec,cost){
  assert.deepEqual(cost,['add',['mul','displaced','single'],['mul','issue','requests']]);
  const {domains:rules,objective,...constraints}=spec;
  assert.deepEqual(constraints,{scope:'disclosed',unmeasured:'no displacement',
    precision:'checked',costUnit:'tick numerator'});
  assert.deepEqual(objective,['price','displaced','requests','ordinal']);
  assert.deepEqual(Object.keys(rules).sort(),Object.keys(domains).sort());
  return ['impl Costs {',...Object.keys(domains).map(k=>minimum(k,rules[k],objective)),'}'].join('\n');
}
