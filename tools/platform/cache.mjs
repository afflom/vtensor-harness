import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import released from '../../prism/shell/compiled.json' with {type:'json'};
import install from '../../prism/shell/initial.json' with {type:'json'};

export function closure(entries,selected){
  const modules=entries.filter(([name])=>name.endsWith('.wasm'));
  assert.deepEqual(modules.map(([,sha])=>sha),[selected],'Different numerical program');
  const cache={entries:entries.length,digest:identity([...entries].sort())};
  assert.deepEqual(cache,install.cache,'Different installed application');
  return {cache,selected,address:released.address};
}
