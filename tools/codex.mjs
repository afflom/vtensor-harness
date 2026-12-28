// Print only a dedicated provider definition and its model catalog.
// No writes to a user's global configuration or unrelated provider entries.
import {posix} from 'node:path';
import {homedir} from 'node:os';
import {target} from '../src/native/api.mjs';
import {product} from '../src/prism/qwen.mjs';

const origin='http://'+target.host+':'+target.port;
const {id,title,context}=product;
const url=origin+posix.dirname(target.routes.responses);
const res=await fetch(url+'/models/'+id);
if(!res.ok)throw Error('Start the current Prism service before generating its profile');
const model=await res.json();
if(model.id!==id||model.meta.n_ctx!==context||!model.capabilities.tools)
  throw Error('The installed service does not meet the Prism contract');
const catalog=posix.join(homedir(),'.local/share/codex-'+id,id+'-model.json');
const profile=[
  'model = '+JSON.stringify(id),'model_provider = '+JSON.stringify(id),
  'model_context_window = '+context,'model_catalog_json = '+JSON.stringify(catalog),
  'web_search = "disabled"','','[model_providers.'+id+']',
  'name = '+JSON.stringify(title),'base_url = '+JSON.stringify(url),
  'wire_api = "responses"','requires_openai_auth = false',
  'supports_websockets = '+target.protocols.transports.includes('websocket')
].join('\n');
const spec={slug:id,display_name:title,description:'Local Prism inference via vTensor',
  shell_type:'disabled',visibility:'list',supported_in_api:true,support_verbosity:false,
  priority:1,supported_reasoning_levels:model.capabilities.reasoning.map(effort=>({effort,description:effort})),
  base_instructions:product.systemPrompt,input_modalities:model.capabilities.input,
  context_window:context,max_context_window:context,supports_search_tool:false,
  experimental_supported_tools:[],truncation_policy:{mode:'tokens',limit:context}};
if(process.argv[2]==='profile')console.log(profile);
else if(process.argv[2]==='catalog')console.log(JSON.stringify({models:[spec]},null,2));
else throw Error('Expected profile or catalog');
