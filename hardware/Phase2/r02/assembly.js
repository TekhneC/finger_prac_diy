import {lock,fullLength,lockSide,lockEdge} from './lock.js'
import {routes} from './routing.js'
import {compare} from './balance.js'

// A2 landscape. The three principal views use two drawing units per mm.
// First angle: +Y up, +Z towards the front, +X to the right.
// All dimensions refer to the seated assembly, independent of the WebGL view.
const K=2,F=208,L=478,Y=345,P=726
const signs=[-1,1]
const both=f=>signs.map(f).join('')
const at=(x,y,k,body)=>`<g transform="translate(${x} ${y}) scale(${k})">${body}</g>`
const txt=(x,y,t,cls='',align='start')=>`<text x="${x}" y="${y}" class="${cls}" text-anchor="${align}">${t}</text>`
const path=(d,c='')=>`<path d="${d}" class="${c}" fill="none"/>`
const box=(x,y,w,h,r=0,fill='white')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
const circle=(x,y,r,fill='white')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
const hex=(x,y,r)=>`<polygon points="${Array.from({length:6},(_,i)=>{
  const a=i*Math.PI/3
  return [x+r*Math.sin(a),y+r*Math.cos(a)].join(',')
}).join(' ')}"/>`
const tone='#e8f1ef'

// The two extension lines start at the corresponding tangent or feature,
// and end slightly beyond the dimension line. Text reads from below/right.
function dim(v,a,b,fromA,fromB,to,value){
  const gap=x=>Math.sign(to-x)*3
  const ext=(x,y)=>`M${x} ${y+gap(y)}V${to+gap(y)*1.5}`
  const attr=v?'matrix(0 1 1 0 0 0)':''
  const label=v?txt(-.5*(a+b),to-6,value,'num','middle'):txt(.5*(a+b),to-6,value,'num','middle')
  return `<g class="dimension" transform="${attr}">
    ${path(ext(a,fromA)+ext(b,fromB)+`M${a} ${to}H${b}`)}
    <path d="M${a} ${to}l9 -2.5v5Z M${b} ${to}l-9 -2.5v5Z" fill="#006b61" stroke="none"/>
    ${v?`<g transform="scale(-1 1)">${label}</g>`:label}</g>`
}
function callout(x,y,elbow,line,label,align='start'){
  return `<g class="callout">${path(`M${x} ${y}L${elbow} ${line}h${align==='start'?12:-12}`)}
    ${circle(x,y,1.9,'#284c50')}${txt(elbow+(align==='start'?17:-17),line+5,label,'note',align)}</g>`
}
function shell(depth,top){
  const z=depth-19
  const span=top?38:26,head=top?32:21
  // Side and plan use the same screws and cover faces. The plan is transposed.
  const outline=box(-19,-span,depth,span*2)+path(`M-17 ${ -span }V${span}M${z-2} ${ -span }V${span}`)+
    both(s=>box(-20.4,s*head-2,1.4,4)+box(z,s*head-2,1.4,4))
  if(top)return `<g transform="matrix(0 1 1 0 0 0)">${outline}</g>`
  return outline+box(z-8.5,-6.5,6.5,13)+box(z-6.3,-4.6,3.3,9.2,1.4,tone)+
    path(`M${z-4.65} -3.2v6.4`,'fine')+path('M-9 -26v2h18v-2M-9 26v-2h18v2','hidden')
}
function face(){
  const heads=both(s=>both(t=>circle(s*32,t*21,2)+hex(s*32,t*21,.95)))
  return box(-38,-26,76,52,5)+heads+
    path('M-12.5 -17.5H12.5V17.5H-12.5ZM12.5 -4.2h13v8.4h-13','hidden')+
    both(s=>`<g transform="scale(1 ${s})">${path('M-7.5 17.75h15v6.5h-15ZM-4 24.25V26M4 24.25V26','hidden')}</g>`)+
    path('M-15 -22h5.25v-2H-15ZM15 -22H9.75v-2H15ZM-9.75 -18h3v-6h-3ZM9.75 -18h-3v-6h3Z','hidden')
}
function elevation(side,depth){
  const hook=side?lockSide():lockEdge()
  const eye=side?box(-3.5,29,7,28,3.5):
    '<path fill-rule="evenodd" d="M-14 43a14 14 0 1 0 28 0a14 14 0 1 0 -28 0M-7 43a7 7 0 1 0 14 0a7 7 0 1 0 -14 0"/>'
  const ends=both(s=>`<g transform="scale(1 ${s})">
    ${box(-4,24,8,9)}${side?'':eye}${at(0,lock.seat,1,hook)}${side?eye:''}${box(-6,29,12,4)}
    ${path('M-17 43H17','axis')}</g>`)
  return ends+(side?shell(depth,false):face())+path('M0 -145V145M-20 0H20','axis')
}
function plan(depth){
  return shell(depth,true)+circle(0,0,9)+hex(0,0,7.5)+circle(0,0,6)+
    box(-14,-3.5,28,7,3.5)+lockEdge(true)+path('M0 -40V26M-18 0H18','axis')
}
function projections(depth){
  const z=depth-19,half=K*fullLength/2,upper=Y-K*lock.seat
  return `<g class="outlines">
    <g data-assembly="front">${at(F,Y,K,elevation(false,depth))}</g>
    <g data-assembly="left">${at(L,Y,K,elevation(true,depth))}</g>
    <g data-assembly="top">${at(F,P,K,plan(depth))}</g></g>
    ${txt(39,51,'主视图','title')}${txt(327,51,'左视图','title')}${txt(39,650,'俯视图','title')}
    ${dim(true,Y-half,Y+half,F,F,60,fullLength)}
    ${dim(true,Y-26*K,Y+26*K,F-33*K,F-33*K,103,52)}
    ${dim(true,Y-43*K,Y+43*K,F+17*K,F+17*K,323,86)}
    ${dim(true,Y-half,upper,L+3*K,L,601,lock.length)}
    ${dim(false,L+K*lock.minZ,L+K*lock.maxZ,upper-72*K,upper-78*K,43,lock.width)}
    ${dim(false,F-38*K,F+38*K,P+K*z,P+K*z,802,76)}
    ${dim(true,P-19*K,P+z*K,F+38*K,F+38*K,321,depth)}
    ${dim(true,P-20.4*K,P+(z+1.4)*K,F+34*K,F+34*K,364,(depth+2.8).toFixed(1))}
    ${callout(L-47,164,379,137,'锁套','end')}
    ${callout(L-3,253,391,227,'吊环','end')}
    ${callout(L+K*(z-4.65),345,557,319,'USB-C')}
    ${callout(F-24,299,150,224,'定位预留','end')}
    ${callout(F-20,345,147,447,'测力芯','end')}
    ${callout(F+11,387,263,417,'螺母')}
    ${callout(L+34,561,551,589,'主锁')}
    ${path('M408 670H622','rule')}
    ${txt(408,699,'线型说明','title')}
    ${path('M410 725H476','outlines')+txt(492,730,'可见轮廓','note')}
    ${path('M410 756H476','hidden')+txt(492,761,'被遮挡的结构','note')}
    ${path('M410 787H476','axis')+txt(492,792,'中心线','note')}`
}

