// Times are microseconds. Separate the first measured invocation of a
// path from its sustained observations. Predict with the running mean
// and last sample, weighting each by inverse cumulative absolute error.
// Both errors are scored against the next sample before updating.
export function executionPrice(){
  let startup,mean,last,n=0,meanError=0,lastError=0;
  return {
    add(micros){
      if(!Number.isFinite(micros)||micros<0)throw Error('Invalid execution time');
      if(!micros)return;
      if(startup===undefined){startup=micros;return;}
      if(n){
        meanError+=Math.abs(mean-micros);
        lastError+=Math.abs(last-micros);
      }
      last=micros;
      ++n;
      mean=n===1?micros:mean+(micros-mean)/n;
    },
    get sustained(){return n;},
    get estimate(){
      const loss=meanError+lastError;
      return loss?(lastError*mean+meanError*last)/loss:mean??startup;
    }
  };
}

// The unchosen alternative must still be observable. Fund a new
// comparison from measured direct work on eligible demand. Requiring
// the average direct work per probe to cover all exploration so far
// makes the cost of sampling sublinear at a stable price. No fixed
// number of observations can permanently close an alternative.
export function executionPrices(){
  const direct=executionPrice(),publish=executionPrice(),read=executionPrice();
  let probes=0,calibration=0,eligible=0,publications=0,uses=0,expansion=0;
  return {direct,publish,read,
    // A conversion and its subsequent reads replace one direct product
    // each. Count realized uses only, at current sustained prices.
    // The resulting margin per publication prices an irreversible
    // expansion independently of the route forecast.
    converted(growth){++publications;expansion+=growth;},
    reused(){++uses;},
    get margin(){
      if(!publications||!direct.estimate||!publish.estimate||!read.estimate)return 0;
      const avoided=uses*(direct.estimate-read.estimate);
      return direct.estimate-publish.estimate+(avoided-calibration-expansion)/publications;
    },
    charge(micros){eligible+=micros;},
    probe(micros){++probes;calibration+=micros;},
    get due(){
      return !probes||eligible>=probes*calibration;
    },
    get cost(){return probes?calibration/probes:undefined;}
  };
}
