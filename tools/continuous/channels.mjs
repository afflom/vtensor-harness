// Split the two producers at their source. The native logger has a JSONL
// stdout ABI. Provider receipts retain their independently framed stderr ABI.
// Neither a log prefix nor untrusted log text can become a control record.
import assert from 'node:assert/strict';

export function separateChannels(input){
  const specialize=(match,to)=>{
    assert.equal(input.split(match).length,2,'Ambiguous native host boundary');
    input=input.replace(match,()=>to);
  };
  specialize("'--offline',","'--offline', '--log-jsonl',");
  specialize("stdio:['pipe','ignore','pipe']","stdio:['pipe','pipe','pipe']");
  specialize('const log = createInterface({ input: child.stderr });',`const control = createInterface({ input: child.stderr });
  const diagnostics = createInterface({ input: child.stdout });`);
  specialize("log.on('line', line => {",`let reported=false;
  const activated=()=>{
    if(!reported&&started&&admittedLayout&&layoutWidth===undefined){
      reported=true;
      listening.dispatchEvent(new Event('ready'));
    }
  };
  control.on('line', line => {`);
  specialize('sdk.providerLayout(admittedLayout,config.activation);',
    'sdk.providerLayout(admittedLayout,config.activation);\n        activated();');
  const end=input.indexOf('    const match = line.match(/\\bvTensor');
  const boundary=input.indexOf('  try {\n    const {info,defaults}',end);
  assert(end>0&&boundary>end);
  const admission=input.slice(end,boundary);
  const handler=admission.replace("listening.dispatchEvent(new Event('ready'));",'activated();');
  assert.notEqual(admission,handler);
  specialize(admission,`    if (!started && /error|failed|unsupported/i.test(line)) console.error(line);
  });
  diagnostics.on('line', record => {
    if(started)return;
    let message;
    try { message=JSON.parse(record); }
    catch(error){ stopped.abort(error);child.kill('SIGTERM');return; }
    if(message?.type!=='log'||typeof message.msg!=='string')return;
    const line=message.msg.trimEnd();
`+handler);
  return input;
}
