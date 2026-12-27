// One counter stream per child. Never sum the worker clocks with graph
// wall time, or count a borrowed mapped span as a physical disk read.
const counts = [
  'projections','promptProjections','references','plans','plansReused','hits','prepared','retired',
  'direct','indexed','operands','operandsReused','quotes','observations','contested','declined',
  'prefetches','workerPasses','reoccupied','promptPublications',
];
const spans = ['quoteNs','publicationCpuNs','allocationNs','prefetchNs','workerCpuNs',
  'workerSpanNs','hintCpuNs','allocationCpuNs','probeCpuNs','wallNs','promptNs'];
const volume = ['encodedBytes','quoteBytes','borrowedSourceBytes'];
const gauges = ['grantBytes','peakPayloadBytes','liveBytes'];
const counters = [...counts,...spans,...volume];
const keys = [...counters,...gauges];

export function projectionStream() {
  let previous = {};
  return sample => {
    if (Object.keys(sample).length !== keys.length ||
        !keys.every(k => Object.hasOwn(sample,k) && Number.isSafeInteger(sample[k]) && sample[k]>=0))
      throw Error('Invalid projection measurements');
    const d = Object.fromEntries(counters.map(k=>[k,sample[k]-(previous[k]??0)]));
    if (counters.some(k=>d[k]<0) ||
        d.plans+d.plansReused!==d.projections || d.promptProjections>d.projections ||
        d.workerPasses>d.projections || d.references!==d.prefetches+d.hits ||
        d.references!==d.direct+d.indexed+d.prepared+d.hits ||
        d.promptPublications>d.prepared || d.reoccupied>d.retired ||
        sample.retired>sample.prepared || sample.liveBytes>sample.peakPayloadBytes ||
        sample.peakPayloadBytes>sample.grantBytes)
      throw Error('Inconsistent projection lifetime');
    previous = {...sample};
    const pick = (from,list) => Object.fromEntries(list.map(k=>[k,from[k]]));
    return {counts:pick(d,counts), spans:pick(d,spans), volume:pick(d,volume), memory:pick(sample,gauges)};
  };
}
