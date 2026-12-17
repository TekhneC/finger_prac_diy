// Labels describe the nominal model in mm. Module sizes are PCB outlines.
export const parts={
  front:'前盖',board:'载板',xiao:'XIAO 底板',adc:'CS1237 底板',
  frame:'中框',sensor:'测力芯本体',connector:'侧接头',wires:'传感器线',
  insulator:'绝缘隔板',pack:'电池',limit:'电池线',back:'后盖',
  nuts:'螺母',eyes:'吊环',retainer:'定位预留',links:'主锁'
}

const labelWidth=w=>w<540?clamp(Math.floor((w-6)/4)-4,74,92):112
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const label=id=>id==='sensor'?'测力芯 · 待核':parts[id]
const value=spec=>spec.size?spec.size.join('×'):spec.text

// Put labels above and below a wide assembly when the side margins would
// take up more than half a phone screen. Keep the camera scale stable on orbit.
export function margins(w,h,hasLinks,count){
  const across=Math.floor((w-6)/(labelWidth(w)+4))
  if(w<540&&across>=2&&!hasLinks){
    const rows=Math.ceil(count/(2*across))
    if(rows<=2&&h>rows*76+105)return {x:0,y:rows*38+6}
  }
  return {x:Math.min(labelWidth(w)+16,w*.24),y:0}
}
function callouts(w,h,items,stacked){
  const width=labelWidth(w),pad=w<540?5:14
  let lines='',labels=''
  function tag({id,x,y,spec},tx,ty,sx,sy,kx,ky){
    lines+=`<path d="M${sx} ${sy}H${kx}V${ky}L${x} ${y}"/><circle cx="${x}" cy="${y}" r="3"/>`
    labels+=`<g data-label="${id}" transform="translate(${tx} ${ty})">
      <rect y="-17" width="${width}" height="34" rx="4"/>
      <text x="7" y="-3">${label(id)}</text>
      <text class="number" x="7" y="11">${value(spec)}</text></g>`
  }
  const rows=items.sort((a,b)=>stacked?a.y-b.y:a.x-b.x)
  const cut=rows.length===1&&!stacked?Number(rows[0].x<=w/2):Math.ceil(rows.length/2)
  for(const left of [true,false]){
    const side=left?rows.slice(0,cut):rows.slice(cut)
    if(!side.length)continue
    if(stacked){
      const across=Math.floor((w-6)/(width+4))
      const double=side.length>across,cols=double?Math.ceil(side.length/2):side.length
      side.sort((a,b)=>a.x-b.x).forEach((item,i)=>{
        const x=w/cols*((double?Math.floor(i/2):i)+.5)
        const outer=double&&i%2===0
        const place=d=>left?d:h-d
        const y=place(outer||!double?21:59)
        // Route the outer row through the gap between adjacent inner labels.
        const lane=outer?Math.max(2,x-w/cols/2):x
        tag(item,x-width/2,y,outer?x-width/2:x,outer?y:place(double?76:38),lane,place(double?81:43))
      })
      continue
    }
    side.sort((a,b)=>a.y-b.y)
    const start=left?pad:w-pad-width,end=left?start+width:start
    const step=Math.min(43,(h-8)/side.length)
    // Balance the space above and below crowded labels, then uncross leaders.
    const ys=[]
    for(const p of side)ys.push(Math.max((ys.at(-1)??(4-step/2))+step,p.y))
    let bottom=h-4-step/2
    for(let i=side.length-1;i>=0;i--){
      bottom=Math.min(bottom,side[i].y)
      ys[i]=clamp((ys[i]+bottom)/2,4+step*(i+.5),h-4-step*(side.length-i-.5))
      bottom-=step
    }
    const knee=end+(left?1:-1)*12
    const dist=(p,t)=>Math.hypot(knee-p.x,t-p.y)
    for(let i=0;i<side.length;i++)for(let j=i+1;j<side.length;j++){
      const a=side[i],b=side[j]
      if(dist(a,ys[j])+dist(b,ys[i])<dist(a,ys[i])+dist(b,ys[j])){
        side[i]=b;side[j]=a
      }
    }
    side.forEach((item,i)=>{
      tag(item,start,ys[i],end,ys[i],knee,ys[i])
    })
  }
  return `<g class="leaders">${lines}</g><g class="tags">${labels}</g>`
}

export function drawDimensions(svg,w,h,specs,ids,project,anchor,stacked){
  svg.setAttribute('viewBox',`0 0 ${w} ${h}`)
  const projected=[]
  for(const id of ids){
    const point=anchor(id)
    if(point){
      // OrbitControls converts between spherical and Cartesian coordinates.
      // Keep subpixel roundoff from changing labels on a restored camera.
      const [x,y]=project(point).map(v=>Math.round(v*1000)/1000)
      projected.push({id,x,y,spec:specs[id]})
    }
  }
  svg.innerHTML=callouts(w,h,projected,stacked)
}
