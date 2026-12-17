import {parts} from './dimensions.js'
import {routes} from './routing.js'
import {lock,lockSide} from './lock.js'

// First-angle projection. All three views and both outlines use the same
// model-to-SVG scale. The scale bar stays valid as the browser resizes.
const X=270,Y=197,L=620,P=442,K=5
const fmt=x=>String(+x.toFixed(2))
const line=(d,cls='')=>`<path class="${cls}" d="${d}"/>`
const group=(x,y,body,attr='')=>`<g transform="translate(${x} ${y})" ${attr}>${body}</g>`
const text=(x,y,t,cls='')=>`<text class="${cls}" x="${x}" y="${y}">${t}</text>`
const rect=(w,h,r=0)=>`<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="${r}"/>`
const circle=(cx,cy,r,cls='')=>`<circle class="${cls}" cx="${cx}" cy="${cy}" r="${r}"/>`
const cross=(x,y,r)=>line(`M${x-r} ${y}h${2*r}M${x} ${y-r}v${2*r}`,'axis')

// Outside dimensions. The extension line continues past the arrow tip.
// For narrow sections, reverse both arrows and place the number outside.
function dim(axis,x,y,length,offset,n,vertical=false,tangent=0){
  const len=length/2,out=length<Math.max(40,String(n).length*10+20)
  const arrow=(x,sign)=>line(`M${x} 0l${sign*9} -2.4v4.8Z`,'tip')
  const extra=out?18:0
  return `<g class="measure" data-axis="${axis}" transform="translate(${x} ${y}) rotate(${vertical?-90:0})">
    ${line(`M${-len} ${(tangent[0]??tangent)-2}V${-offset-5}M${len} ${(tangent[1]??tangent)-2}V${-offset-5}`)}
    ${group(0,-offset,line(`M${-len-extra} 0H${len+extra+(out?32:0)}`)+
      arrow(-len,out?-1:1)+arrow(len,out?1:-1)+text(out?len+31:0,-6,n))}</g>`
}
function lead(x,y,dx,dy,t){
  const side=Math.sign(dx),a=Math.atan2(dy,dx)*180/Math.PI
  const width=t.length*10+9
  return group(x,y,line(`M0 0L${dx} ${dy}h${width*side}`)+
    `<path class="tip" transform="rotate(${a})" d="M0 0L9 -2.4V2.4Z"/>`+
    text(dx+side*width/2,dy-6,t),'class="measure"')
}

// Only depict the nominal solid used for the dimension, not its fittings.
function outline(id,size,view,ref){
  const [w,h,d]=size
  const a=view==='left'?d:w,b=view==='top'?d:h
  const cover=id==='front'||id==='back'
  const radius={front:5,back:5,board:6,insulator:3,pack:1.15,frame:4}[id]||0
  let shape=rect(a,b,view==='front'?radius:0)
  if(id==='sensor'&&view==='front'){
    shape=line('M-12.5 17.5H12.5V10H-5C-7.4 10 -7.4 6.4 -5 6.4H12.5V-17.5H-12.5V-10H5C7.4 -10 7.4 -6.4 5 -6.4H-12.5Z')
  }
  if(!ref){
    if(cover&&view==='front'){
      for(const x of [-32,32])for(const y of [-21,21])shape+=circle(x,y,1.2)+cross(x,y,2.5)
    }else if(cover){
      for(const s of [-1,1])for(const edge of [-1.2,1.2]){
        shape+=line(view==='top'?`M${s*32+edge} -1v2`:`M-1 ${s*21+edge}h2`,'hiddenEdge')
      }
    }
    if(id==='sensor'&&view==='left'){
      shape+=line('M-6 -10H6M-6 -6.4H6')
      shape+=line('M-6 10H6M-6 6.4H6','hiddenEdge')
    }
    if(id==='frame'){
      // The axial hole remains at world Z=0 in both shell thicknesses.
      if(view==='top')shape+=circle(0,(34-d)/2,9)+cross(0,(34-d)/2,11)
      if(view==='left')shape+=line(`M${d/2} -6.5h-6.5v13h6.5`)
      if(view==='front')shape+=rect(72,48,3)
    }
  }
  const [x,y]=view==='front'?[X,Y]:view==='left'?[L,Y]:[X,P]
  return group(x,y,`<g transform="scale(${K})">${shape}</g>`,
    `data-projection="${view}" class="${ref?'reference':'profile'}"`)
}

