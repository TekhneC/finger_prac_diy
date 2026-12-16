import {timeText,phaseName,windName,weatherPresets} from './environment.js';
import {world} from './scene.js';
import {createMountains} from './mountains.js';
import {Sound} from './sound.js';
import {clamp,low,high,band,Round,goal} from './game.js';
import {MVP,Replay,csv,parse,gapUs} from './input.js';
import demoText from '../../../docs/planning/demo.csv';

const $=id=>document.getElementById(id);
const hide=(id,hidden=true)=>$(id).hidden=hidden;
const label=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text};
const icon=(id,name)=>$(id).querySelector('use').setAttribute('href','#'+name);
const sound=new Sound(),dialog=$('dialog'),canvas=$('world');
const modes={sim:['模拟拉力','mouse'],ble:['蓝牙测力计','ble'],demo:['示例回放','file'],csv:['CSV 回放','file']};
let draw;
document.body.inert=true;
try{draw=world(canvas,{peak:await createMountains()})}catch(err){
  hide('fatal',false);label('fatal','无法启动 3D 场景，请在支持 WebGL 2 的浏览器中开启硬件加速后重新打开。');throw err;
}finally{document.body.inert=false}
let mode='sim',phase='home',round=null,replay=null,custom,filename='',paused=false;
let force=0,pressed=false,drag=false,kg=0,limit=0,prev=performance.now();
let lastPacket=-Infinity,deviceUS=null,records=[],recordStart=null,resuming=false,connecting=false;
let page='',segmentStart=0,lastFightUS=null;
const seconds=us=>(us/1e6).toFixed(2);
const isReplay=()=>mode==='csv'||mode==='demo';
const active=()=>!!(round||replay);
const fresh=()=>mvp.ready&&performance.now()-lastPacket<750;
const goodRange=()=>Number.isFinite(+$('scale').value)&&+$('scale').value>0;
const mvp=new MVP(rows=>{
  const now=performance.now();
  const recording=active()&&mode==='ble'&&!paused&&round?.phase!=='land';
  if(recording&&now-lastPacket>750)return lost('测量数据中断');
  lastPacket=now;
  for(const sample of rows){
    if(recording&&deviceUS!=null&&(sample.us<=deviceUS||sample.us-deviceUS>gapUs)){
      return lost('测量数据中断');
    }
    deviceUS=sample.us;kg=sample.kg;
    if(recording){
      if(recordStart===null)recordStart=sample.us;
      records.push({us:sample.us-recordStart+segmentStart,kg});
      // Credit only contiguous device intervals during the fight, never a
      // stale value repeated by the render loop. No interval spans a resume.
      if(round?.phase==='fight'){
        const elapsed=lastFightUS===null?0:sample.us-lastFightUS;
        if(elapsed>0&&elapsed<=gapUs)round.tick(elapsed/1e6,kg/limit);
        lastFightUS=sample.us;
        if(round.phase==='land')return;
      }
    }
  }
},lost);
function lost(msg){
  deviceUS=null;lastPacket=-Infinity;
  label('connection',msg);
  if(mode==='ble'&&active()&&round?.phase!=='land'){
    if(!paused)pause(msg,'请先松手。已停止收线，恢复连接后确认继续。',true);
    else label('reason','请先松手。'+msg+'，恢复连接后确认继续。');
  }
}
function modal(id){
  page=id;
  for(const v of ['choose','guide','device','paused'])hide(v,v!==id);
  hide('dismiss',id==='paused');label('error','');
  if(!dialog.open)dialog.showModal();
}
function closeDialog(){page='';dialog.close()}
function dismiss(){
  if(page==='paused'){resume();return}
  if(page==='device'&&mode!=='ble'&&mvp.ready)disconnect();
  resuming=false;
  if(paused){modal('paused');return}
  closeDialog();
}
async function disconnect(){
  lastPacket=-Infinity;
  try{await mvp.stop()}catch(e){label('connection',e.message)}
}
function select(next){
  if(next!=='ble'&&mvp.ready)disconnect();
  mode=next;force=0;icon('sources',modes[mode][1]);
  $('sources').querySelector('span').textContent=modes[mode][0];
  $('cast').querySelector('span').textContent=isReplay()?'开始回放':'开始抛竿';
  icon('cast',isReplay()?'file':'hook');
  if(mode==='sim')$('hint').innerHTML='按住 <kbd>空格</kbd> 加力，松开减力';
  if(mode==='ble')label('hint','演示区间 '+(low*limit).toFixed(2)+' – '+(high*limit).toFixed(2)+' kg · 不作训练评估');
  if(isReplay())label('hint',(mode==='demo'?'demo.csv':filename)+' · 自由测力回放，不计分');
  closeDialog();
}
const skies=['original','layers','volume'];
const dev=location.hash==='#dev'||new URLSearchParams(location.search).get('dev')==='1';
const env=draw.environment;
let sky='layers',showPines=true;
function weatherMenu(open){
  hide('weatherMenu',!open);$('weather').setAttribute('aria-expanded',String(open));
  if(!open&&$('weatherMenu').contains(document.activeElement))$('weather').focus({preventScroll:true});
}
function setLandscape(next){
  sky=next;
  draw.setWeather(sky,showPines);
  $('pineToggle').disabled=sky==='original';
  $('pineToggle').checked=sky!=='original'&&showPines;
  hide('timeSettings',sky==='original');
  hide('swaySettings',!$('pineToggle').checked);
  for(const b of document.querySelectorAll('[data-sky]'))b.setAttribute('aria-pressed',String(b.dataset.sky===sky));
}
let lastMinute=-1,lastClockMode='';
function lakeClock(){
  const m=Math.floor(env.hour*60+1e-6)%1440;
  label('windLabel',windName(env.wind));
  if(m===lastMinute&&lastClockMode===env.mode)return;
  lastMinute=m;lastClockMode=env.mode;
  const local=env.mode==='local',cycle=env.mode==='cycle',phase=phaseName(env.hour);
  const value=timeText(env.hour);
  label('lakeTime',value);label('dayPeriod',phase);
  icon('periodIcon',env.light.day<.45?'night':'sun');
  label('clockMode',cycle?'昼夜快进':local?'当地时间':'手动设定');
  $('timeOfDay').value=m;
  $('timeOfDay').setAttribute('aria-valuetext',value);
  $('localTime').setAttribute('aria-pressed',String(local));
  $('cycleTime').setAttribute('aria-pressed',String(cycle));
  $('cycleTime').querySelector('span').textContent=cycle?'停止快进':'昼夜快进';
  icon('cycleTime',cycle?'pause':'fast');
  for(const b of document.querySelectorAll('[data-hour]')){
    b.setAttribute('aria-pressed',String(!local&&!cycle&&m===Math.round(+b.dataset.hour*60)));
  }
}
$('weather').onclick=()=>weatherMenu($('weatherMenu').hidden);
$('localTime').onclick=()=>env.setTime('local');
$('cycleTime').onclick=()=>env.setTime(env.mode==='cycle'?'manual':'cycle',env.hour,0);
$('timeOfDay').oninput=e=>{
  env.setTime('manual',+e.target.value/60,0);
  lakeClock();
};
for(const b of document.querySelectorAll('[data-hour]'))b.onclick=()=>env.setTime('manual',+b.dataset.hour);
if(dev){
  hide('devTools',false);
  for(const b of document.querySelectorAll('[data-sky]'))b.onclick=()=>setLandscape(b.dataset.sky);
  $('pineToggle').onchange=e=>{showPines=e.target.checked;setLandscape(sky)};
  $('sway').oninput=e=>{
    draw.setSway(+e.target.value/100);
    label('swayValue',e.target.value+'%');
  };
  function climate(settings){
    env.setWeather(settings);
    $('windPower').value=Math.round(env.target.wind*100);
    $('cloudCover').value=Math.round(env.target.cover*100);
    label('windValue',$('windPower').value+'%');label('cloudValue',$('cloudCover').value+'%');
    for(const b of document.querySelectorAll('[data-climate]')){
      const p=weatherPresets[b.dataset.climate];
      b.setAttribute('aria-pressed',String(p.wind===env.target.wind&&p.cover===env.target.cover));
    }
  }
  for(const b of document.querySelectorAll('[data-climate]'))b.onclick=()=>climate(weatherPresets[b.dataset.climate]);
  $('windPower').oninput=e=>climate({wind:+e.target.value/100});
  $('cloudCover').oninput=e=>climate({cover:+e.target.value/100});
  climate(weatherPresets.breeze);
}
lakeClock();
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#weatherMenu,#weather'))weatherMenu(false);
});
select('sim');
$('sources').onclick=()=>{
  modal('choose');
  document.querySelectorAll('.option').forEach(b=>b.classList.toggle('selected',b.dataset.mode===mode));
};
for(const b of document.querySelectorAll('.option')){
  b.onclick=()=>{
    const v=b.dataset.mode;
    if(v==='ble')openDevice();
    else if(v==='csv')$('upload').click();
    else select(v);
  };
}
$('upload').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  e.target.value='';
  try{
    if(file.size>12e6)throw Error('请选择小于 12 MB 的 CSV');
    custom=parse(await file.text());filename=file.name;select('csv');
  }catch(err){label('error',err.message)}
};
function openDevice(){
  modal('device');
  label('connection',fresh()?'实时预览中':'等待连接');
  $('scale').disabled=paused;
}
$('connect').onclick=async()=>{
  if(connecting)return;
  connecting=true;label('error','');label('connection','正在连接…');lastPacket=-Infinity;
  $('dismiss').disabled=true;
  try{
    await mvp.connect();
    label('connection','已连接，等待数据…');
  }catch(err){label('error',err.message);label('connection','未连接')}
  finally{connecting=false;$('dismiss').disabled=false}
};
$('tare').onclick=async()=>{
  try{await mvp.tare();label('connection','去皮指令已发送');}
  catch(err){label('error',err.message)}
};
$('scale').oninput=()=>{
  const n=+$('scale').value;
  label('range',goodRange()?'演示区间 '+(n*low).toFixed(2)+' – '+(n*high).toFixed(2)+' kg。仅供试玩。':'请自行设置正数。绿色区间为量程的 38% 至 68%。');
};
$('useDevice').onclick=()=>{
  if(!fresh()||!goodRange())return;
  limit=+$('scale').value;
  if(paused){modal('paused');return}
  const auto=resuming;select('ble');if(auto)begin();
};
$('dismiss').onclick=dismiss;
dialog.oncancel=e=>{e.preventDefault();if(!connecting)dismiss()};
$('help').onclick=()=>{if(active()&&!paused)pause();modal('guide')};
$('understood').onclick=dismiss;
$('volume').onclick=()=>{
  sound.toggle();icon('volume',sound.muted?'silent':'sound');$('volume').title=sound.muted?'开启声音':'静音';
};
$('full').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{label('error','此浏览器不支持全屏');}
};
document.onfullscreenchange=()=>{icon('full',document.fullscreenElement?'shrink':'expand');$('full').title=document.fullscreenElement?'退出全屏':'全屏'};
if(!document.fullscreenEnabled)hide('full');

