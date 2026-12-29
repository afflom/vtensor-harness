import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { readObjects, formatOf } from '../../node_modules/prism-code/src/uorc.mjs';
import { kappa } from '../../node_modules/prism-code/src/blake3.mjs';
import { equalKappa } from '../prism/simd.mjs';
import { modelKappa } from '../prism/admission.mjs';
import model from '../../prism/harness-model.json' with {type:'json'};

export async function unpackRuntime(asset, expected, admitted) {
  const bytes = gunzipSync(asset);
  if (formatOf(bytes) !== 6 || !equalKappa(kappa(bytes), expected)) throw Error('Native bundle mismatch');
  const [manifest, ...files] = readObjects(bytes);
  const { graph, entries } = JSON.parse(new TextDecoder().decode(manifest));
  if (!equalKappa(graph, modelKappa) || entries.length !== files.length ||
      new Set(entries.map(e => e.path)).size !== entries.length) throw Error('Invalid native package');
  // Bind the worker to the same addressed operand as the production flow.
  // The per-object verification below already hashes every payload once.
  const provider = entries.find(e => e.path === 'lib/libvtensor_backend.so');
  if (!provider || !equalKappa(provider.kappa, model.facets.desiredState.execution.schedule.routed.backend))
    throw Error('Unbound vTensor provider');
  const root = await mkdtemp(join(tmpdir(), 'prism-'));
  try {
    for (const [i, item] of entries.entries()) {
      if (!/^(bin|lib|host-lib)\/[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(item.path) ||
          !equalKappa(item.kappa, kappa(files[i]))) throw Error('Invalid native object');
      const path = join(root, item.path);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, files[i], { mode: item.path.startsWith('bin/') ? 0o700 : 0o600, flag: 'wx' });
    }
    admitted?.(entries);
    return root;
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}
