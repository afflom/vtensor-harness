// Scope re-entry prices to optional bids. The mandatory resolver, locks,
// storage writeback and proof authority are independent of this estimate.
import {replace} from '../ready/lower.mjs';
import {reentry,recovery} from '../../prism/obligations/reentry.mjs';

export function price(name,text,observe=false){
  const edit=(from,to)=>{text=replace(text,from,to);};
  if(name==='gather.mjs'){
    text='const recover='+recovery().source+';\n'+text;
    edit('const executable=executionViews(', 'const rates=new Map();const executable=executionViews(');
    edit('      let installedBytes=0;',`      let evidence;
      if(materialized){
        evidence=rates.get(stride);
        if(!evidence)rates.set(stride,evidence={time:0,count:0});
        [evidence.time,evidence.count]=recover(evidence.time,evidence.count,metadataMicros,readMicros,loads,materialized.verified.length);
      }
      let installedBytes=0;`);
    edit('offer.restored=!!materialized','offer.recovery=evidence;offer.restored=!!materialized');
  }
  if(name==='lifetime.mjs'){
    text='const reentry='+reentry().source+';\n'+text;
    edit('if(probability&&!price(restore))return;',`let service=restore;
      if(probability&&victim.recovery){
        const {time,count}=victim.recovery;
        if(!count)return;
        service=time/count;
        if(victim.service){
          const {direct,first,repeat}=victim.service;
          service=reentry(service,direct,first,repeat);
        }
      }
      if(probability&&!price(service))return;`);
    edit('if(probability)micros+=probability*restore;','if(probability)micros+=probability*service;');
  }
  if(name!=='executable.mjs')return text;
  const rates=text.match(/^    const \[encoded,publish,borrow\]=.*;$/m)?.[0];
  const scope=text.match(/^    const \{direct,first,repeat\}=(rowPrices\(.*\));$/m)?.[1];
  if(!rates||!scope)throw Error('Missing price inputs');
  edit('    if(p.sealed){',`    if(p.sealed){
      ${rates}
      if([encoded,publish,borrow].every(x=>Number.isFinite(x)&&x>0))
        p.offer.service=${scope};`);
  edit('p.offer=offer;p.sealed=true;',
    'p.offer=offer;p.sealed=true;offer.recovery=old.recovery;offer.service={direct,first,repeat};');
  if(observe){
    // Both bids see the very same dependency frontier and clocks. Only
    // the released bid chooses the subsequent trajectory in the observer.
    edit('const price=displacement(victims,extra,pressure,exposure);',
      `const price=displacement(victims,extra,pressure,exposure);
      const shadow=repriced(victims,extra,pressure,exposure);
      if(price)globalThis.prismLedger.push(["compare",p.offer.serial,savings,price.micros,shadow?.micros??null,victims.map(v=>v.serial)]);`);
    edit('import {displacement,lifetime,rowPrices}',"import {displacement as repriced} from './lifetime.mjs?reentry';import {displacement,lifetime,rowPrices}");
  }
  return text;
}
