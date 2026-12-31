// Typed ordered relationships for a byte source. The compiler checks every
// edge against the same scoped authority and result as the enclosing graph.
function chain(entries){
  let root=null;
  const nodes={};
  for(const [name,node] of Object.entries(entries)){
    nodes[name]={prior:root,...node};
    root=name;
  }
  return {root,nodes};
}
const bind=(name,value)=>({value,outputs:name?name.split(' '):[]});
const put=(update,successor)=>({update,successor});
const when=(select,yes,no=null)=>({select,yes:chain(yes),no:no&&chain(no)});
const some=(presence,bind,branch)=>({presence,bind,branch:chain(branch)});
const invalid={observe:['reject',['malformed']]};
const first=text=>['firstScalar',['characters',text]];
const next=i=>['increment',i,['unit']];
const repeat={again:'direct'};

export const inputDomain={
  scalar:chain({
    storage:bind('carry',['physical']),
    decode:{each:['slots','carry'],bind:['index'],body:chain({
      availability:{project:['octet','input'],bind:'byte',missing:chain({
        exhausted:when(['equal','index',['zero']],{end:{observe:['scalarResult',['empty']]}}),
        truncated:invalid
      })},
      accept:bind(null,['store',['cell','carry','index'],'byte']),
      prefix:bind('checked',['utf8',['bytes','carry',next('index')]]),
      valid:some(['valid','checked'],'text',{done:{observe:['scalarResult',['scalarValue',first('text')]]}}),
      invalid:some(['invalid','checked'],'error',{definite:when(['certain',['broken','error']],{stop:invalid})})
    })},
    overflow:invalid
  }),
  consume:chain({
    retained:bind('window',['buffer']),
    pending:bind('workspace',['work']),
    initial:bind('state',['first']),
    position:bind('cursor',['zero']),
    boundary:bind('mark',['zero']),
    whitespace:bind('empty',['blank']),
    demand:{recurrence:chain({
      advance:when(['before','cursor',['size','window']],{
        observe:bind('value',first(['group',['suffix','window','cursor']])),
        lookup:bind('upper',['upper',['alphabet'],['contains',['interval'],['covers',['entry','interval'],['point','value']]]]),
        coordinate:bind('symbol',['symbol',['column',['alphabet'],['subtract','upper',['unit']]]]),
        transition:bind('prior end successor',['action',['row',['steps'],'state'],'symbol']),
        before:when('prior',{save:put('mark','cursor')}),
        advance:put('cursor',['increment','cursor',['width','value']]),
        after:when('end',{save:put('mark','cursor')}),
        extend:some('successor','next',{enter:put('state','next'),repeat})
      },{
        input:some(['decoded',['source','input']],'value',{
          reserve:bind(null,['require',['reserved',['fits','window',['width','value']]],['capacity']]),
          retain:bind(null,['append','window','value']),
          predicate:put('empty',['both','empty',['space','value']]),
          repeat
        }),
        settled:when(['equal','cursor',['zero']],{complete:{observe:['result','empty']}}),
        exhaustion:when(['finalize',['exhausted'],'state'],{save:put('mark','cursor')})
      }),
      resolve:bind(null,['checked',['stage',['lease','workspace'],['prefix','window','mark'],'ids']]),
      release:bind(null,['discard',['release','window',['consumed','mark']]]),
      rewind:put('cursor',['zero']),
      forget:put('mark',['zero']),
      restart:put('state',['first']),
      repeat:{again:'join'}
    })}
  })
};

