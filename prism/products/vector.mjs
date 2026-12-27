// Specialize the pinned vTensor interpreter at build time. Its stage count,
// slot wires, literals and data-dependent range reductions stay with vTensor.
import {readFileSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [runner, typed] = process.argv.slice(2);
const source = readFileSync(runner,'utf8');
const program = source.match(/^fn vector_activation\([\s\S]*?^}/m)?.[0];
assert.ok(program, 'Missing vTensor activation');
const capacity = Number(program.match(/let mut slots = \[0u64; (\d+)\];/)[1]);
const loop = /    for stage in 0\.\.slots\.len\(\) \{\n([\s\S]*?)\n    }\n    Err\(InvalidTensor\)/;
const body = program.match(loop)[1];
assert.ok(body.includes('vtensor_vector_swiglu::run(profile, stage as u64,'));
const scalar = 'word_value(WordOperation::C1(kind), read(a), read(b))?';
assert.ok(body.includes(scalar));
const stage = body.replace(scalar,`{
                let a = f32::from_bits(read(a) as u32);
                let b = f32::from_bits(read(b) as u32);
                // Verdant ScalarF32 opcodes. Preserve every binary32 rounding.
                let y = match kind {
                    0 => a + b, 1 => a - b, 2 => a * b, 3 => a / b,
                    _ => return Err(InvalidTensor),
                };
                u64::from(y.to_bits())
            }`);
const expanded = Array.from({length:capacity},(_,i)=>
    '    {\n        let stage: usize = '+i+';\n'+stage+'\n    }').join('\n');
console.log('#[inline(always)]\n'+program.replace(loop,expanded+'\n    Err(InvalidTensor)'));
// Expose the typed stage function across the crate boundary. Only compiler
// attributes change in the disposable checkout. Never modify a source checkout.
const code = readFileSync(typed,'utf8');
assert.match(code,/^pub fn run\(/m);
writeFileSync(typed,code.replace(/^pub fn (run|f\d+)\(/gm,'#[inline(always)]\npub fn $1('));
