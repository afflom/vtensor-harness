// Lower the established assembly and receipt checks over the authenticated
// predecessor of this release. Nothing in the numerical provider changes.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const [driver]=process.argv.splice(2,1);
assert(['assemble','bind','contractions','upgrade','trial'].includes(driver));
const upgrade=driver==='upgrade';
const url=new URL('../'+(upgrade?'overlap':'cohort')+'/'+driver+'.mjs',import.meta.url);
registerHooks({load(path,context,next){
  const result=next(path,context);
  if(path!==url.href)return result;
  const source=Buffer.from(result.source).toString();
  if(driver==='trial'){
    const key='elapsedMs,independent}';
    assert.equal(source.split(key).length,2);
    return {...result,source:source.replace(key,'elapsedMs,independent,verification:(await health()).verification}')};
  }
  const parent=upgrade?'prism/cohort':'prism/activation';
  assert(source.includes(parent));
  let text=source.replaceAll(parent,'prism/witness');
  if(upgrade){
    const line='return {...sample,modelKappa:health.modelKappa};';
    assert.equal(text.split(line).length,2);
    text=text.replace(line,'return {...sample,modelKappa:health.modelKappa,verification:health.verification,settled:reload?undefined:(await (await fetch(host+target.routes.health)).json()).verification};');
  }
  return {...result,source:text};
}});
await import(url);
