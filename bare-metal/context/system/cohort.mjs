// Lift an indexed producer over the unresolved support of its consumers.
// The contract region owns hit/miss selection. Only its evaluation leaves
// can construct a representation. Numerical order remains the row law's.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {support,lowerSupport} from '../../../prism/obligations/support.mjs';
import {specialize} from './resolution.mjs';

const binary=(type,result=type)=>({args:[type,type],result,pure:true});
const price={
  inputs:{rows:'extent',blocks:'extent',owners:'extent',absent:'extent',capacity:'bytes',
    direct:'products',construction:'products'},
  operators:{
    product:binary('extent'),work:{args:['products','extent'],result:'products',pure:true},
    storage:{args:['bytes','extent'],result:'bytes',pure:true},add:binary('bytes'),
    table:{args:['extent'],result:'bytes',pure:true},
    link:{args:['extent'],result:'bytes',pure:true},
    view:{args:['extent'],result:'bytes',pure:true},
    less:binary('products','flag'),fits:binary('bytes','flag'),both:binary('flag')
  },
  expressions:{
    requests:['product','rows','owners'],baseline:['work','direct','requests'],
    build:['work','construction','absent'],saving:['less','build','baseline'],
    tableCharge:['table','blocks'],keep:['storage','tableCharge','absent'],
    extent:['product','blocks','owners'],links:['link','extent'],views:['view','owners'],
    transient:['add','links','views'],peak:['add','keep','transient'],
    admitted:['fits','peak','capacity'],select:['both','saving','admitted']
  },roots:['select']
};
const mul=(a,b)=>a+'.checked_mul('+b+')?';
const allocation=type=>count=>'crate::platform::charge('+count+'.checked_mul(size_of::<'+type+'>())?)?';
const bindings={product:mul,storage:mul,work:mul,table:allocation('Self'),link:allocation('Bound'),
  view:allocation('&[Bound]'),add:(a,b)=>a+'.checked_add('+b+')?',
  less:(a,b)=>a+'<'+b,fits:(a,b)=>a+'<='+b,both:(a,b)=>a+'&&'+b};

function admission(relation){
  const {lines,outputs}=lowerSupport(relation,['rows','blocks','owners','absent','capacity',
    'super::CORRECTION_PRODUCTS','Self::COUNT'],bindings);
  return `impl Terms {
    pub fn admit(rows:usize,blocks:usize,owners:usize,absent:usize,capacity:usize)->bool{
        if rows==0||blocks==0||owners==0||absent>owners{return false;}
        let feasible=||{
            ${lines.join('\n            ')}
            Some(${outputs[0]})
        };
        feasible()==Some(true)
    }
}
`;
}

