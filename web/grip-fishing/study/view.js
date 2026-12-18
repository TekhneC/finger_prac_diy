import {world} from '../src/scene.js';
import {Environment,timeText,phaseName,weatherPresets} from '../src/environment.js';
import {createPeak} from './peak.js';

const el=id=>document.getElementById(id);
const canvas=el('world'),divider=el('divide'),clock=el('clock');
const selected=id=>el(id).getAttribute('aria-pressed')==='true';
function toggle(id){
  el(id).setAttribute('aria-pressed',!selected(id));return selected(id);
}
async function start(){
  const peak=await createPeak();
  peak.viewport=()=>{
    const w=Math.max(innerWidth,Math.round(innerHeight*1.67));
    const h=Math.max(innerHeight,Math.round(innerWidth/1.775));
    canvas.style.width=w+'px';canvas.style.height=h+'px';return [w,h];
  };
  const env=new Environment({clock:()=>15.5,seed:37});
  const draw=world(canvas,{environment:env,fixedResolution:true,peak});
  const origin=__PANORAMA__?.5:.715;
  let mode='peak',position=origin;
  function split(at=position){
    position=Math.min(.975,Math.max(.025,at));
    divider.style.left=position*100+'%';
    divider.setAttribute('aria-valuenow',Math.round(position*100));
    const {left,width}=canvas.getBoundingClientRect();
    peak.split(mode==='split'?(position*innerWidth-left)/width:mode==='baseline'?1:0);
  }
  function view(next){
    mode=next;
    document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',mode===b.dataset.mode));
    divider.hidden=mode!=='split';
    split();
  }
  for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>view(b.dataset.mode);
  divider.onpointerdown=e=>divider.setPointerCapture(e.pointerId);
  divider.onpointermove=e=>{if(divider.hasPointerCapture(e.pointerId))split(e.clientX/innerWidth)};
  divider.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();split(position+(e.key==='ArrowRight'?.02:-.02));
    }
  };
  window.addEventListener('resize',()=>split());
  el('zoom').onclick=()=>{
    const zoom=toggle('zoom');document.body.classList.toggle('zoom',zoom);
    split(zoom?.52:origin);
  };
  el('sky').onclick=()=>{
    const overcast=toggle('sky');
    env.setWeather(overcast?weatherPresets.overcast:weatherPresets.breeze);
    el('weather').textContent=overcast?'晨曦湖 · 阴天':'晨曦湖 · 微风';
  };
  el('trout').onclick=()=>{
    if(selected('zoom'))el('zoom').click();
    toggle('trout');
  };
  el('hide').onclick=()=>document.body.classList.toggle('clean');
  canvas.onclick=()=>document.body.classList.remove('clean');
  let shown='';
  function label(){
    const time=timeText(env.hour);
    if(time===shown)return;
    shown=time;el('time').textContent=time;el('phase').textContent=phaseName(env.hour);
    clock.setAttribute('aria-valuetext',time);
    if(env.mode==='cycle')clock.value=Math.floor(env.hour*60);
  }
  function setClock(play,hour){
    env.setTime(play?'cycle':'manual',hour,0);
    el('play').setAttribute('aria-label',play?'暂停':'播放全天');
    el('play').querySelector('path').setAttribute('d',play?'M6 5h4v14H6Zm8 0h4v14h-4Z':'M7 4v16l13-8Z');
    label();
  }
  clock.oninput=()=>setClock(false,+clock.value/60);
  for(let h=0;h<=24;h+=3){
    const b=document.createElement('button');
    b.textContent=String(h).padStart(2,'0')+':00';
    b.onclick=()=>{clock.value=h*60;clock.oninput()};
    el('ticks').append(b);
  }
  el('play').onclick=()=>setClock(env.mode!=='cycle',env.hour);
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.metaKey||e.ctrlKey||e.repeat)return;
    const keys={z:'zoom',h:'hide',c:'sky',f:'trout',' ':'play'};
    const key=e.key.toLowerCase();
    if(keys[key]){e.preventDefault();el(keys[key]).click()}
    if(key==='a')view(mode==='baseline'?'peak':'baseline');
    if(key==='s')view(mode==='split'?'peak':'split');
  });
  view(__PANORAMA__?'split':'peak');setClock(false,15.5);
  let t=performance.now();
  function frame(now){
    draw(Math.min(.1,Math.max(0,(now-t)/1000)),selected('trout')?'catch':'home',0,0,0,()=>{});
    t=now;label();requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  el('loading').hidden=true;
}
start().catch(err=>{
  el('loading').textContent='无法加载光照对照，请使用支持 WebGL 2 的新版 Chrome 或 Edge';
  console.error(err);
});
