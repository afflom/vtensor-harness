import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {bindGrid,location} from '../src/prism/grid-layout.mjs';
import model from '../prism/harness-model.json' with {type:'json'};

function exact(n){
  if(!Number.isSafeInteger(n)||n<=0)throw Error('Unrepresentable grid stripe');
  return n;
}
export function gridPlan(){
  return bindGrid(readFileSync('prism/products/grid.bin'),model.facets.desiredState.execution.rowProgram.grid);
}

// Project the logical coordinates onto group records and register views.
// Prove the load geometry for every coordinate before emitting any code.
function geometry(plan){
  const {domain:{lanes,group,vector,signs,multiplier},fields}=plan;
  const codes=exact(group/vector),groups=exact(lanes/group),masks=exact(group/signs);
  const columns=exact(signs/vector);
  const [lo,hi]=fields.magnitude,[factor]=fields.factor,[orientation]=fields.orientation;
  const byte=term=>exact(location(term,0)/8);
  const prefix=byte(lo),lowBytes=exact(lanes*lo.bits/vector/8);
  const aux=prefix+lowBytes;
  const upperBytes=hi?exact(byte(orientation)-byte(hi)):0;
  const signBytes=hi?exact(byte(factor)-byte(orientation)):0;
  const perByte=exact(8/factor.bits);
  const word=orientation.stride;
  for(let p=0;p<lanes;p++){
    const g=Math.floor(p/group),within=p%group;
    const v=Math.floor(within/vector),mask=Math.floor(within/signs);
    const match=(term,bit)=>{if(location(term,p)!==bit)throw Error('Incompatible grid address');};
    match(lo,(prefix+g*codes+v)*8);
    if(hi){
      match(hi,(aux+g)*8+v);
      match(orientation,(aux+upperBytes+g*masks+mask)*8);
      match(factor,(aux+upperBytes+signBytes)*8+g*factor.bits);
    }else{
      match(orientation,aux*8+g*word+mask*orientation.bits);
      match(factor,aux*8+g*word+factor.bit);
    }
  }
  return {prefix,lowBytes,upperBytes,signBytes,codes,groups,masks,columns,vector,perByte,
    shift:factor.bits,factorBit:factor.bit,selector:orientation.bits,
    highUnit:2**lo.bits,mask:2**factor.bits-1,word,multiplier};
}

export function deriveGrid(oriented){
  const {programs:{Explicit,Indexed},binding}=gridPlan();
  const a=geometry(Explicit),b=geometry(Indexed);
  const {prefix,lowBytes,codes,groups,columns,vector,perByte,selector,shift,mask,highUnit}=a;
  if(b.prefix!==prefix||b.lowBytes!==lowBytes||b.codes!==codes||b.groups!==groups||
    b.vector!==vector||b.columns!==columns||b.highUnit!==highUnit||
    b.factorBit+b.shift!==b.word||selector!==8||b.word!==32)
    throw Error('Incompatible grid programs');
  const logical='[[i8; GRID]; HALF_GROUP / GRID]';
  const orientation=oriented?'signs.as_chunks::<GROUP_MASKS>().0[g].map(|i| EXPLICIT_MASK[i as usize])':
    'signs.as_chunks::<GROUP_MASKS>().0[g]';
  const lookup=oriented?'INDEXED_MASK[':'TABLES[SIGNS + ';
  const index='((word as usize >> (i * '+b.selector+')) & '+(2**b.selector-1)+')';
  const coordinate='let i = j * (HALF_GROUP / GRID) + k;\n'+
    '                let code = usize::from(coords[g * '+codes+' + i])\n'+
    '                    + '+highUnit+' * usize::from((upper >> i) & 1);';
  const {offset,step}=a.multiplier;
  const factor=offset+' + '+step+' * i16::from(factor)';
  const stripe=oriented?`let words = core::array::from_fn(|k| {
                ${coordinate}
                MAGNITUDES[base + code]
            });
            let signed = orient(words, masks.as_chunks::<MASKS>().0[j]);`:`let signed = |k: usize| {
                ${coordinate}
                let sign = masks[i / ${columns}] >> ((i % ${columns}) * ${vector});
                SIGNED[base + code][usize::from(sign) & ${2**vector-1}]
            };`;
  return `// ${binding}
const _: () = {
    assert!(Grid::Explicit.bytes() == ${Explicit.bytes} && Grid::Indexed.bytes() == ${Indexed.bytes});
    assert!(GROUP_MASKS == ${a.masks} && GRID == ${vector} && GROUP_CODES == ${codes});
    assert!(SUMS == ${groups} && HALF == ${prefix} && CODES == ${lowBytes});
};
#[inline(always)]
fn walk_grid<const EXPLICIT: bool>(
    w: &[u8],
    mut visit: impl FnMut(usize, ${logical}, i16),
) {
    let (coords, aux) = w[${prefix}..].split_at(${lowBytes});
    for g in 0..${groups} {
        let (base, upper, masks, factor)${oriented?': (_, _, [Mask; GROUP_MASKS], _)':''} = if EXPLICIT {
            let (high, tail) = aux.split_at(${a.upperBytes});
            let (signs, factors) = tail.split_at(${a.signBytes});
            let f = factors[g / ${perByte}] >> ((g % ${perByte}) * ${shift}) & ${mask};
            ${oriented?'let mask = '+orientation+';':''}
            (${Explicit.base}, high[g], ${oriented?'mask':orientation}, f)
        } else {
            let word = u32::from_le_bytes(aux.as_chunks::<${b.word/8}>().0[g]);
            let signs = core::array::from_fn(|i| ${lookup}${index}]);
            (${Indexed.base}, 0, signs, (word >> ${b.factorBit}) as u8)
        };
        for j in 0..GROUP / HALF_GROUP {
            ${stripe}
            visit(g * (GROUP / HALF_GROUP) + j, ${oriented?'signed':'core::array::from_fn(signed)'}, ${factor});
        }
    }
}
`;
}

export function prepare(directory,oriented){
  const path=join(directory,'direct.rs');
  const insert=(file,key,value)=>{
    const src=readFileSync(file,'utf8');
    if(src.split(key).length!==2)throw Error('Missing or repeated grid adapter');
    writeFileSync(file,src.replace(key,value.trimEnd()));
  };
  const marker='// @prism-grid';
  insert(path,marker,oriented?'include!("orientation.rs");':deriveGrid(false));
  if(oriented)insert(join(directory,'orientation.rs'),marker,deriveGrid(true));
}
if(import.meta.main)prepare(process.argv[2],process.argv[3]==='oriented');
