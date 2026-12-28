// Private immutable extents. The trusted principal grants a root through
// an independent channel, never a pointer read back from this directory.
import {openSync,closeSync,writeFileSync,fsyncSync,readFileSync,linkSync,unlinkSync,statSync,constants} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {isLabel} from '../node_modules/prism-code/src/uorc.mjs';

export function directory(dir,{signal,scope,capacity,authorize}){
  const st=statSync(dir);
  if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o077))
    throw Error('Private state directory required');
  function path(address){
    if(!isLabel(6,address))throw Error('Invalid extent address');
    return join(dir,address);
  }
  function get(address){
    const fd=openSync(path(address),constants.O_RDONLY|constants.O_NOFOLLOW);
    try{return readFileSync(fd);}finally{closeSync(fd);}
  }
  function put(address,data){
    const name=path(address),temp=join(dir,randomUUID());
    const fd=openSync(temp,'wx',0o600);
    try{
      writeFileSync(fd,data);
      fsyncSync(fd);
      try{linkSync(temp,name);}
      catch(error){
        if(error.code!=='EEXIST')throw error;
        if(!get(address).equals(data))throw Error('Inconsistent immutable extent');
        return false;
      }
      return true;
    }finally{closeSync(fd);unlinkSync(temp);}
  }
  function flush(){
    const fd=openSync(dir,constants.O_RDONLY);
    try{fsyncSync(fd);}finally{closeSync(fd);}
  }
  return Object.freeze({get,put,flush,signal,scope,capacity,authorize});
}
