// Map imported storage groups to the formal slots of a single expression.
// Axis order is fastest first. A packed group concatenates equal panels.
export function bindPhysical(family,projection,shape,format,address){
  const {ports,axis,index}=projection;
  if(!ports)return family.bind(projection.logical??index,shape,format);
  if(!Array.isArray(ports)||ports.length<2||new Set(ports).size!==ports.length||
    !Number.isSafeInteger(axis)||axis<0||axis>=shape.length||shape[axis]%ports.length)
    throw Error('Invalid packed projection');
  const logical=shape.slice();
  logical[axis]/=ports.length;
  for(const [panel,port] of ports.entries()){
    const offset=shape.map(()=>0);
    offset[axis]=panel*logical[axis];
    family.bind(port,logical,format,{address,offset,extents:shape});
  }
}

export function projectionGroups(entries,roles,layouts){
  const occupied=new Set();
  for(const entry of entries){
    const {port}=entry;
    const packed=Object.hasOwn(layouts,port)?layouts[port]:undefined;
    const ports=(packed?packed.roles:[port]).map(role=>roles.indexOf(role));
    for(const i of ports){
      if(i<0||occupied.has(i))throw Error('Conflicting projection coverage');
      occupied.add(i);
    }
    entry.ports=ports;
    if(packed)entry.axis=packed.axis;
  }
  if(occupied.size!==roles.length)throw Error('Incomplete projection coverage');
  entries.sort((a,b)=>a.ports[0]-b.ports[0]);
  return entries.map(({name,ports,axis},index)=>({name,index,consumers:entries.length,
    ...(ports.length>1?{ports,axis}:index!==ports[0]?{logical:ports[0]}:{})}));
}
