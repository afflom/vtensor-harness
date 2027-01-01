// Independent reference: linearize grants by their start coordinate,
// then replay the original remainder law using quotient and residue.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {dispatchProgram} from '../system/dispatch.mjs';
const execution=JSON.parse(readFileSync('system/board.json')).admission.prismModel.facets.desiredState.execution;
const source=dispatchProgram(execution);
for(const change of [
  x=>delete x.dispatch,
  x=>x.frames.borrow='mutable',
  x=>x.dispatch.steps.reverse(),
  x=>x.dispatch.region.operands[0].sharedOver.pop(),
  x=>x.dispatch.grant.end[0]='subtract',
  x=>x.dispatch.grant.participants.reverse(),
  x=>x.dispatch.ordered.pop(),
  x=>x.dispatch.region.scopes[0].drain.pop(),
  x=>x.dispatch.local.push(x.dispatch.invariant.pop())
]){
  const altered=structuredClone(execution);
  change(altered);
  assert.throws(()=>dispatchProgram(altered));
}

const test=`
use joined::Cursor;
use std::{thread,sync::Mutex,ops::Range};
fn check(n:usize,width:usize,parallel:bool){
    let cursor=Cursor::new(n,width);
    let active=cursor.participants();
    assert_eq!(active,n.min(width));
    let ledger=Mutex::new(Vec::new());
    let visit=|id| {
        let mut entered=false;
        cursor.acquire(|grant|{
            assert!(!entered);
            entered=true;
            grant.consume(id,&|lane,r:Range<usize>|{
                assert_eq!(id,lane);
                assert!(r.start<r.end && r.end<=n);
                ledger.lock().unwrap().push(r);
                if parallel {thread::yield_now();}
            });
        });
    };
    if parallel{
        thread::scope(|s|{
            for lane in 0..active {s.spawn(move||visit(lane));}
        });
    }else{visit(0);}
    cursor.acquire(|_|panic!("reacquired exhausted grant"));
    let mut ranges=ledger.into_inner().unwrap();
    ranges.sort_by_key(|r|r.start);
    let mut start=0;
    for r in ranges {
        let left=n-start;
        let step=left/active+usize::from(left%active!=0);
        assert_eq!(r,start..start+step);
        start+=step;
    }
    assert_eq!(start,n);
}

fn main(){
    let width=thread::available_parallelism().unwrap().get();
    for w in 1..=width {
        for n in [0,1,w-1,w,w+1,w*w,usize::MAX-1,usize::MAX] {
            check(n,w,false);
        }
    }
    check(width*width,width,true);
    check(usize::MAX,width,true);
    // Stall the holder of the first range while another lane drains all
    // successors. Completion order is independent of ownership order.
    let cursor=Cursor::new(usize::MAX,2);
    let mut grants=0;
    cursor.acquire(|first|{
        grants+=1;
        cursor.acquire(|second|{
            grants+=1;
            second.consume(1,&|_,r|assert!(r.start>usize::MAX/2));
        });
        cursor.acquire(|_|panic!("duplicate binding"));
        first.consume(0,&|_,r|assert_eq!(r,0..usize::MAX/2+1));
    });
    assert_eq!(grants,2);
    assert!(std::panic::catch_unwind(||Cursor::new(1,0)).is_err());
    println!("Joined disjoint grants through usize::MAX, including {} concurrent participants",width);
}
`;
const dir=mkdtempSync(join(tmpdir(),'joined-'));
try{
  const path=join(dir,'joined.rs'),binary=join(dir,'joined');
  writeFileSync(path,source+test);
  execFileSync('rustc',['--edition=2021','-Dwarnings','-Coverflow-checks=yes',path,'-o',binary]);
  process.stdout.write(execFileSync(binary,[],{stdio:'pipe'}));
}finally{rmSync(dir,{recursive:true,force:true});}