// Internal X/Z layout. Project the actual seated wires, with each bundle
// represented by one route because its conductors overlap in this view.
function interior({depth,shift}){
  const dz=depth-38,z=depth-19,ox=911,oy=205,k=4
  const {jacket,cores,leads,lane}=routes(shift,depth)
  const route=(p,w,col)=>`<polyline points="${p.map(([x,,z])=>[+x.toFixed(3),+z.toFixed(3)]).join(' ')}"
    stroke="${col}" stroke-width="${w}" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`
  const parts=box(-38,-19,76,depth)+box(-38,-17,76,depth-4,0,'#f0f4f4')+
    box(-36,-17,72,depth-4)+box(-38,10.5+dz,2,6.5)+
    box(shift-26.25,-16.15,52.5,6.3,1,'#e7edf1')+box(shift+21.8,-16.15,4.4,6.3,.35,'#fce9ce')+
    box(-30,-8.8,56,.8,0,'#f3ba73')+
    box(-12.5,-6,25,12,.2,'#dce6e9')+box(12.5,-4.2,13,8.4)+
    box(19.5,-4.6,3,9.2,0,'#e7edf1')+box(25.5,-2.6,2,5.2)+
    box(-34,10.5+dz,55,1,0,'#65a59a')+
    box(-34.5,11.5+dz,21,1.2,0,tone)+box(-9,11.5+dz,24,1.2,0,tone)+
    box(-27.5,12.7+dz,11,2,.3)+box(.5,12.7+dz,5,2)+box(-38,12.7+dz,7.6,3.3,.65,tone)+
    route(leads[0].path,1.1,'#b75e25')+route(jacket,3,'#506472')+route(cores[0].path,1.3,'#506472')
  const leader=(x,z,...args)=>callout(ox+k*x,oy+k*z,...args)
  return `${txt(675,50,'机身内部布置','title')}${txt(1146,50,'俯视放大  2∶1  ·  省略端面和外接件','sub','end')}
    ${at(ox,oy,k,`<g class="inside">${parts}</g>`)}
    ${txt(ox,211,'测力芯','label','middle')}
    ${leader(-31,-18,755,96,'后盖','end')}
    ${leader(shift,-13,877,96,'电池')}
    ${leader(16,-8.4,1017,96,'绝缘隔板')}
    ${leader(-37,0,745,205,'中框','end')}
    ${leader(-12,11+dz,741,255,'载板','end')}
    ${leader(-30,z-1,750,320,'前盖','end')}
    ${leader(-22,13.7+dz,812,320,'XIAO')}
    ${leader(3,13.7+dz,920,320,'CS1237')}
    ${leader(lane,-7,1076,155,'电池线')}
    ${leader(18,0,1076,196,'侧接头')}
    ${leader(34,6+dz/2,1076,258,'传感器线')}
    ${txt(675,363,'电池中心 X = '+String(shift).replace('-','−')+' mm　·　线束按合壳路径投影，同束导线合并绘制。','sub')}`
}