function projections(id,size,ref,other){
  const [w,h,d]=size.map(n=>n*K)
  const [mw,mh,md]=size.map((n,i)=>K*Math.max(n,other?.[i]||0))
  let drawing=''
  for(const view of ['front','left','top']){
    drawing+=outline(id,size,view,false)
    if(other)drawing+=outline(ref,other,view,true)
  }
  const tangent=K*({front:5,back:5,board:6,insulator:3,pack:1.15,frame:4}[id]||0)
  drawing+=dim('X',X,Y-h/2,w,30+(mh-h)/2,size[0],false,tangent)
  drawing+=dim('Y',X-w/2,Y,h,30+(mw-w)/2,size[1],true,tangent)
  drawing+=dim('Z',L,Y-h/2,d,30+(mh-h)/2,size[2])
  if(['front','back'].includes(id))drawing+=lead(X+32*K+5,Y-21*K+3,30,20,'4×Ø2.4')
  if(id==='frame')drawing+=lead(X+45,P+(34-size[2])/2*K,66,-25,'Ø18')
  if(id==='board'||id==='insulator'){
    const r=id==='board'?6:3
    drawing+=lead(X+w/2-r*K*.293,Y-h/2+r*K*.293,29,-21,'R'+r)
  }
  return drawing+text(X,Y+mh/2+21,'主视图','viewName')+
    text(L,Y+mh/2+21,'左视图','viewName')+text(X,P+md/2+21,'俯视图','viewName')
}

// Secondary parts are annotated only at the features represented in the model.
function feature(id,config){
  const route=routes(config.shift,config.depth)
  const xy=path=>path.map(([x,,z],i)=>(i?'L':'M')+x+' '+z).join('')
  let shape='',notes='',scale=10,title=''
  if(id==='connector'){
    scale=19;title='金属接头主体'
    shape=rect(13,8.4)+line('M-7.5 0H7.5','axis')
    notes=dim('X',0,-4.2*scale,13*scale,30,13)+dim('D',-6.5*scale,0,8.4*scale,30,'Ø8.4',true)
  }else if(id==='nuts'){
    scale=16;title='螺母 · 外接圆'
    shape=line('M0 -7.5L6.495 -3.75V3.75L0 7.5L-6.495 3.75V-3.75Z')+circle(0,0,7.5,'axis')+cross(0,0,8.4)
    notes=lead(96,-72,45,-40,'Ø15')
  }else if(id==='eyes'){
    scale=10;title='吊环 · 环体'
    shape=circle(0,0,14)+circle(0,0,7)+cross(0,0,15)
    notes=lead(112,-84,30,-22.5,'Ø28')+lead(56,42,108,81,'Ø14')
  }else if(id==='retainer'){
    scale=36;title='单侧定位垫'
    shape=rect(3,6)
    notes=dim('X',0,-108,108,32,3)+dim('Y',-54,0,216,32,6,true)+lead(54,28,35,30,'厚 6')
  }else if(id==='links'){
    scale=4.12;title='主锁 · 参考外形'
    shape=`<g transform="translate(7 49) scale(1 -1)">${lockSide(true)}</g>`
    notes=dim('Y',-29*scale,0,lock.length*scale,36,lock.length,true,[36*scale,39*scale])+
      dim('Z',0,-29*scale,lock.width*scale,104,lock.width,false,[6*scale,0])
  }else if(id==='wires'){
    scale=20;title='传感器护套 · 回弯平面'
    shape='<path class="tube" stroke-width="3" d="M-3.25 -6.5A6.5 6.5 0 0 1 -3.25 6.5H-6.75"/>'+
      line('M-3.25 -6.5A6.5 6.5 0 0 1 -3.25 6.5H-6.75','axis')+cross(-3.25,0,.6)
    notes=lead(65,0,68,0,'R6.5')+line('M-65 0H65','measure')+lead(-94,160,-38,28,'Ø3')
  }else{
    title='单根电池线 · 合壳俯视'
    const path=xy(route.leads[0].path)
    shape=group(-24,0,`<path class="tube" stroke-width="1.1" d="${path}"/>`+line(path,'axis'))
    notes=lead((route.lane-24)*scale,0,44,-32,'L ≈'+route.length.toFixed(1))+
      lead((route.lane-3-24)*scale,-130,-31,-33,'R3')
  }
  return {scale,svg:group(300,255,`<g class="profile" transform="scale(${scale})">${shape}</g>`+notes)+text(300,496,title,'viewName')}
}

export function sheet(id,specs,ref,config){
  const size=specs[id].size,other=specs[ref]?.size
  const {svg,scale}=size?{svg:projections(id,size,ref,other),scale:K}:feature(id,config)
  const units=scale>12?5:10
  const bar=group(size?14:34,535,line(`M0 -7V0H${scale*units}v-7`,'bar')+text(scale*units/2,-13,units+' mm','barText'))
  return svg+bar
}
export function comparison(id,specs,ref){
  const row=(label,nums,cls='')=>`<tr class="${cls}"><th>${label}</th>${nums.map(n=>'<td>'+n+'</td>').join('')}</tr>`
  const size=specs[id].size,other=specs[ref]?.size
  if(!size)return ''
  let result=row('单位 mm',['宽 X','高 Y','厚 Z'])+row(parts[id],size,'primary')
  if(other)result+=row(parts[ref],other,'compared')+row('当前 − 对照',size.map((n,i)=>(n>other[i]?'+':'')+fmt(n-other[i])),'delta')
  return result
}
