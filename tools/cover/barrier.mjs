// One reader per activation. An issue records coverage, never authority
// to use the bytes. Only a successful receiver join may publish readiness.
export function barrier(count,bits){
  if(!Number.isSafeInteger(count)||count<=0||bits!==Uint8Array.BYTES_PER_ELEMENT*8)
    throw Error('Invalid fixed cover');
  let unseen=count,ready=false;
  const marked=new Uint8Array(Math.ceil(count/bits));
  return {
    issued(index){
      if(!Number.isSafeInteger(index)||index<0||index>=count)throw Error('Unbound fixed frame');
      const offset=Math.floor(index/bits),bit=1<<(index%bits);
      if(!(marked[offset]&bit)){
        marked[offset]|=bit;
        unseen--;
      }
    },
    received(failed){
      if(failed||ready||unseen)throw Error('Incomplete fixed cover');
      ready=true;
    },
    require(){
      if(!ready)throw Error('Missing receiver settlement');
    }
  };
}