function schedule(config){
  const {depth,core}=config
  const rows=[
    ['整机外廓',`76 × ${fullLength} × ${lock.width}`,'含上下两把主锁'],
    ['机壳',`76 × 52 × ${depth}`,`含螺钉头厚 ${(depth+2.8).toFixed(1)}`],
    ['吊环','外径 Ø28　内径 Ø14','中心距 86'],
    ['主锁',`长 ${lock.length}　宽 ${lock.width}`,'外形参考 Orbit Lock'],
    ['测力芯本体','25 × 35 × 12',`${core} g　尺寸待核`],
    ['载板','55 × 36 × 1','两块模块分置其上'],
    ['电池','52.5 × 35 × 6.3','后仓布置']
  ]
  const row=(y,values,cls)=>values.map((v,i)=>txt([675,806,982][i],y,v,cls)).join('')
  return `${box(655,384,513,36,0,'#eaf2ef')}
    ${row(408,['装配项目','宽 × 高 × 厚 / mm','说明'],'label')}
    ${rows.map((r,i)=>row(444+32*i,r,i===0?'label':'note')+path(`M675 ${454+32*i}H1148`,'rule')).join('')}
    ${txt(675,672,'主锁的锁门、锁套及接触位置为示意，整机长度随姿态变化。','sub')}
    ${txt(675,696,'上端保留定位空间。测力芯尺寸与质量需按实物复核。','sub')}
    ${txt(675,720,'仅供布局评审，不能据此加工或判断承载能力。','caution')}
    ${path('M655 739H1168M985 739V820M985 779H1168','border')}
    ${txt(675,773,'中轴测力装置 · 总装三视图','heading')}
    ${txt(675,801,`CrimpQuest   /   R02　　机身约 ${compare(config).split.mass} g，不含外接件`,'sub')}
    ${txt(1076,765,'CQ–R02–A01','label','middle')}
    ${txt(1076,805,'第一角法   1∶1   A2   mm','note','middle')}`
}

export function assembly(config){
  return `<svg xmlns="http://www.w3.org/2000/svg" id="cqAssembly" width="594mm" height="420mm" viewBox="0 0 1188 840"
    role="img" aria-labelledby="assemblyTitle">
  <title id="assemblyTitle">CrimpQuest R02 总装三视图，机壳厚 ${config.depth} mm，含两端主锁</title>
  <style>
    #cqAssembly{background:white}
    #cqAssembly text{font:15px "Segoe UI","Microsoft YaHei","Noto Sans CJK SC",sans-serif;fill:#173337;stroke:none}
    #cqAssembly .heading{font-size:22px;font-weight:700}
    #cqAssembly .title{font-size:18px;font-weight:700}
    #cqAssembly .label{font-weight:600}
    #cqAssembly .sub,#cqAssembly .caution{font-size:14px;fill:#516767}
    #cqAssembly .caution{fill:#a54415}
    #cqAssembly .outlines,#cqAssembly .inside,#cqAssembly .border{stroke:#1d353c;stroke-linejoin:round;fill:white}
    #cqAssembly .outlines{stroke-width:.81}
    #cqAssembly .inside{stroke-width:.29}
    #cqAssembly .fine{stroke-width:.42}
    #cqAssembly .hidden{stroke:#5b7076;stroke-width:.45;stroke-dasharray:2.6 1.65}
    #cqAssembly .axis{stroke:#24736d;stroke-width:.45;stroke-dasharray:7 1.8 1.2 1.8}
    #cqAssembly>.axis,#cqAssembly>.hidden{stroke-width:1}
    #cqAssembly>path.outlines{stroke-width:1.62}
    #cqAssembly .dimension{stroke:#006b61;stroke-width:.95}
    #cqAssembly .num{fill:#006b61;font:600 17px Consolas,monospace}
    #cqAssembly .callout{stroke:#486466;stroke-width:.94}
    #cqAssembly .rule{stroke:#bbcaca;stroke-width:.85}
    #cqAssembly .border{stroke-width:1.2;fill:none}
  </style>
  <rect width="1188" height="840" fill="white"/>
  ${projections(config.depth)}
  ${interior(config)}
  ${schedule(config)}
  ${path('M20 20H1168V820H20ZM655 20V820M655 384H1168','border')}
</svg>`
}