// The adjacency projection is a changing set of offers. Its ordering is
// (priority, original left ordinal). Deleting a right endpoint changes only
// the offer at its predecessor and at the two endpoints of the contraction.
const slot=i=>['slot','cells',i];
const field=(k,i)=>[k,slot(i)];
const set=(k,i,v)=>bind(null,['set'+k,field(k,i),v]);
const each=(each,name,body)=>({each,bind:[name],body:chain(body)});
const accept={observe:['success']};
const allocation=x=>bind(null,['require',['reserved',x],['capacity']]);
const output=value=>({
  capacity:allocation(['more','ids',['unit']]),
  append:bind(null,['publish','ids',value])
});
const fix=i=>bind(null,['repair','cells',i]);
const refresh=i=>set('offer',i,['quote','cells',i]);
const parent=x=>['half',x,['two']];
const ancestor=x=>['positive',['condition',['before',['zero'],x]],x];
const chosen=field('winner',['unit']);
const active=()=>['positive',['present',field('offer',chosen)],chosen];

export const adjacency={
  quote:chain({
    neighbour:bind('j',field('right','i')),
    live:when(['before','j',['length','cells']],{
      edge:{observe:['locate',field('token','i'),field('token','j')]}
    }),
    last:{observe:['none']}
  }),
  index:chain({
    domain:bind('n',['length','cells']),
    result:{observe:['select',['before','k','n'],field('winner','k'),['subtract','k','n']]}
  }),
  key:chain({
    active:some(field('offer','i'),'e',{found:{observe:['ordered',['reverse',['pair',['price','e'],'i']]]}}),
    missing:{observe:['unranked']}
  }),
  choose:chain({
    child:bind('k',['double','node',['two']]),
    left:bind('a',['index','cells','k']),
    right:bind('b',['index','cells',next('k')]),
    minimum:{observe:['select',['dominates',['key','cells','a'],['key','cells','b']],'a','b']}
  }),
  repair:chain({
    leaf:bind('base',['increment',['length','cells'],'i']),
    first:bind('path',ancestor(parent('base'))),
    reduce:{iterate:'path',bind:['node'],body:chain({
      winner:set('winner','node',['choose','cells','node']),
      next:put('path',ancestor(parent('node')))
    })},
    done:{finish:true}
  }),
  stage:chain({
    view:bind('bytes',['encoded','segment']),
    exact:some(['exact','bytes'],'id',{...output('id'),done:accept}),
    requested:bind('source',['units',['eachByte','bytes'],['unitOf',['byte'],['unitId','byte']]]),
    resolved:{observe:['reduce','cells','source','ids']}
  }),
  reduce:chain({
    extent:bind('n',['count','source']),
    nonempty:bind(null,['requirePositive',['before',['zero'],'n']]),
    reset:bind(null,['clear','cells']),
    acquire:allocation(['reserveCells','cells','n']),
    coordinates:{each:['enumerate','source'],bind:['p','value'],body:chain({
      node:bind(null,['add','cells',['cellRecord','value',['previous','p',['unit']],next('p'),['none'],'p']])
    })},
    proposals:each(['slotsIn','cells'],'p',{set:refresh('p')}),
    branching:when(['before',['unit'],'n'],{
      levels:each(['descending','n'],'p',{result:set('winner','p',['choose','cells','p'])}),
      first:bind('selection',active()),
      reduce:{iterate:'selection',bind:['i'],body:chain({
        evidence:bind('edge',['selected',field('offer','i')]),
        neighbour:bind('j',field('right','i')),
        successor:bind('after',field('right','j')),
        replacement:set('token','i',['replacement','edge']),
        join:set('right','i','after'),
        backlink:when(['before','after','n'],{repair:set('left','after','i')}),
        remove:set('offer','j',['none']),
        successor_offer:refresh('i'),
        retire:fix('j'),
        assign:fix('i'),
        prior:when(['before',['zero'],'i'],{
          neighbour:bind('left',field('left','i')),
          update:refresh('left'),assign:fix('left')
        }),
        selection:put('selection',active())
      })}
    }),
    start:bind('position',['initialPosition',['zero']]),
    emit:{iterate:'position',bind:['p'],body:chain({
      ...output(field('token','p')),
      next:bind('q',field('right','p')),
      advance:put('position',['positive',['condition',['before','q','n']],'q'])
    })},
    done:accept
  })
};
