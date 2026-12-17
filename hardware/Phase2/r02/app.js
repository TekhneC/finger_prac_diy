import {thickness} from './thickness.js'
import {routes} from './routing.js'
import {create} from './model.js'
import {section} from './section.js'
import {defaults,names,ranges,points,compare,sweep} from './balance.js'
import {parts} from './dimensions.js'
import {sheet,comparison} from './drawing.js'
import {assembly} from './assembly.js'
const $=s=>document.querySelector(s),canvas=$('canvas')
const config={...defaults},fmt=n=>n.toFixed(2),signed=n=>(n>0?'+':'')+fmt(n)
let model,focus='',annotate=false,guide=true
const hidden=new Set(['links'])
const ids=Object.keys(parts)
const eye='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3.3"/><path class="slash" d="M3 3L21 21"/></svg>'
const ruler='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 16L16 2L22 8L8 22Z M6 12L9 15 M9 9L11 11 M12 6L15 9"/></svg>'
for(const [id,name] of Object.entries(parts)){
  const row=document.createElement('div')
  row.className='item'
  row.innerHTML=`<button data-part="${id}" title="切换${name}显隐">${eye}${name}</button>
    <button data-measure="${id}" title="${name}单件尺寸" aria-label="${name}单件尺寸">${ruler}</button>`
  $('#parts').append(row)
}
function display(){
  const single=!!focus
  $('#panel').hidden=!model
  $('#controls').hidden=single||!model
  $('#detail').hidden=!single
  $('#spreadBlock').hidden=single||!model
  $('#summary').hidden=!single
  $('#draft').toggleAttribute('hidden',!single)
  $('#stage').classList.toggle('single',single)
  $('#annotate').setAttribute('aria-pressed',String(annotate))
  $('#guide').setAttribute('aria-pressed',String(guide))
  $('#clips').setAttribute('aria-pressed',String(!hidden.has('links')))
  if(!model)return
  const visible=ids.filter(id=>!hidden.has(id))
  for(const b of document.querySelectorAll('[data-part]')){
    const id=b.dataset.part
    b.setAttribute('aria-pressed',String(!hidden.has(id)))
    b.nextElementSibling.setAttribute('aria-pressed',String(id===focus))
  }
  $('#count').textContent=visible.length+' / '+ids.length
  $('#empty').hidden=single||visible.length>0
  model.display({ids:visible,part:focus,annotate,guide})
  if(single){
    const select=$('#reference'),last=select.value
    const eligible=ids.filter(id=>model.specs[id].size&&id!==focus)
    select.innerHTML='<option value="">选择对照</option>'+eligible.map(id=>'<option value="'+id+'">'+parts[id]+'</option>').join('')
    select.value=eligible.includes(last)?last:''
    $('#compareField').hidden=!model.specs[focus].size
    $('#partName').textContent=parts[focus]+(focus==='sensor'?' · 待核':'')
    $('#desc').textContent=details[focus]||(['front','back'].includes(focus)?
      '盖板四孔中心距为 64 × 42 mm。厚度不含螺钉头、表面标志和垫片。':'附件按模型占位尺寸展示，需按实物复核。')
    drawSheet()
  }
}
function drawSheet(){
  if(!focus)return
  const specs=model.specs,ref=specs[focus].size?$('#reference').value:''
  $('#draft').innerHTML=sheet(focus,specs,ref,config)
  $('#comparison').hidden=!specs[focus].size
  $('#comparison').innerHTML=comparison(focus,specs,ref)
  $('#compareNote').hidden=!ref
  $('#drawingKind').textContent=specs[focus].size?'第一角投影 · mm':'特征尺寸 · mm'
}
function toggle(id){
  if(hidden.has(id))hidden.delete(id)
  else hidden.add(id)
  focus=''
  display()
}
$('#parts').onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.part)return toggle(b.dataset.part)
  focus=focus===b.dataset.measure?'':b.dataset.measure
  display()
  if(mobile.matches)$('article').scrollIntoView({block:'start'})
}
$('#reference').onchange=drawSheet
$('#leave').onclick=()=>{focus='';display()}
$('#showAll').onclick=$('#restore').onclick=()=>{hidden.clear();focus='';display()}
$('#hideAll').onclick=()=>{ids.forEach(id=>hidden.add(id));focus='';display()}
$('#annotate').onclick=()=>{annotate=!annotate;display()}
$('#guide').onclick=()=>{guide=!guide;display()}
$('#clips').onclick=()=>toggle('links')
$('#reset').onclick=()=>model?.resetCamera()
const dialog=$('#assemblyDialog'),paper=$('#drawingScroll')
let sheetSource=''
function sheetZoom(zoom){
  paper.classList.toggle('zoom',zoom)
  $('#zoomSheet').setAttribute('aria-pressed',String(zoom))
  $('#zoomSheet').textContent=zoom?'适合窗口':'放大查看'
  paper.scrollTo(0,0)
}
$('#openSheet').onclick=()=>{
  sheetSource=assembly(config)
  paper.innerHTML=sheetSource
  sheetZoom(false)
  dialog.showModal()
}
$('#closeSheet').onclick=()=>dialog.close()
$('#zoomSheet').onclick=()=>sheetZoom(!paper.classList.contains('zoom'))
$('#exportSheet').onclick=()=>{
  const url=URL.createObjectURL(new Blob([sheetSource],{type:'image/svg+xml;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url
  a.download='R02-assembly-'+config.depth+'mm.svg'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
const mobile=matchMedia('(max-width:820px)')
function positionPanel(){
  if(mobile.matches)$('article').append($('#panel'))
  else $('#wireinfo').before($('#panel'))
}
mobile.addEventListener('change',positionPanel)
positionPanel()
const slider=$('#spread')
function place(){
  $('#spreadVal').textContent=slider.value+'%'
  model?.place(config.shift,config.depth,slider.valueAsNumber/100)
  drawSheet()
}
let pending=0
slider.oninput=()=>{
  $('#spreadVal').textContent=slider.value+'%'
  if(!pending)pending=requestAnimationFrame(()=>{pending=0;place()})
}
const details={
  links:'上下主锁共用同一模型。参考 Orbit Lock 的外形长宽，锁门、锁套和截面为示意。实际型号、尺寸和接触位置待核。',
  sensor:'测力芯本体按 300 g 计，侧接头与线束另计。图中尺寸沿用旧模型，和已知质量不符，需按实物复核。',
  frame:'中框厚度为机壳厚度减去前后盖各 2 mm。上下接口孔均为 Ø18 mm，图中省略内部支座和角柱。',
  board:'标注载板板框和板厚，不含焊盘、主控与采集模块。',
  xiao:'标注 XIAO 板框和板厚，不含 USB-C 接口伸出量和焊后元件高度。',
  adc:'标注 CS1237 模块板框和板厚，焊后元件高度待核。',
  pack:'标注电池本体尺寸，不含两侧限位块。装配间隙和膨胀空间待核。',
  connector:'标注金属接头突出长度，不含末端的护套。',
  wires:'Ø 表示护套外径，R 表示合壳时的中心线回弯半径。展开的路径仅示意去向。',
  limit:'标注合壳状态下单根电池线到焊盘中心的估算长度，未加留线。展开位置仅示意去向。',
  insulator:'标注隔板外形与板厚。圆角用于避让角柱。'
}
function chart({x,z}){
  const k=13,X=153+k*x,Z=77-k*z
  let grid=''
  for(let i=-5;i<=5;i++){
    grid+='<path d="M'+(153+i*k)+' 10v134 M86 '+(77+i*k)+'h134"/>'
  }
  $('#chart').innerHTML=`<g stroke="#dbe5e1" stroke-width=".75">${grid}</g>
  <path stroke="#8fa49c" d="M76 77h154 M153 6v142"/>
  <g font-size="11" fill="#536b66"><text x="160" y="13">前 +Z</text><text x="160" y="148">后</text>
  <text x="235" y="81">右 +X</text><text x="56" y="81">左</text>
  <text x="5" y="148">每格 1 mm</text></g>
  <path d="M153 77 L${X} ${Z}" stroke="#e15820" stroke-width="2"/>
  <path d="M149 75L100 38H58" fill="none" stroke="#08796a"/>
  <text x="5" y="42" font-size="12" fill="#00796d">受力轴</text>
  <circle cx="153" cy="77" r="5" fill="white" stroke-width="2.5" stroke="#00796d"/>
  <path d="M${X} ${Z} L206 115H251" fill="none" stroke="#de531f"/>
  <text x="256" y="119" font-size="12" fill="#b64317">重心</text>
  <circle cx="${X}" cy="${Z}" r="5" stroke="white" stroke-width="1.2" fill="#e15820"/>`
}
function update(){
  const {split,front,old}=compare(config)
  $('#radius').textContent=fmt(split.r)
  $('#gain').textContent='比 R01 减少 '+((1-split.r/old.r)*100).toFixed(1)+'%'
  $('#x').textContent=signed(split.x)+' mm';$('#z').textContent=signed(split.z)+' mm'
  chart(split)
  if($('#sources').open)drawPlans()
  const {length,radius,rise}=routes(config.shift,config.depth)
  $('#dims').textContent='76 × 52 × '+config.depth+' mm　·　含螺钉头 '+(config.depth+2.8).toFixed(1)+' mm'
  $('#wireR').textContent='护套 Ø3 mm　·　回弯 R'+radius.toFixed(1)+' mm　·　上移 '+rise.toFixed(1)+' mm'
  $('#wireL').textContent='单根约 '+length.toFixed(1)+' mm，'+(length>=37?'可能超过来料短限 37 mm。':'距 37 mm 短限余 '+(37-length).toFixed(1)+' mm。')
  document.querySelectorAll('[data-depth]').forEach(b=>b.classList.toggle('active',+b.dataset.depth===config.depth))
  $('#bars').innerHTML=[['R01　左右并排',old],['对照　单面叠放',front],['R02　前后分仓',split]].map(([name,v])=>
    `<div class="scale"><span>${name}</span><div class="track"><i style="width:${v.r/old.r*100}%"></i></div><b>${fmt(v.r)}</b></div>`).join('')
  $('#shiftVal').textContent=signed(config.shift)+' mm'
  const {worst}=sweep(config.shift,config.depth,config.core)
  $('#sweep').textContent='固定测力芯和电池位置，其他部件质量取 32 组组合，最大估算偏移为 '+fmt(worst)+' mm。'
  $('#massNote').textContent='测力芯本体 '+config.core+' g　·　机身约 '+split.mass+' g（不含外接附件）'
  $('#total').textContent='机身估算 '+split.mass+' g'
  const rows=['old','front','split'].map(v=>points(config,v))
  $('#data').innerHTML=Object.entries(names).map(([key,name],i)=>'<tr><td>'+name+'</td><td>'+config[key]+'</td>'+rows.map(a=>'<td>('+a[i].slice(1).join(', ')+')</td>').join('')+'</tr>').join('')
  for(const k of Object.keys(ranges)){
    $('#'+k).value=config[k]
    if(k!=='shift')$('#'+k+'Out').textContent=config[k]+' g'
  }
  place()
}
$('#sliders').innerHTML=Object.entries(names).map(([key,name])=>`<label class="param">${name}<input type="range" id="${key}" min="${ranges[key][0]}" max="${ranges[key][1]}"><output id="${key}Out"></output></label>`).join('')
for(const key of Object.keys(ranges))$('#'+key).oninput=e=>{config[key]=e.target.valueAsNumber;update()}
$('#fit').onclick=()=>{config.shift=Math.round(compare(config).shift*10)/10;update()}
$('#default').onclick=()=>{Object.assign(config,defaults);update()}
function drawPlans(){
  $('#thinPlan').innerHTML=thickness(config)
  $('#sectionPlan').innerHTML=section(config)
}
$('#more').onclick=()=>{drawPlans();$('#sources').showModal()}
$('#close').onclick=()=>$('#sources').close()
for(const b of document.querySelectorAll('[data-depth]'))b.onclick=()=>{config.depth=+b.dataset.depth;update()}
try{
  model=create(canvas,$('#drawing'),toggle)
  new ResizeObserver(()=>model.resize()).observe(canvas)
}catch(err){
  $('#fallback').hidden=false
  $('#fallback').append($('#openSheet'))
  console.error(err)
}
update();display()
