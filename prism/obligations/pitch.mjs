// One ordered selector has independent logical and storage strides.
// The caller proves bounds and exact correspondence to each original run.
import {support,lowerSupport} from './support.mjs';

export function relation(){
  return support({
    inputs:{offset:'logical',width:'length',pitch:'distance'},
    operators:{
      ordinal:{args:['logical','length'],result:'index',pure:true},
      translate:{args:['index','distance'],result:'physical',pure:true},
      bound:{args:['physical','length'],result:'physical',pure:true}
    },
    expressions:{index:['ordinal','offset','width'],start:['translate','index','pitch'],
      end:['bound','start','width']},roots:['start','end']
  });
}
export function coordinate(){
  const {lines,outputs}=lowerSupport(relation(),['offset','width','pitch'],{
    ordinal:(v,w)=>v+'/'+w,translate:(i,p)=>i+'*'+p,bound:(v,w)=>v+'+'+w
  });
  return '(offset,width,pitch)=>{'+lines.join('')+'return ['+outputs+'];}';
}
