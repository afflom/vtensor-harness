// Derive the two ABI alignments from the pinned provider sources. Refuse
// ambiguous or divergent declarations before compiling a browser runtime.
import {readFileSync,writeFileSync} from 'node:fs';
import graph from '../prism/harness-model.json' with {type:'json'};

function alignment(path, pattern) {
  const values = new Set([...readFileSync(path,'utf8').matchAll(pattern)].map(m => Number(m[1])));
  const [value] = values;
  if (values.size !== 1 || value <= 0 || !Number.isInteger(Math.log2(value))) {
    throw Error('Inconsistent provider alignment in ' + path);
  }
  return value;
}
const workspaceAlignment = alignment('llama.cpp/ggml/src/ggml-cpu/ggml-cpu.c', /^#define\s+GGML_CACHE_LINE\s+(\d+)\s*$/gm);
const prefixAlignment = alignment('llama.cpp/src/llama-kv-cache.cpp', /const uint32_t n_pad(?:_cur)?\s*=\s*(\d+);/g);
const {context,paging} = graph.facets.desiredState.execution;
if (process.argv.includes('--inspect')) console.log(JSON.stringify({workspaceAlignment,prefixAlignment}));
else {
  if (paging.workspaceAlignment !== workspaceAlignment || context.prefixAlignment !== prefixAlignment) {
    throw Error('Prism and GGML disagree on execution geometry');
  }
  writeFileSync('llama.cpp/src/vtensor-geometry.h',
    '#pragma once\nstatic constexpr uint32_t vtensor_kv_alignment = ' + prefixAlignment + 'u;\n');
}
