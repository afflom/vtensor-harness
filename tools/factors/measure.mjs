import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import measurements from '../../prism/resolution/index.json' with {type:'json'};
const dir=process.argv[2],results={};
for(const host of ['linux','browser']){
  results[host]={program:JSON.parse(readFileSync(dir+'/'+host+'.json')),cases:[]};
}
const start=process.hrtime.bigint();
let browser;
const {instance}=await WebAssembly.instantiate(readFileSync(dir+'/browser/check.wasm'),{env:{
  now:()=>Number(process.hrtime.bigint()-start),
  record:(a,b)=>browser.push([a,b])
}});
for(const {width:d,heads:h,columns:n,calls:r} of measurements.cases){
  const input=[d,h,n,r];
  const linux=execFileSync(dir+'/linux/check',input.map(String)).toString().trim().split('\n')
    .map(row=>row.split(' ').map(Number));
  browser=[];
  instance.exports.boundaries(d,h);
  for(const reverse of [false,true,true,false])instance.exports.trial(...input,reverse);
  for(const [host,ns] of Object.entries({linux,browser})){
    results[host].cases.push({input,ns});
  }
}
console.log(JSON.stringify(results,null,2));