function panels(name){
  for(const id of ['welcome','play','result'])hide(id,id!==name);
  hide('pauseBtn',name!=='play');document.body.classList.toggle('playing',name!=='welcome');
}
function begin(){
  sound.unlock();
  if(mode==='ble'&&!fresh()){resuming=true;openDevice();return}
  resuming=false;paused=pressed=drag=false;force=0;lastFightUS=null;
  records=[];recordStart=null;segmentStart=0;
  if(isReplay()){
    replay=new Replay(mode==='csv'?custom:parse(demoText));
    phase='replay';kg=replay.rows[0].kg;
    limit=Math.max(.01,replay.peak.kg);
  }else{round=new Round();phase='cast';sound.cue(phase)}
  panels('play');hide('zone',isReplay());
  $('zone').style.left=low*100+'%';$('zone').style.width=(high-low)*100+'%';
  $('slider').style.cursor=mode==='sim'?'ew-resize':'default';
  prev=performance.now();
}
$('cast').onclick=begin;$('again').onclick=begin;
function home(){
  document.body.classList.remove('minimal');
  closeDialog();phase='home';round=replay=null;paused=false;pressed=drag=false;resuming=false;force=0;
  panels('welcome');select(mode);
}
$('home').onclick=home;
function finish(outcome){
  document.body.classList.remove('minimal');
  phase=outcome;panels('result');hide('save',records.length===0);
  label('again',isReplay()?'重新回放':'再抛一竿');
  if(replay){
    label('resultTag','自由测力 · 回放完成');
    label('resultTitle','峰值 '+replay.peak.kg.toFixed(2)+' kg');
    label('summary','首次峰值 '+seconds(replay.peak.us-replay.start)+' s  ·  '+replay.rows.length+' 个样本  ·  '+replay.gaps+' 处缺口');
  }else{
    const ok=phase==='catch';
    label('resultTag',ok?'成功上岸  /  RAINBOW TROUT':'本轮结束');
    label('resultTitle',ok?'虹鳟':'鱼逃走了');
    label('summary','已卸力  ·  稳定收线 '+(round.progress*goal).toFixed(1)+' 秒  ·  休息后可再试');
  }
  round=replay=null;force=0;pressed=drag=false;
  if(mode==='ble')disconnect();
}
function pause(title='已暂停',reason='放松双手，准备好后再继续。',alert=false){
  if(!active()||paused)return;
  pauseClock=performance.now()*1000;
  paused=true;pressed=drag=false;label('pauseTitle',title);label('reason',reason);
  hide('log',records.length===0);modal('paused');if(alert)sound.cue('lost');
}
function resume(){
  if(mode==='ble'&&round?.phase!=='land'){
    if(!fresh()){openDevice();return}
    // The CSV represents a session-local time axis. Preserve device intervals
    // inside each segment and encode the pause as an explicit data gap.
    if(records.length){
      segmentStart=records.at(-1).us+Math.max(gapUs+1,Math.round(performance.now()*1000-pauseClock));
      recordStart=null;
    }
    lastFightUS=null;
  }
  paused=false;closeDialog();prev=performance.now();
}
let pauseClock=0;
$('resume').onclick=resume;$('pauseBtn').onclick=()=>pause();
$('quit').onclick=()=>{if(mode==='ble')disconnect();home()};
function download(){
  const url=URL.createObjectURL(new Blob([csv(records)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.download='GripFishing-'+Date.now()+'.csv';a.href=url;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
$('save').onclick=$('log').onclick=download;

function manual(){return !paused&&mode==='sim'&&round?.phase==='fight'}
window.addEventListener('keydown',e=>{
  if(dialog.open)return;
  if(e.code==='Escape'&&!$('weatherMenu').hidden){weatherMenu(false);return}
  if(e.code==='KeyH')weatherMenu(false);
  if(dev&&/^Digit[1-3]$/.test(e.code)&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
    setLandscape(skies[Number(e.code.at(-1))-1]);return;
  }
  if(e.code==='KeyH'&&!e.repeat&&(active()||phase==='home'))document.body.classList.toggle('minimal');
  if(e.code==='Escape'&&!active())document.body.classList.remove('minimal');
  if(e.code==='Escape'&&active()){pause();return}
  if(e.code==='Space'&&!$('weatherMenu').hidden&&e.target.closest('#weatherMenu'))return;
  if(e.code==='Space'&&active()){
    e.preventDefault();if(manual())pressed=true;
  }
});
window.addEventListener('keyup',e=>{if(e.code==='Space')pressed=false});
canvas.onpointerdown=e=>{sound.unlock();if(manual()){canvas.setPointerCapture(e.pointerId);pressed=true}};
window.addEventListener('pointerup',()=>{pressed=drag=false});
window.addEventListener('pointercancel',()=>{pressed=drag=false});
function move(e){
  if(!drag||!manual())return;
  const rect=$('track').getBoundingClientRect();force=clamp((e.clientX-rect.left)/rect.width);
}
$('slider').onpointerdown=e=>{if(manual()){$('slider').setPointerCapture(e.pointerId);drag=true;move(e)}};
$('slider').onpointermove=move;
window.addEventListener('blur',()=>{pressed=drag=false});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){pause();sound.ctx?.suspend()}else sound.ctx?.resume();
});
window.addEventListener('pagehide',()=>mvp.close());
function hud(){
  const isFight=phase==='fight';
  hide('meter',!isFight&&!replay);
  let title,tip,tag=mode==='sim'?'模拟拉力':'测力计试玩';
  if(phase==='cast'){title='抛竿';tip='准备好，等待鱼上钩'}
  if(phase==='wait'){title='等待咬钩';tip='现在不用发力'}
  if(phase==='land'){title='松手休息';tip='正在自动起鱼'}
  if(isFight){
    title={low:'加一点力',good:'保持张力',high:'减小拉力'}[band(force)];
    tag+='  ·  '+Math.max(0,Math.ceil(45-round.fightTime))+' s';
    tip=mode==='sim'?'按住空格或画面加力，松开减力':'将拉力保持在绿色区间';
    label('modeLabel',mode==='sim'?'鱼线张力':'拉力 · '+(low*limit).toFixed(2)+' – '+(high*limit).toFixed(2)+' kg');
    label('amount',mode==='sim'?Math.round(force*100)+'%':kg.toFixed(2)+' kg');
    label('progress',Math.floor(round.progress*100)+'%');
    $('rail').firstElementChild.style.width=round.progress*100+'%';
  }
  if(replay){
    tag='自由测力 · 回放';title=kg.toFixed(2)+' kg';tip='仅展示拉力，不计分';
    label('modeLabel','相对峰值');label('amount',Math.round(force*100)+'%');
    label('progress',seconds(replay.time-replay.start)+' / '+seconds(replay.end-replay.start)+' s');
    $('rail').firstElementChild.style.width=100*(replay.time-replay.start)/(replay.end-replay.start)+'%';
  }
  $('distance').firstElementChild.textContent=replay?'回放时间':'收线进度';
  $('needle').style.left=force*100+'%';
  label('phase',tag);label('message',title);label('prompt',tip);
}
function frame(now){
  let dt=clamp((now-prev)/1000,0,.25);prev=now;
  if(page==='device'){
    label('live',fresh()?kg.toFixed(2)+' kg':'— kg');
    if(fresh()&&$('connection').textContent==='已连接，等待数据…')label('connection','已连接 · 实时预览');
    $('connect').disabled=connecting;$('tare').disabled=!fresh();$('useDevice').disabled=!fresh()||!goodRange();
  }
  if(mode==='ble'&&active()&&round?.phase!=='land'&&!paused&&!fresh())lost('未收到连续读数');
  if(paused){
    label('resume',mode==='ble'&&round?.phase!=='land'&&!fresh()?'重新连接':'继续');
  }else if(round){
    if(mode==='sim'&&phase==='fight'&&!drag)force=clamp(force+dt*(pressed?.48:-.31));
    if(mode==='ble')force=clamp(kg/limit);
    if(mode!=='ble'||phase!=='fight')round.tick(dt,force);
    if(phase!==round.phase){
      phase=round.phase;sound.cue(phase);
      if(phase==='catch'||phase==='escape')finish(phase);
    }
  }else if(replay){
    const result=replay.advance(dt);
    if(result.gap){
      const [a,b]=result.gap;
      pause('数据缺口',seconds(a-replay.start)+' – '+seconds(b-replay.start)+' 秒无样本。继续将跳到下一段，不补点。',true);
    }else{
      kg=result.row.kg;force=clamp(kg/limit);
      if(result.done)finish('complete');
    }
  }
  if(active()&&!paused)hud();
  sound.tick(phase==='fight'&&!paused?band(force):'');
  if(!paused){
    draw(dt,phase,round?.t||0,round?.progress||0,force,(...args)=>sound.cue(...args));
    lakeClock();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
