// Stage a separate comparison backend. The packaged provider is untouched.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import catalog from '../prism/experts.json' with { type: 'json' };
import release from '../prism/qwen.json' with { type: 'json' };
const src = process.argv[2];
assert.equal(catalog.root, release.root);
mkdirSync(join(src, 'products'));
for (const file of ['disclosed.rs', 'grid.bin', 'rows.rs', 'consequence.rs'])
  copyFileSync('prism/products/' + file, join(src, 'products', file));
copyFileSync('tools/leaf-provider.rs', join(src, 'leaves.rs'));
const size = Buffer.from(catalog.root.split(':')[1], 'hex').length;
const lines = [];
for (const { entries } of catalog.shards)
  for (const { name, stride, leaves } of entries) {
    if (!/\.ffn_(gate|up)_exps\.weight$/.test(name)) continue;
    const ids = Buffer.from(leaves, 'base64');
    assert.equal(ids.length, size * release.geometry.expert_count);
    const rows = Array.from(
      { length: ids.length / size },
      (_, i) => '[' + Array.from(ids.subarray(i * size, (i + 1) * size)) + ']',
    );
    lines.push('b' + JSON.stringify(name) + '=> Some((' + stride + ', &[' + rows + '])),');
  }
writeFileSync(
  join(src, 'catalog.rs'),
  `fn catalog(name:&[u8])->Option<(usize,&'static [[u8;${size}]])>{
match name { ${lines.join('\n')} _=>None }
}`,
);
function edit(file, changes) {
  const path = join(src, file);
  let data = readFileSync(path, 'utf8');
  for (const [key, text] of changes) {
    assert.equal(data.split(key).length, 2, key);
    data = data.replace(key, text);
  }
  writeFileSync(path, data);
}
edit('schedule.rs', [
  ['pub costs: Costs,', 'pub costs: Costs, pub leaves: Mutex<super::leaves::Provider>,'],
  [
    'self.owner.costs.publish();',
    'self.owner.leaves.lock().unwrap_or_else(|e|e.into_inner()).end_graph(); self.owner.costs.publish();',
  ],
]);
edit('runner.rs', [
  ['mod schedule;', 'mod schedule; #[path="leaves.rs"] mod leaves;'],
  [
    'if live != 0 {\n        let lanes=execution.threads.min(live);',
    `
    // Only the single-input routed gate/up decode shape is under test.
    let mut projected=false;
    if live!=0 && indices.is_some() && prepared.len()==1 && groups.iter().all(|g|g.3==1){
        if let Some(x)=(&prepared[0] as &dyn std::any::Any).downcast_ref::<Vec<linear::GroupedQ8Block>>() {
            let src=tensor.source(0).ok_or(BackendError::InvalidTensor)?;
            let name=src.name.iter().take_while(|&&v|v!=0).map(|&v|v as u8).collect::<Vec<_>>();
            if name.ends_with(b".ffn_gate_exps.weight") || name.ends_with(b".ffn_up_exps.weight"){
                execution.owner.leaves.lock().map_err(BackendError::invalid)?.apply(
                  execution,&name,&weights,schedule,x,height,&mut results[..live])?;
                projected=true;
            }
        }
    }
    if live!=0 && !projected {
        let lanes=execution.threads.min(live);`,
  ],
]);
