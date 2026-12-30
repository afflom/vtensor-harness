// Ordered scalar productions compile into a forward-only UTF-8 scanner.
// Literal alternatives become a folded trie, with no allocated input copy.
import assert from 'node:assert/strict';

const scalar=c=>{
  assert.equal(typeof c,'string');
  assert.equal([...c].length,1);
  assert.ok(c.isWellFormed());
  return "'\\u{"+c.codePointAt(0).toString(16)+"}'";
};
function trie(words){
  const edges=new Map();
  for(const [head,...tail] of words){
    if(!edges.has(head))edges.set(head,[]);
    edges.get(head).push(tail);
  }
  const cases=[];
  for(const [key,paths] of edges){
    const leaf=paths.some(p=>!p.length);
    assert.ok(!leaf||paths.length===1,'ambiguous contraction');
    cases.push('Some('+scalar(key)+')=>{'+(leaf?'return text.len()-look.as_str().len();':trie(paths))+'}');
  }
  return 'match look.next().map(fold){'+cases.join(',')+',_=>{}}';
}
export function partition(spec,identity,{contractions}){
  assert.equal(spec.partition,identity.partition);
  assert.equal(spec.case,'lower');
  assert.deepEqual(spec.resolution,['exact','merge']);
  assert.deepEqual(spec.order,['rank','left']);
  assert.deepEqual(spec.key,['left','vocabulary','right']);
  assert.ok(spec.newline.length);
  const lines=spec.newline.map(scalar).join('|');
  const vocabulary={piece:'pieces',offset:'offsets',unit:'single',exact:'order',stop:'terminal',
    edge:'pairs',priority:'rank',joined:'output'};
  assert.deepEqual(spec.tables,vocabulary,'unknown lexical view');
  const tables=Object.entries(spec.tables).map(([key,file])=>
    'static '+key.toUpperCase()+':&[u8]=include_bytes!("../'+file+'.bin");');
  const code=[...tables,`pub fn piece(id:usize)->&'static [u8]{
    &PIECE[at(OFFSET,id)..at(OFFSET,id+1)]
}
pub fn end(id:usize)->bool { STOP[id]!=0 }
pub fn count()->usize { STOP.len() }
fn fold(c:char)->char{
    let cp=c as u32;
    match LOWER.binary_search_by_key(&cp,|v|v.0){
      Ok(k)=>char::from_u32(LOWER[k].1).unwrap(),Err(_)=>c
    }
}
fn nl(c:char)->bool{matches!(c,${lines})}
fn boundary(text:&str)->usize{
    let mut tail=text.chars();
    let first=tail.next().unwrap();
    let kind=category(first);
    let second=tail.clone().next().map(category);
`];
  const classes=new Set();
  assert.deepEqual(spec.rules.map(rule=>rule[0]),['contraction','single','run','run','gap']);
  for(const [op,group,prefix,suffix] of spec.rules){
    if(op==='contraction'){
      assert.equal(group,undefined);
      code.push('if first=='+scalar(spec.prefix)+'{let mut look=tail.clone();'+trie(contractions)+'}');
      continue;
    }
    assert.match(group,/^[LNPS]$/);
    assert.ok(!classes.has(group));
    classes.add(group);
    const k="b'"+group+"'";
    if(op==='single')code.push('if kind=='+k+'{return first.len_utf8()}');
    if(op==='run'){
      const [mode,pattern]=prefix;
      assert.ok(mode==='except'||mode==='only');
      const guard=pattern==='newline'?'nl(first)':'first=='+scalar(pattern);
      assert.ok(suffix===undefined||suffix==='newline');
      code.push(`if kind==${k} || (${mode==='except'?'!':''}(${guard}) && second==Some(${k})){
          let mut chars=tail.peekable();
          let mut n=first.len_utf8();
          while let Some(c)=chars.next_if(|c|category(*c)==${k}){n+=c.len_utf8();}
          ${suffix?'while let Some(c)=chars.next_if(|c|nl(*c)){n+=c.len_utf8();}':''}
          return n;
      }`);
    }
    if(op==='gap'){
      assert.equal(prefix,'newline');
      code.push(`assert_eq!(kind,${k});
        let mut n=first.len_utf8();
        let mut previous=0;
        let mut line=if nl(first){n}else{0};
        for c in tail {
            if category(c)!=${k}{break;}
            previous=n;
            n+=c.len_utf8();
            if nl(c){line=n;}
        }
        if line!=0 {line} else if n<text.len() && previous!=0 {previous} else {n}
      }`);
    }
  }
  code.push(`fn pair(left:usize,right:usize)->u64 {
    left as u64 * count() as u64 + right as u64
}
pub fn extend(mut text:&str,ids:&mut Vec<usize>){
    let mut workspace=Rewrites::default();
    while !text.is_empty(){
        let (segment,rest)=text.split_at(boundary(text));
        let x=segment.as_bytes();
        match lookup(EXACT.len()/size_of::<u32>(),|i|piece(at(EXACT,i)).cmp(x)){
            Some(i)=>ids.push(at(EXACT,i)),
            None=>workspace.resolve(x.iter().map(|&b|at(UNIT,b as usize)),ids,|a,b|{
                let key=pair(a,b);
                let words=EDGE.as_chunks::<{size_of::<u64>()}>().0;
                let edge=lookup(words.len(),|i|u64::from_le_bytes(words[i]).cmp(&key))?;
                Some((at(PRIORITY,edge),at(JOINED,edge)))
            }),
        }
        text=rest;
    }
}`);
  return code.join('\n')+'\n';
}
