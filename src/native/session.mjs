import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {deflateRaw,inflateRaw} from 'node:zlib';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {lstat,mkdir,readFile,unlink,writeFile} from 'node:fs/promises';
import {address} from '../prism/admission.mjs';
import {product} from '../prism/qwen.mjs';
import {RequestError,prefix} from './contracts.mjs';

const compress=promisify(deflateRaw),expand=promisify(inflateRaw);
const algorithm='aes-256-gcm',nonceBytes=12,tagBytes=16;
export const authority=req=>address({model:product.root,bearer:req.headers.authorization??null,
  project:req.headers['openai-project']??null,organization:req.headers['openai-organization']??null});

// Explicitly stored histories live under the private service authority. A
// foreground instance has only its own lifetime. No path is supplied by a client.
// Construct the private store once, only on the first actual persistence
// or compaction dependency. Ordinary Chat turns never touch session storage.
export function serviceStore(unit){
  let opened;
  return Object.fromEntries(['put','get','delete','compact','expand'].map(method=>
    [method,async(...args)=>(await (opened??=openStore(unit)))[method](...args)]));
}

async function openStore(unit){
  const dir=join(unit,'responses');
  await mkdir(dir,{recursive:true,mode:0o700});
  const st=await lstat(dir);
  if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o077))throw Error('Untrusted response storage');
  const path=join(dir,'key');
  try{await writeFile(path,randomBytes(32),{flag:'wx',mode:0o600});}
  catch(e){if(e.code!=='EEXIST')throw e;}
  return sessions(dir,await readFile(path));
}

export function sessions(dir,key=randomBytes(32)){
  const records=new Map();
  async function seal(data,scope){
    const nonce=randomBytes(nonceBytes);
    const cipher=createCipheriv(algorithm,key,nonce);
    cipher.setAAD(Buffer.from(scope));
    const payload=await compress(Buffer.from(JSON.stringify(data)));
    return Buffer.concat([nonce,cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
  }
  async function open(data,scope){
    const cipher=createDecipheriv(algorithm,key,data.subarray(0,nonceBytes));
    cipher.setAAD(Buffer.from(scope));
    cipher.setAuthTag(data.subarray(-tagBytes));
    const body=Buffer.concat([cipher.update(data.subarray(nonceBytes,-tagBytes)),cipher.final()]);
    return JSON.parse(await expand(body));
  }
  const name=(owner,id)=>address({owner,id,format:'prism.responses.v1'});
  return {
    async put(owner,response,messages){
      const k=name(owner,response.id);
      const data=await seal({response,messages,history:prefix(messages)},k);
      if(dir)await writeFile(join(dir,k),data,{flag:'wx',mode:0o600});
      else records.set(k,data);
    },
    async get(owner,id){
      const k=name(owner,id);
      try{
        const data=dir?await readFile(join(dir,k)):records.get(k);
        if(!data)return;
        const result=await open(data,k);
        if(result.history!==prefix(result.messages))throw Error('Invalid continuation');
        return result;
      }catch(e){if(e.code!=='ENOENT')throw e;}
    },
    async delete(owner,id){
      const k=name(owner,id);
      if(!dir)return records.delete(k);
      try{await unlink(join(dir,k));return true;}
      catch(e){if(e.code==='ENOENT')return false;throw e;}
    },
    async compact(owner,id,messages){
      return (await seal(messages,name(owner,id))).toString('base64url');
    },
    async expand(owner,item){
      try{return await open(Buffer.from(item.encrypted_content,'base64url'),name(owner,item.id));}
      catch{throw new RequestError('Invalid compaction item','input');}
    }
  };
}
