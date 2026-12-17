import {compare} from './balance.js'

// Transverse envelope drawing through the device center. The visual order is
// +Z up, +X right. Coordinates in each SVG group are millimetres from its axis.
export function section(config){
  const {old,front,split}=compare(config)
  function block(x,z,w,d,c,r=.45){
    return `<rect x="${x-w/2}" y="${-z-d/2}" width="${w}" height="${d}" rx="${r}" fill="${c}"/>`
  }
  function housing(x,z,w,d){
    return block(x,z,w,d,'#40525a',1.5)+block(x,z,w-4,d-4,'#fcfcfa',.5)
  }
  function battery(x,z,s=1){
    return block(x,z,52.5,6.3,'#a6bbc2',.8)+block(x+s*24,z,4.5,6.3,'#edb253')+
      `<text x="${x}" y="${-z+1.13}" font-size="3.1" text-anchor="middle" fill="#233844">603450</text>`
  }
  function pcb(x,z,s=1){
    return block(x,z,55,1,'#124c41',.08)+block(x-17.5*s,z+2.8,21,4.6,'#168475')+block(x+9.5*s,z+2.5,24,4,'#136092')
  }
  const cell=block(0,0,25,12,'#72838a')+block(19,0,13,8.4,'#879ba3')+block(26.5,0,2,5.2,'#303f44')
  function draw(dx,dy,ink,center,label,title,sub){
    const x=center.x,z=-center.z
    return `<g transform="translate(176 ${dy})">
      <text fill="#c14b22" font-family="Consolas,monospace" font-size="13" font-weight="bold">${label}</text>
      <text y="26" fill="#18383b" font-size="19" font-weight="bold">${title}</text>
      <text y="50" fill="#516561" font-size="14">${sub}</text></g>
      <g transform="translate(${dx} ${dy+18}) scale(4.35)">
      ${ink}${cell}
      <path d="${label==='R01'?'M0 -14V14':label==='TEST'?'M0 -27V14':'M0 -21V21'}" stroke="#00776e" stroke-dasharray="1.1 1" stroke-width=".36"/>
      <path d="M0 0L${x} ${z}" stroke="#ee561a" stroke-width=".7"/>
      <circle r="1.48" fill="none" stroke="white" stroke-width=".9"/>
      <circle r="1.45" fill="none" stroke="#00776e" stroke-width=".55"/>
      <circle cx="${x}" cy="${z}" r=".91" fill="#ec5219" stroke="white" stroke-width=".32"/>
      </g>
      <g transform="translate(841 ${dy+18})" text-anchor="end">
      <text fill="#15383a" font-family="Consolas,monospace" font-size="25" font-weight="bold">${center.r.toFixed(2)}</text>
      <text y="21" font-size="13" fill="#546964">mm</text></g>`
  }
  const oldLayout=housing(38.5,0,106,21)+battery(60,-4.95,-1)+block(60,-.1,56,.8,'#e29e32',.1)+pcb(60,2,-1)
  const mono=housing(0,7,76,38)+battery(config.shift,10.65)+block(-2,15.4,56,.8,'#e29e32',.1)+pcb(-6.5,17.5)
  const dz=config.depth-38
  const dual=housing(0,dz/2,76,config.depth)+battery(config.shift,-13)+block(-2,-8.4,56,.8,'#e29e32',.1)+pcb(-6.5,11+dz)
  return `<g transform="translate(-141,0)">
    <g font-size="13" fill="#455e5c">
    <text x="176" y="24">前 +Z ↑　右 +X →</text>
    <circle cx="397" cy="19" r="6" stroke-width="2" stroke="#00776e" fill="none"/><text x="412" y="24">受力轴</text>
    <circle cx="505" cy="19" r="4" fill="#ec5219"/><text x="518" y="24">重心投影</text>
    <path d="M710 13v8h87v-8" stroke="#4e6662" fill="none"/><text x="804" y="24">20 mm</text></g>
    <path stroke="#ced8d5" d="M176 164h665 M176 379h665"/>
    ${draw(354,79,oldLayout,old,'R01','左右并排','106 × 21 mm')}
    ${draw(535,267,mono,front,'TEST','单面叠放','76 × 38 mm')}
    ${draw(535,469,dual,split,'R02','前后分仓','76 × '+config.depth+' mm')}
    </g>`
}
