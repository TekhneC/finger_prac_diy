// All coordinates in mm. E and A are design nets, not a vendor colour code.
export const signals=[
  {net:'E+',y:3.81,color:0xe49225},
  {net:'E−',y:1.27,color:0x8c50ac},
  {net:'A+',y:-1.27,color:0x0d98be},
  {net:'A−',y:-3.81,color:0x13905d}
]
export const power=[
  {net:'BAT+',y:-10,color:0xe13a2a},
  {net:'BAT−',y:-12.54,color:0x1d2834}
]
// Two quarter circles with a straight tangent between them.
// Slopes out of the pack and into the terminal are along X.
function loop(x0,xEnd,y,z0,zEnd,lane,r){
  const path=[[x0,y,z0]]
  for(let i=0;i<=24;i++){
    const a=i*Math.PI/24
    const z=a<=Math.PI/2?z0+r*(1-Math.cos(a)):zEnd-r*(1+Math.cos(a))
    const p=[lane-r+r*Math.sin(a),y,z]
    if(i!==0||x0<lane-r-1e-6)path.push(p)
    if(i===12&&zEnd-z0>2*r+1e-6)path.push([lane,y,zEnd-r])
  }
  path.push([xEnd,y,zEnd])
  return path
}
export function routes(shift,depth,frontSpread=0,rearSpread=0){
  const dz=depth-38+frontSpread
  // Tilt the U-turn into the vacant +Y side instead of tightening it.
  // Rotate about X. Exploded views use a longer tangent with a shallower tilt.
  const radius=6.5,span=2*radius,run=13+depth-38
  const rise=Math.sqrt(span*span-run*run)
  const distance=frontSpread?Math.hypot(run+frontSpread,rise):span
  const jacket=loop(27.5,24,0,0,distance,27.5+radius,radius)
    .map(([x,,z])=>[x,z*rise/distance,z*(run+frontSpread)/distance])
  const cores=signals.map(({y,color})=>({color,path:[
    [24,rise,13+dz],[23,rise+.14*(y-rise),13+dz],[20,y+.18*(rise-y),12.65+dz],[18,y,11.72+dz]
  ]}))
  const start=26.25+shift,lane=Math.max(27.5,start+3)
  const leads=power.map(({y,color})=>{
    const path=loop(start,20,y,-13+rearSpread,12.45+dz,lane,3)
    path.push([18,y,11.72+dz])
    return {color,path}
  })
  // Only valid for the seated layers, from the cable exit to the pad centre.
  const length=(lane-start)+(lane-20)+25.45+depth-38-(4-Math.PI)*3+Math.hypot(2,.73)
  return {jacket,cores,leads,radius,rise,length,lane}
}
