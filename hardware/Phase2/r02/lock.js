// Concept geometry. Only the 98 × 58 envelope is from the Orbit Lock sheet.
// In the locking plane, u = Z and v points away from the instrument.
export const lock={length:98,width:58,minZ:-36,maxZ:22,seat:42,hinge:[-14,22],nose:[-27,62]}
export const fullLength=2*(lock.seat+lock.length)
export const gateLength=Math.hypot(lock.nose[0]-lock.hinge[0],lock.nose[1]-lock.hinge[1])
export const gateAngle=Math.atan2(lock.hinge[0]-lock.nose[0],lock.nose[1]-lock.hinge[1])
export const sleeve=[[16,5.2],[17,6.9],[18,7.8],[20,7.8],[20.4,7.3],[21,7.3],[21.4,7.8],
  [36,7.8],[36.4,7.3],[37,7.3],[37.4,7.8],[39,7.8],[40.5,6.7],[41,5]]

// Cubic segments, end radii and relief. Keep the round bearing surface at
// v=4 tangent to the inner side of the Ø14 eye in the displayed pose.
const segments=[
  [lock.hinge,[-14,11],[-9,4],[0,4],5,4,0,0],
  [[0,4],[8,4],[13.3,9],[14,18],4,4.7,0,.2],
  [[14,18],[15,31],[17,66],[17,78],4.7,5,.2,.3],
  [[17,78],[17,88],[11,93],[3,93],5,5,.3,0],
  [[3,93],[-4,93],[-19,86],[-25,82],5,5,0,0],
  [[-25,82],[-29.5,79],[-31,76],[-31,72],5,5,0,0],
  [[-31,72],[-31,68],[-28.3,66],lock.nose,5,4.9,0,0]
]
export const rail=[]
for(const [a,b,c,d,r0,r1,f0,f1] of segments){
  for(let i=rail.length?1:0;i<=36;i++){
    const t=i/36,s=1-t,k=t*t*(3-2*t)
    const p=j=>s*s*s*a[j]+3*s*s*t*b[j]+3*s*t*t*c[j]+t*t*t*d[j]
    const dv=j=>s*s*(b[j]-a[j])+2*s*t*(c[j]-b[j])+t*t*(d[j]-c[j])
    const len=Math.hypot(dv(0),dv(1))
    rail.push({u:p(0),v:p(1),nu:dv(1)/len,nv:-dv(0)/len,r:r0+(r1-r0)*k,relief:f0+(f1-f0)*k})
  }
}
const pair=(a,b)=>+a.toFixed(3)+','+(+b.toFixed(3))
function strip(points){
  const face=sign=>points.map(({u,v,r,nu,nv})=>pair(u+sign*r*nu,v+sign*r*nv))
  return 'M'+face(1).join('L')+'L'+face(-1).reverse().join('L')+'Z'
}
const barrel=points=>'M'+points.map(([v,r])=>pair(r,v)).join('L')+'L'+
  [...points].reverse().map(([v,r])=>pair(-r,v)).join('L')+'Z'
export function lockSide(detail=false){
  const rib=rail.filter(p=>p.relief>.1).map(p=>({...p,r:p.r*Math.min(1,(p.relief-.1)*6)*.6}))
  const grooves=Array.from({length:detail?8:4},(_,i)=>{
    const x=(i+.5)/(detail?8:4)*12-6
    return 'M'+pair(x-1,22)+'l2 13'
  }).join('')
  return `<g class="lockSide" fill="white" stroke-linejoin="round">
    <path d="${strip(rail)}"/>
    <path d="${strip(rib)}" class="fine"/>
    <g transform="translate(${lock.hinge}) rotate(${gateAngle*180/Math.PI})">
      <path d="${barrel([[0,5],[5,5],[7,4.3],[gateLength,4.3]])}"/>
      <path d="${barrel(sleeve)}" fill="#e5eeeb"/>
      <path class="fine" d="M-7.5 20.6H7.5M-7.5 36.7H7.5${grooves}"/>
      <circle r="5"/><circle r="2.3"/>${detail?'<circle r="1"/><path class="fine" d="M-4.3 12H4.3M-4.3 13.3H4.3M-4.3 14.6H4.3"/>':''}
    </g></g>`
}

// Orthogonal edge views. Flatten the same rail section and gate profiles
// onto X/Y or X/Z, retaining which side of the spine covers the gate.
function envelope(samples){
  const lo=Math.min(...samples.map(p=>p.c-p.h)),hi=Math.max(...samples.map(p=>p.c+p.h))
  const a=[],b=[]
  for(let i=0;i<=180;i++){
    const y=lo+(hi-lo)*i/180
    let x=0
    for(const {c,h,r} of samples){
      const t=Math.abs(c-y)/h
      if(t<=1)x=Math.max(x,r*Math.sqrt(1-t*t))
    }
    a.push(pair(x,y));b.push(pair(-x,y))
  }
  return 'M'+a.join('L')+'L'+b.reverse().join('L')+'Z'
}
export function lockEdge(top=false){
  const curve=rail.map(p=>({c:top?p.u:p.v,h:p.r,r:p.r}))
  const gate=[]
  const profile=[[0,5],[6,4.3],[15.9,4.3],...sleeve,[gateLength,4.3]]
  for(let i=1;i<profile.length;i++){
    const [a,ra]=profile[i-1],[b,rb]=profile[i]
    for(let j=0;j<=40;j++){
      const v=a+(b-a)*j/40,r=ra+(rb-ra)*j/40
      gate.push({c:top?lock.hinge[0]-v*Math.sin(gateAngle):lock.hinge[1]+v*Math.cos(gateAngle),
        h:r*(top?Math.cos(gateAngle):Math.sin(gateAngle)),r})
    }
  }
  return `<g fill="white"><path d="${envelope(gate)}" fill="#e5eeeb"/><path d="${envelope(curve)}"/></g>`
}
