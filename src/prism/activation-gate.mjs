// The app and the isolation gate join the same registration. ServiceWorker
// ready alone never rejects when an install becomes redundant.
export function activationGate(){
  let settle;
  const result=new Promise(resolve=>{settle=resolve;});
  let registration;
  function bind(container,url,options){
    if(registration)return registration;
    registration=container.register(url,options);
    registration.then(r=>{
      const worker=r.active??r.installing??r.waiting;
      if(!worker){settle(false);return;}
      const state=()=>{
        if(worker.state!=='activated'&&worker.state!=='redundant')return;
        worker.removeEventListener('statechange',state);
        settle(worker.state==='activated');
      };
      worker.addEventListener('statechange',state);
      state();
    }).catch(()=>settle(false));
    return registration;
  }
  async function ready(){
    if(!await result)throw Error('Prism could not install its browser files. Check your connection and storage, then reload.');
  }
  return {bind,ready};
}
export const application=activationGate();
