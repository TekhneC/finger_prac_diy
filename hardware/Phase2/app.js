import {src,parts} from './data.js'
import {init} from './model.js'
const $=id=>document.getElementById(id),panel=$('info'),nav=[...document.querySelectorAll('nav button')],num=i=>('0'+i).slice(-2)
let id=0,tab=0,solo=false,tags=true,t=.85,goal=t,play=0,dirty=true
const refs=s=>'<div class="refs">'+s.split(' ').map(k=>'<button class="ref" data-r="'+k+'" title="'+src[k][0]+'">'+k+'</button>').join('')+'</div>'
const rows=s=>s.split(';').map(line=>{let [a,b,c]=line.split('|');return '<div class="val"><span>'+a+'</span><strong>'+b+'</strong>'+refs(c)+'</div>'}).join('')
const warn=s=>'<div class="warn">'+s+'</div>'
const title=(k,a,b)=>'<div class="idx">'+k+'</div><h2>'+a+'</h2><p>'+b+'</p>'
const menu=()=>'<h3>装配清单　<small>09</small></h3><div class="list">'+parts.slice(1).map((p,i)=>'<button data-i="'+(i+1)+'" class="'+(id===i+1?'active':'')+'"><span class="n">'+num(i+1)+'</span>'+p[3]+'</button>').join('')+'</div>'
const legend='<p class="mini">点击编号查看出处　·　D 设计值　C 计算值　T 待核</p>'
function show(k=tab){
tab=k;nav.forEach((o,i)=>o.classList.toggle('on',k===i))
if(k===0){let [name,sub,desc,,data]=parts[id]
panel.innerHTML='<div class="row">'+(id?'<button class="back" data-i="0">← 整机总览</button>':'<span class="idx">SYSTEM　/　00</span>')+'<span class="status">设计评审版</span></div><h2>'+name+'</h2><div class="mono">'+(id?num(id)+'　 /　 ':'')+sub+'</div><p>'+desc+'</p>'+rows(data)+legend+(id===3?warn('供桥冲突 · 3.3 V 低于厂家规定的 5–10 V。须取得低压适用依据并验证。'):id===5?warn('AVDD 为基准端。确认实板网络前禁止直接并接 3V3。'):id===0?warn('打样前待核 · 传感器低压适用性、ADC 基准与外形、单端固定及承载连接。'):'')+menu()
}else if(k===1){
panel.innerHTML=title('ELECTRICAL　/　01','供桥与采集','电池经 XIAO 的 BAT 端供电。DVDD 与传感器分别从 3V3 分支取电，传感器电流不经过 ADC 基准端。下表为待验证原理方案。')+refs('03 04 05 06 15 D')+warn('默认断开供桥和外部参考跳线。DYLY-107 标称 5–10 V，3.3 V 尚无精度保证。不能直接将 5 V 激励接入这套 3.3 V 前端。')+
'<svg viewBox="0 0 330 185" style="width:100%;margin-top:16px;background:#f4f6f3;border-radius:10px" aria-label="条件供桥方案示意，非接线图"><g fill="#fff" stroke="#bbc7bd"><rect x="12" y="15" width="102" height="46" rx="6"/><rect x="212" y="15" width="104" height="46" rx="6"/><rect x="12" y="121" width="102" height="46" rx="6"/><rect x="212" y="121" width="104" height="46" rx="6"/></g><g fill="none" stroke="#42584d" stroke-width="1.5"><path d="M114 38H212M265 61V121M114 144H212"/><path d="M212 49H151V85H63V121" stroke="#d95122" stroke-dasharray="5 3"/></g><g text-anchor="middle" font-size="11" fill="#34463f"><text x="63" y="35">603450</text><text x="63" y="50">3.7 V</text><text x="163" y="29">BAT</text><text x="264" y="35">XIAO Sense</text><text x="264" y="50">USB-C / BLE</text><text x="63" y="141">DYLY-107</text><text x="63" y="156">350 Ω</text><text x="264" y="141">CS1237</text><text x="264" y="156">128×</text><text x="165" y="134">A+ / A−</text><text x="106" y="76" fill="#bd461a">供桥待核</text><text x="224" y="84">3V3</text><text x="224" y="101">D2 / D3</text></g></svg><div class="mini">功能分区示意 · 省略地线、参考回采与保护电路</div><h3>八脚接口　/　优信无排针版</h3>'+rows('DVDD|XIAO 3V3|05 D;DGND|系统 GND|05 D;DOUT|D3 · 双向 GPIO|04 05 D;SCK|D2 · 软件时钟|04 05 D;A+ / A−|SIG+ / SIG−|05 15;AGND|基准负端 · EXC− 回采|05 D T;AVDD|基准正端 · 隔离待核|05 06 T;EXC+ / EXC−|独立 3V3 支路 / GND|01 D T')+
'<h3>参考源选择</h3><p>断电检查 AVDD 至 REFIN、REFOUT、板载基准和两地的通断。先单独给模块供电，测空载基准。若有固定基准，保留其独立工作并记录实际电压。若选同源外部参考，先硬件隔离板载输出和 REFOUT，配置 REFO_OFF = 1，确认上电及复位无冲突后才接 EXC+ 回采。只改寄存器无法覆盖上电默认输出窗口。</p>'+refs('05 06 13 15 D')+
'<h3>采集与功耗估算</h3>'+rows('假设|VEXC = VREF = 3.3 V|D T;桥路电流|3.3 / 350 ≈ 9.43 mA|01 C;桥路功耗|3.3² / 350 ≈ 31.1 mW|01 C;满载差分|3.3 × (1–2) = 3.3–6.6 mV|01 C;ADC 满幅|±3.3 / 256 ≈ ±12.89 mV|06 C;桥路 + ADC 芯片|9.43 + 2.11 ≈ 11.54 mA|01 06 C;输出目标|640 / 3 ≈ 213.3 点/s|14 D C')+
'<p>以上不含 BLE、主控、模块外围与稳压损耗。10 Hz 噪声不能外推至 640 Hz。ADC 输出点数不等于 BLE 实际收包率。</p>'+refs('06 14 C')+
'<h3>电源管理</h3><p>建议 100 mA 档，按 1,200 / 100 = 12 h 估算理想恒流等效时间，非充满时间。先核实板卡版本、PCM 及充电终止。原型预留可断开电池接口；关机同时拔除 USB。低功耗需切断独立桥路，不能仅休眠 MCU。</p>'+refs('04 07 C D T')+legend
}else if(k===2){
panel.innerHTML=title('VALIDATION　/　02','样机验收','以下均为设计检查或计划，尚无 Phase 2 实测结论。')+
'<svg style="width:100%;background:#f4f6f3;border-radius:10px" viewBox="0 0 330 202" aria-label="俯视尺寸图"><g stroke="#61786b" fill="none" stroke-width="1"><rect x="32" y="39" width="265" height="125" rx="10"/><path d="M32 32V12M297 32V12M32 20H140M187 20H297M302 39H320M302 164H320M313 39V89M313 113V164"/><rect x="37" y="57.75" width="62.5" height="87.5" rx="3" fill="#cad3ce"/><path d="M68.25 32V175" stroke="#db5025" stroke-dasharray="4 3"/><rect x="99.5" y="93" width="32.5" height="17"/><rect x="149.5" y="56.5" width="137.5" height="90" fill="#e1eee5"/><rect x="152.625" y="57.75" width="131.25" height="87.5" stroke="#b57220" stroke-dasharray="4 2"/><rect x="164.5" y="81.5" width="60" height="40" fill="#c7d5e0"/><rect x="237" y="69.25" width="52.5" height="44.5" fill="#c4d2ca"/><circle cx="127" cy="49" r="4"/><circle cx="127" cy="154" r="4"/><circle cx="279.5" cy="49" r="4"/><circle cx="279.5" cy="154" r="4"/></g><g text-anchor="middle" font-size="11" fill="#203329"><text x="164" y="24">106</text><text x="313" y="105">50</text><text x="68" y="104">25 × 35</text><text x="68" y="188" fill="#bc491e">M8 轴线</text><text x="194" y="105">ADC</text><text x="263" y="94">XIAO</text><text x="218" y="138">55 × 36</text><text x="220" y="188">俯视 · mm</text></g></svg>'+refs('02 03 07 D')+'<h3>01　尺寸与装配</h3><p>沿 Y 轴自下而上装配，尺寸单位 mm。壳底 0–2，软垫 2–2.4，电池 2.4–8.7，隔板 10–10.8，载板 12–13，模块最高 18，上盖 19–21，螺钉头 21–23。装配余量不含制造公差与电池厚度变化。</p>'+refs('D 07')+''+rows('电池腔平面余量|长余 1.5 mm · 宽余 1 mm|07 D C;电池至隔板|10 − (2.4 + 6.3) = 1.3 mm|07 C D;模块至盖底|19 − (13 + 5) = 1 mm|D C;螺柱至软包侧边|21 − 2.7 − 17.5 = 0.8 mm|07 D C;PCB 与柱切边|21 − 2.7 − 18 = 0.3 mm|C D T')+
'<p>采用 Ø5.4 mm 柱身时，板侧名义间隙 0.3 mm。隔板在右侧两处柱位各切 4.8 × 1.1 mm 缺口。先用等尺寸假电池验证公差、引线、USB 插拔和 PCB 背焊。复核天线下金属遮挡。壳内模型仅表示空间，未包含完整线束、嵌件牙型及紧固公差。</p>'+refs('04 07 D T')+
'<h3>02　测力与电源</h3>'+rows('MVP 对照目标|5 / 10 kg，各 ≤1%|13;绝对误差目标|50 / 100 g|13 C;零漂对照|静置 <50 g，记录时长|13;满量程非线性|200 kg × 0.05% = 100 g|01 C')+
'<p>用已知砝码多点递增、递减，至少三轮，保留原始码与回零记录。5 kg 处能否达标须实测。以 USB 为基准，保持同一校准系数，对比满电、中段和接近关机时的桥压、基准、零漂、跨度。3.3 V 不达标时，优先更换明确支持低压的传感器或重新设计整套前端。</p>'+refs('01 12 13 D T')+
'<h3>03　结构与连接</h3><p>裸机、固定 PCB、合壳三种状态重复加载与卸载，检查外壳是否跨接受力端。复核 M8 有效牙深、连接件额定载荷与防松，完成独立台架验证前不用于人体训练。螺钉、支座、窗口及电缆均不承担训练拉力。</p>'+refs('02 12 D T')+
'<h3>04　整机对照</h3><p>按相同附件范围记录 MVP 与样机质量、长宽厚。连续测量至正常关机，记录实际续航、温升、有效样本率、延迟、丢包与重连。复测 Tindeq、Frez 和已完成的双端流程。减重比例、续航和延迟阈值尚未给定。</p>'+refs('12 13 D T')+legend
}else{
panel.innerHTML='<button class="back" id="return">← 返回参数</button>'+title('REFERENCES　/　03','资料索引','核对日期 2026.12.15　·　带箭头的来源可打开原文。项目链接指向 GitHub 版本，可能需要仓库权限。')+Object.entries(src).sort(([a],[b])=>a.localeCompare(b)).map(([k,[a,b,url]])=>'<div class="source" id="r'+k+'"><span class="idx">'+k+'</span><div>'+(url?'<a href="'+url+'" rel="noopener" target="_blank">'+a+' ↗</a>':'<b>'+a+'</b>')+'<p>'+b+'</p></div></div>').join('')+'<p>三维引擎 Three.js r170 · MIT · © three.js authors。几何及图形均为本项目参数化绘制，器件细节示意。</p>'
}
panel.scrollTop=0
}
let prev=0,scroll=0
function focusPanel(){if(innerWidth<=790)panel.scrollIntoView({block:'start'})}
nav.forEach((o,i)=>o.onclick=()=>{if(i===3&&tab!==3){prev=tab;scroll=innerWidth<=790?scrollY:panel.scrollTop}show(i);focusPanel()})
panel.onclick=e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.r){prev=tab;scroll=innerWidth<=790?scrollY:panel.scrollTop;show(3);let a=$('r'+b.dataset.r);a.classList.add('flash');a.scrollIntoView({block:'center'})}
else if(b.id==='return'){show(prev);if(innerWidth<=790)scrollTo(0,scroll);else panel.scrollTop=scroll}
else if(b.dataset.i){choose(+b.dataset.i);if(innerWidth<=790)$('stage').scrollIntoView()}}
let mod
function choose(i){if(i&&t<.21&&![1,2,3,9].includes(i))move(.85);id=i;if(!id)solo=false;show(0);dirty=true;buttons();$("heading").textContent=id?parts[id][0]:"便携式指力计"}
function buttons(){$('solo').classList.toggle('on2',solo);$('solo').textContent=solo?'全部':'单件';$('tags').classList.toggle('on2',tags);$('play').textContent=play?'Ⅱ':'▶'}
show(0)
try{mod=init($('scene'),choose)}catch(e){$('fallback').innerHTML=warn('无法启动 WebGL 2。请启用硬件加速后刷新。全部参数可在部件清单中查看。');console.error(e)}
function stop(){play=0;buttons()}
function move(n){stop();solo=false;goal=n;dirty=true;buttons()}
$('slider').oninput=e=>{move(+e.target.value/100);t=goal}
$('open').onclick=()=>move(1);$('close').onclick=()=>move(0)
$('tags').onclick=()=>{tags=!tags;buttons();dirty=true}
$('solo').onclick=()=>{stop();if(!id)choose(3);solo=!solo;buttons();dirty=true}
$('play').onclick=()=>{if(play){goal=t;stop();return}solo=false;play=t>.5?-1:1;buttons()}
function view(v){mod?.view(v);for(let s of ['iso','front','plan'])$(s).classList.toggle('on',s===v);dirty=true}
for(let v of ['iso','front','plan'])$(v).onclick=()=>view(v)
$('reset').onclick=()=>{tags=true;choose(0);move(.85);view('iso')}
let labels=parts.map((p,i)=>{if(!i)return;let el=document.createElement('button');el.className='label';el.innerHTML='<i>'+num(i)+'</i>'+p[3];el.onclick=()=>choose(i);$('labels').append(el);return el})
function annotate(points){
let w=$('scene').clientWidth,h=$('scene').clientHeight,svg=''
let visible=tags&&!solo
$('labels').hidden=!visible;$('lines').style.display=visible?'block':'none';if(!visible)return
for(let left of [true,false]){
let ids=left?[1,3,5,6,8]:[2,4,7,9];ids=ids.filter(i=>{let ok=t>.21||[1,2,3,9].includes(i);labels[i].hidden=!ok;return ok});ids.sort((a,b)=>points[a][1]-points[b][1])
let lo=w<500?126:112,hi=h-106,step=Math.min(41,(hi-lo)/(ids.length-1)),last=lo-step
ids.forEach((i,j)=>{let el=labels[i],[x,y]=points[i],ty=Math.max(last+step,Math.min(hi-step*(ids.length-1-j),y));last=ty
el.classList.toggle('active',id===i);let margin=w<550?7:w*.04,tx=left?margin:w-margin-el.offsetWidth,sx=left?tx+el.offsetWidth:tx
el.style.left=tx+'px';el.style.top=(ty-el.offsetHeight/2)+'px'
let c=i===id?'#ed4c1b':'#7d8983';svg+='<path d="M'+sx+' '+ty+' H'+(sx*.65+x*.35)+' L'+x+' '+y+'" fill="none" stroke="'+c+'" stroke-width="'+(id===i?2:1)+'"/><circle cx="'+x+'" cy="'+y+'" r="3.1" fill="#e95324" stroke="#fff"/>'
})}
$('lines').innerHTML=svg}
if(mod){
new ResizeObserver(()=>{mod.size();dirty=true}).observe($('stage'))
mod.ctl.addEventListener('change',()=>dirty=true)
mod.ctl.addEventListener('start',()=>{for(let v of ['iso','front','plan'])$(v).classList.remove('on')})
let last=0
function frame(now){let d=Math.min(80,now-last);last=now
if(play){t=Math.max(0,Math.min(1,t+play*d/3500));goal=t;if(t===0||t===1)play=-play;dirty=true}
else if(t!==goal){t+=(goal-t)*(1-Math.exp(-d/140));if(Math.abs(goal-t)<.001)t=goal;dirty=true}
if(dirty){$('slider').value=Math.round(t*100);$('pct').textContent=Math.round(t*100)+'%';annotate(mod.render(t,id,solo,tags));dirty=false}
requestAnimationFrame(frame)}
requestAnimationFrame(frame)
}