export function family(region,measured=false){
  return `impl Frontier<'_> {
    ${region.source}

    fn factor(&mut self,op:Operand,src:&[&Key],packets:&[&Packet],owners:&[usize],
              unique:&[&Key],rows:usize)->Vec<V>{
        use packed::{Bound,Terms};
        let w=op.weight;
        let blocks=w.n/prism_products::LANES;
        // The resolver emits a stable subsequence of the exact input
        // partition. A key reference names its owner within this call only.
        let demanded=||{
            let mut entries=unique.iter().zip(owners);
            src.iter().map(move |key|{
                let (_,i)=entries.find(|(p,_)|core::ptr::eq(**p,*key)).expect("foreign activation");
                packets[*i]
            })
        };
        let absent=demanded().filter(|p|p.terms.get().is_none()).count();
        let room=self.product_budget().saturating_sub(self.db.products.charged);
${measured?`        if !Terms::admit(rows,blocks,src.len(),absent,room){
            return self.evaluate(op,src);
        }
        let count=blocks.checked_mul(src.len()).unwrap();
        let applied=count.checked_mul(w.rows).unwrap();
        let stream=self.db.receipt.stream;
        if !self.db.choose_indexed(w.fmt,src.len(),blocks,w.rows,absent){
            let output=self.evaluate(op,src);
            self.db.record_direct(w.fmt,src.len(),applied,self.db.receipt.stream-stream);
            return output;
        }
        let mut preparation=0;
`:`        if !Terms::admit(rows,blocks,src.len(),absent,room){
            return self.evaluate(op,src);
        }
`}        let start=ticks();
        let r=&mut self.db.receipt;
        let mut links=Vec::with_capacity(blocks*src.len());
        for (key,p) in src.iter().zip(demanded()){
            let groups=key.grouped_view();
            assert_eq!(groups.len(),blocks);
            let terms=p.terms.get_or_init(||{
                r.partial_built+=blocks;
${measured?`                let at=ticks();
                let table=groups.iter().map(Terms::new).collect();
                preparation+=ticks()-at;
                table`:'                groups.iter().map(Terms::new).collect()'}
            });
            assert_eq!(terms.len(),blocks);
            links.extend(groups.iter().zip(terms).map(|(g,t)|Bound(g,t)));
        }
        let views:Vec<_>=links.chunks_exact(blocks).collect();
        r.partial_bound+=links.len();
        r.partial_rows+=links.len()*w.rows;
${measured?`        let setup=ticks()-start;
        let projection=Self::projection(self.db,op,src.len());
        let output=Self::checked(w,w.kernel().partial(projection,&views));
        let end=ticks();
        drop(views);
        drop(links);
        let binding=setup+(ticks()-end);
        let r=&mut self.db.receipt;
        r.partial_ticks+=binding;
        let elapsed=r.stream-stream;
        self.db.record_lookup(w.fmt,src.len(),applied,elapsed);
        self.db.record_bind(w.fmt,src.len(),count,binding-preparation);
        if absent!=0{self.db.record_build(w.fmt,src.len(),absent*blocks,preparation);}
        output`:`        r.partial_ticks+=ticks()-start;
        let projection=Self::projection(self.db,op,src.len());
        Self::checked(w,w.kernel().partial(projection,&views))`}
    }

    fn apply<const N:usize>(&mut self,ops:[Operand;N],inputs:&[&Packet<'_>])->[Vec<V>;N]{
        assert!(!inputs.is_empty());
        let mut partitions:[Option<(demand::Partition,Vec<&Key>)>;dispatch::PACKET_CLASSES]=
            core::array::from_fn(|_|None);
        // A private composition has no result-cache branches. Only in
        // that scope are future compatible row uses already guaranteed.
        let mut remaining=[0usize;dispatch::PACKET_CLASSES];
        for op in &ops{
            let w=op.weight;
            assert!(inputs.iter().all(|p|p.x.len()==w.n));
            if self.composing&&w.kernel().correction(){
                let total=&mut remaining[w.kernel().class() as usize];
                *total=total.checked_add(w.rows).expect("invalid row domain");
            }
        }
        ops.map(|op|{
            let w=op.weight;
            let class=w.kernel().class();
            let index=class as usize;
            let sole;
            let (part,keys,owners):(Option<&demand::Partition>,&[&Key],&[usize])=if let [one]=inputs{
                sole=[one.key(class,&mut self.db.receipt)];
                (None,&sole,&[0])
            }else{
                let (part,keys)=partitions[index].get_or_insert_with(||{
                    let all:Vec<_>=inputs.iter().map(|p|p.key(class,&mut self.db.receipt)).collect();
                    let (mut part,slots)=demand::Partition::indexed(all.iter().copied());
                    for (i,p) in inputs.iter().enumerate(){
                        if p.terms.get().is_some(){part.owners[slots[all[i]]]=i;}
                    }
                    let keys=part.owners.iter().map(|&i|all[i]).collect();
                    self.db.receipt.partitions+=1;
                    (part,keys)
                });
                (Some(part),keys,&part.owners)
            };
            let result=if w.kernel().correction(){
                let rows=if self.composing{
                    let rows=remaining[index];
                    remaining[index]-=w.rows;
                    rows
                }else{w.rows};
                self.represented(op,keys,inputs.len(),inputs,owners,keys,rows)
            }else{
                self.contract(op,keys,inputs.len())
            };
            match part{Some(p)=>p.expand(result),None=>result}
        })
    }
}
`;
}

export function derive(x,kappa,evidence,path,archive={}){
  const priceGraph=support(price);
  const region=specialize(x.equivalence.substitutions.products.domain);
  const files={cohort:family(region),support:admission(priceGraph)};
  const prior=JSON.parse(readFileSync(path));
  assert.equal(prior.modelKappa,x.provider);
  const bindings={},before={};
  for(const [name,unit,start,end] of [
    ['products','cohort','    // A composition owns','include!("projection.rs");'],
    ['partial','support','    // Compare integer products','    pub fn new(group:']
  ]){
    const file='src/'+name+'.rs';
    const old=readFileSync(path.replace(/continuation\.json$/,name+'.rs'),'utf8');
    const current=archive[name]??readFileSync(file,'utf8');
    const first=old.indexOf(start),last=old.indexOf(end);
    assert.ok(first>0&&last>first);
    const insertion='}\ninclude!("../.local/system/'+unit+'.rs");\n'+(name==='partial'?'impl Terms {\n':'\n');
    assert.equal(old.slice(0,first)+insertion+old.slice(last),current,'changed surrounding '+file);
    assert.equal(prior.artifacts[file],kappa(Buffer.from(old)));
    before[name]=old;
    bindings[file]=[prior.artifacts[file],kappa(Buffer.from(current))];
  }
  const projections=Object.fromEntries(Object.entries(files).map(([name,value])=>
    ['.local/system/'+name+'.rs',kappa(Buffer.from(value))]));
  const witness={relation:'unresolved support',evidence,bindings,projections,price:priceGraph,
    resolution:region.trace,coefficient:kappa(Buffer.from(JSON.stringify(x.representations.affine)))};
  return {witness,files,before};
}
