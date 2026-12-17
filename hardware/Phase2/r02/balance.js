// Millimetres, grams. +Y follows the threaded holes, +Z faces the PCB.
// User-supplied bare core mass. Its dimensions still need verification.
export const defaults={core:300,lead:6,board:10,cell:24,plate:3,shell:40,shift:-2,depth:38}
export const names={core:'测力芯本体',lead:'侧接头与线束',board:'载板和两模块',cell:'电池组',plate:'绝缘隔板',shell:'R02 壳体与紧固件'}
export const ranges={core:[45,400],lead:[3,9],board:[6,16],cell:[18,32],plate:[2,4],shell:[30,55],shift:[-7,2]}
export function points(config,variant='split'){
  const {core,lead,board,cell,plate,shell,shift}=config
  // R01 origin moved to the sensor center. Old Y = new Z + 10.5.
  if(variant==='old')return [
    [core,0,0],[lead,25,0],[board,60,3.5],[cell,60,-4.95],[plate,60,-.1],[34,38.5,0]]
  // A deliberately simple alternative: move the whole electronics stack to +Z.
  if(variant==='front')return [
    [core,0,0],[lead,24,3],[board,-8,19],[cell,shift,10.65],[plate,-2,15.4],[shell,0,7]]
  const dz=config.depth-38
  return [[core,0,0],[lead,24,3],[board,-8,12.5+dz],[cell,shift,-13],[plate,-2,-8.4],[shell,0,dz/2]]
}
export function center(rows){
  let mass=0,mx=0,mz=0
  for(const [m,x,z] of rows){mass+=m;mx+=m*x;mz+=m*z}
  const x=mx/mass,z=mz/mass
  return {mass,x,z,r:Math.hypot(x,z),mx,mz}
}
export function compare(c){
  const [old,front,split]=['old','front','split'].map(v=>center(points(c,v)))
  const ideal=c.shift-split.mx/c.cell
  const shift=Math.max(ranges.shift[0],Math.min(ranges.shift[1],ideal))
  return {old,front,split,ideal,shift}
}
export function sweep(shift,depth=38,core=defaults.core){
  const keys=Object.keys(names).filter(k=>k!=='core')
  let worst=0,smallestGain=1
  for(let mask=0;mask<2**keys.length;mask++){
    const c={shift,depth,core}
    keys.forEach((k,i)=>c[k]=ranges[k][(mask>>i)&1])
    const {split,old}=compare(c)
    worst=Math.max(worst,split.r)
    smallestGain=Math.min(smallestGain,1-split.r/old.r)
  }
  return {worst,smallestGain}
}
