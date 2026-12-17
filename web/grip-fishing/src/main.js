import {BleTiming} from './ble-timing.js';
import {timeText,phaseName,windName,weatherPresets} from './environment.js';
import {world} from './scene.js';
import {createMountains} from './mountains.js';
import {Sound} from './sound.js';
import {clamp,displayMs} from './game.js';
import {Run,readReplay,recoveryFor} from './run.js';
import {prescription,handName,standardRecovery,quickRecovery,roundBreak} from './f80.js';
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
let mode='sim',phase='home',run=null,replay=null,custom,filename='',paused=false,trainingCSV=false;
let options={kind:'plan',hands:'RL',sets:3,reps:12,recovery:'auto',right:300,left:250,release:10,curve:'wave'};
let lastRun=null;
let force=0,pressed=false,drag=false,kg=0,limit=0,prev=performance.now();
let lastPacket=-Infinity,deviceUS=null,resuming=false,connecting=false,page='';
const seconds=us=>(us/1e6).toFixed(2);
const isReplay=()=>mode==='csv'&&!trainingCSV||mode==='demo';
const active=()=>!!(run||replay);
const packetTimeout=750;
const silence=ms=>'网页已有 '+Math.round(ms)+' ms 未收到新数据';
const fresh=()=>mvp.ready&&performance.now()-lastPacket<packetTimeout;
const goodRange=()=>Number.isFinite(+$('scale').value)&&+$('scale').value>0;
import {Trace} from './trace.js';
const trace=new Trace();
const timing=new BleTiming();
const report=()=>timing.report()+' '+trace.summary();
let nextReport=0;
const mvp=new MVP(rows=>{
  const now=performance.now();
  trace.packet(rows,now);timing.add(rows,now);
  if(page==='device'&&now>=nextReport){
    label('bleStats',report());nextReport=now+1000;
  }
  const recording=run?.pendingBLE&&!paused;
  if(recording&&now-lastPacket>=packetTimeout)return lost('测量数据中断',silence(now-lastPacket));
  lastPacket=now;
  for(const sample of rows){
    if(recording&&deviceUS!=null&&(sample.us<=deviceUS||sample.us-deviceUS>gapUs)){
      const delta=sample.us-deviceUS;
      const detail=delta===0?'设备时间戳重复':delta<0?'设备时间戳倒退 '+(-delta)+' μs':'设备样本间隔 '+(delta/1000)+' ms（上限 250 ms）';
      return lost('测量数据中断',detail);
    }
    deviceUS=sample.us;kg=sample.kg;
    if(recording&&run.pendingBLE)run.input(sample,now);
  }
  if(recording)syncAudio();
},lost,{
  onDuplicate:rows=>{
    trace.duplicate(rows,performance.now());
    timing.duplicate();
  },
  onDiag:diag=>{
    trace.fwDiag(diag,performance.now());
    timing.fw(diag);
  }
});
function lost(msg,detail=''){
  trace.push('loss',performance.now());
  if(!mvp.ready)trace.stop();
  deviceUS=null;lastPacket=-Infinity;
  label('connection',msg);
  if(run?.pendingBLE){
    if(!paused)pause(msg,detail?'请先松手。'+detail+'。已停止收线，读数恢复后点「继续」。':'请先松手。已停止收线，恢复连接后确认继续。',true);
    else label('reason','请先松手。'+msg+'，恢复连接后确认继续。');
  }
}
function modal(id){
  for(const b of document.querySelectorAll('.diagnostics'))b.hidden=!trace.count||(id==='paused'&&mode!=='ble');
  page=id;
  for(const v of ['choose','guide','setup','device','paused'])hide(v,v!==id);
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
  trace.stop();
  lastPacket=-Infinity;
  try{await mvp.stop()}catch(e){label('connection',e.message)}
}
function select(next){
  if(next!=='ble'&&mvp.ready)disconnect();
  mode=next;force=0;icon('sources',modes[mode][1]);
  $('sources').querySelector('span').textContent=modes[mode][0];
  $('cast').querySelector('span').textContent=isReplay()?'开始回放':'开始抛竿';
  icon('cast',isReplay()?'file':'hook');
  updatePlan();
  closeDialog();
}
const firstPB=()=>options.hands[0]==='R'?'right':'left';
function durationText(ms){
  const min=Math.floor(ms/60000),sec=ms%60000/1000;
  return min?min+' 分钟'+(sec?' '+sec+' 秒':''):sec+' 秒';
}
function updatePlan(){
  const {kind,hands,sets,reps,curve}=options;
  const hand=hands.length===2?'双手':handName[hands];
  hide('settings',isReplay());
  const recovery=recoveryFor(options,mode);
  const custom=mode==='ble'&&recovery<standardRecovery;
  const type=kind==='free'?'纯玩游戏':custom?'自定义间歇':'F80';
  label('planLabel',type+'　'+hand+' · '+sets+' 组 × '+reps+' 次 · '+(curve==='fixed'?'恒定':'微幅起伏')+
    (sets>1?' · 同手休 '+durationText(recovery):''));
  if(mode==='sim')$('hint').innerHTML='按住 <kbd>空格</kbd> 加力，松开减力，或拖动标尺';
  if(mode==='ble')label('hint',handName[hands[0]]+'先拉 · PB '+options[firstPB()]+' N · 目标 '+(options[firstPB()]*.8).toFixed(1)+' N');
  if(mode==='demo'||mode==='csv')label('hint',(mode==='demo'?'demo.csv':filename)+(isReplay()?' · 自由测力回放，不计分':' · 按当前任务回放'));
}
function setupNote(){
  const kind=$('kind').value,free=kind==='free',hands=$('hands').value;
  $('right').disabled=!hands.includes('R');
  $('left').disabled=!hands.includes('L');
  const recovery=recoveryFor({kind,recovery:$('recovery').value},mode);
  label('autoRecovery','自动 · '+durationText(recoveryFor({kind},mode)));
  const note=free?'先轻松活动手指。仅作二级参考，不计入计划，不更新 PB。':
    mode==='ble'&&recovery<standardRecovery?'短于标准 F80 的 8 分钟，按自定义间歇记录，不计入计划。':
    '20 mm · 四指半扣。请按实际手别设置 PB，热身完成后开始。';
  const both=hands.length===2,reps=+$('reps').value;
  const more=+$('sets').value>1;
  const wait=more&&$('reps').validity.valid?roundBreak(hands,reps,recovery):0;
  let gap=both?'两手之间换手 15 秒。':'';
  if(wait)gap+=both?'双手各完成一组后，预计再等 '+durationText(wait)+'（含换手）。':
    '每组结束后休息 '+durationText(wait)+'。';
  label('planNote',note+' 发力 10 秒，次间休 6 秒。'+gap);
  hide('shortBreak',wait<=120000);
}
$('settings').onclick=()=>{
  for(const [k,v] of Object.entries(options))$(k).value=v;
  hide('previous',!lastRun?.records.length);
  setupNote();modal('setup');
};
$('hands').onchange=$('recovery').onchange=$('sets').oninput=$('reps').oninput=setupNote;
$('shortBreak').onclick=()=>{
  $('recovery').value=String(quickRecovery/1000);
  setupNote();
};
$('kind').onchange=()=>{
  const free=$('kind').value==='free';
  $('recovery').value='auto';
  $('sets').value=free?1:3;$('reps').value=free?3:12;$('hands').value=free?'R':'RL';
  setupNote();
};
$('setup').onsubmit=e=>{
  e.preventDefault();
  const next={};
  for(const k of Object.keys(options))next[k]=$(k).type==='number'?+$(k).value:$(k).value;
  try{prescription({...next,recoveryMs:recoveryFor(next,mode)})}catch(err){label('error',err.message);return}
  options=next;updatePlan();closeDialog();
};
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
let lastWeather;
function lakeClock(){
  if(lastWeather!==env.target){
    lastWeather=env.target;
    weatherControls();
  }
  const m=Math.floor(env.hour*60+1e-6)%1440;
  label('windLabel',env.target.rain?'小雨':env.target.cover>.84?'阴天':env.target.cover<.2?'晴朗':windName(env.wind));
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
function climate(settings){
  env.setAutomatic(false);
  env.setWeather(settings);
  weatherControls();
}
function weatherControls(){
  $('randomWeather').setAttribute('aria-pressed',String(env.automatic));
  for(const b of document.querySelectorAll('[data-condition],[data-climate]')){
    const preset=weatherPresets[b.dataset.condition||b.dataset.climate];
    b.setAttribute('aria-pressed',String(Object.keys(preset).every(k=>preset[k]===env.target[k])));
  }
  if(!dev)return;
  $('windPower').value=Math.round(env.target.wind*100);
  $('cloudCover').value=Math.round(env.target.cover*100);
  label('windValue',$('windPower').value+'%');label('cloudValue',$('cloudCover').value+'%');
}
env.setAutomatic(!dev);
$('randomWeather').onclick=()=>{
  sound.unlock();
  env.setAutomatic(!env.automatic,true);
  weatherControls();
};
$('weather').addEventListener('click',()=>sound.unlock());
for(const b of document.querySelectorAll('[data-condition]'))b.onclick=()=>climate(weatherPresets[b.dataset.condition]);
if(dev){
  hide('devTools',false);
  for(const b of document.querySelectorAll('[data-sky]'))b.onclick=()=>setLandscape(b.dataset.sky);
  $('pineToggle').onchange=e=>{showPines=e.target.checked;setLandscape(sky)};
  $('sway').oninput=e=>{
    draw.setSway(+e.target.value/100);
    label('swayValue',e.target.value+'%');
  };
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
    if(file.size>80e6)throw Error('请选择小于 80 MB 的 CSV');
    const training=$('asTraining').checked;
    custom=readReplay(await file.text(),training);trainingCSV=training;filename=file.name;select('csv');
  }catch(err){label('error',err.message)}
};
function openDevice(){
  modal('device');
  label('connection',fresh()?'实时预览中':'等待连接');
  $('scale').disabled=paused;
  $('scale').value=options[firstPB()];$('scale').oninput();
}
$('connect').onclick=async()=>{
  if(connecting)return;
  connecting=true;label('error','');label('connection','正在连接…');lastPacket=-Infinity;
  $('dismiss').disabled=true;
  try{
    timing.reset();label('bleStats','');nextReport=0;
    trace.start(performance.now());$('deviceTrace').hidden=false;await mvp.connect();
    label('connection','已连接，等待数据…');
  }catch(err){trace.stop();label('error',err.message);label('connection','未连接')}
  finally{connecting=false;$('dismiss').disabled=false}
};
$('tare').onclick=async()=>{
  try{await mvp.tare();label('connection','去皮指令已发送');}
  catch(err){label('error',err.message)}
};
$('scale').oninput=()=>{
  const n=+$('scale').value;
  label('range',goodRange()?handName[options.hands[0]]+'目标 '+(n*.8).toFixed(1)+' N，掉力线 '+(n*.7).toFixed(1)+' N。请按实际 PB 设置，双手参数可在训练设置中修改。':'请设置正数。');
};
$('useDevice').onclick=()=>{
  if(!fresh()||!goodRange())return;
  const next={...options,[firstPB()]:+$('scale').value};
  try{prescription(next)}catch(err){label('error',err.message);return}
  options=next;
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

// Sample up to each input edge before changing the simulated force.
window.addEventListener('keydown',e=>{
  if(dialog.open)return;
  if(e.code==='Enter'&&!e.repeat&&run?.task.warning){e.preventDefault();confirmSet();return}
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
    e.preventDefault();if(manual()&&!e.repeat){pump();pressed=true}
  }
});
window.addEventListener('keyup',e=>{if(e.code==='Space'){if(manual())pump();pressed=false}});
canvas.onpointerdown=e=>{sound.unlock();if(manual()){pump();canvas.setPointerCapture(e.pointerId);pressed=true}};
window.addEventListener('pointerup',()=>{if(manual())pump();pressed=drag=false});
window.addEventListener('pointercancel',()=>{pressed=drag=false});
function move(e){
  if(!drag||!manual())return;
  const rect=$('track').getBoundingClientRect();pump();run.sim=clamp((e.clientX-rect.left)/rect.width);
}
$('slider').onpointerdown=e=>{if(manual()){pump();$('slider').setPointerCapture(e.pointerId);drag=true;move(e)}};
$('slider').onpointermove=move;
window.addEventListener('blur',()=>{pressed=drag=false});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){pause();sound.ctx?.suspend()}else sound.ctx?.resume();
});
window.addEventListener('pagehide',()=>mvp.close());

function panels(name,canPause=name==='play'){
  if(document.body.classList.contains('review'))$('haul').replaceChildren();
  document.body.classList.remove('review');
  for(const id of ['welcome','play','result'])hide(id,id!==name);
  hide('pauseBtn',!canPause);document.body.classList.toggle('playing',name!=='welcome');
}
function begin(){
  sound.unlock();
  if(mode==='ble'&&!fresh()){resuming=true;openDevice();return}
  resuming=false;paused=pressed=drag=false;force=0;deviceUS=null;
  prev=performance.now();
  if(isReplay()){
    replay=new Replay(mode==='csv'?custom:parse(demoText));
    phase='replay';kg=replay.rows[0].kg;
    limit=Math.max(.01,replay.peak.kg);
  }else{
    run=new Run(options,mode,custom,prev);
    phase='';
  }
  panels('play');
  hide('zone',isReplay());hide('drop',isReplay());
  $('meter').classList.add('quiet');
  $('slider').style.cursor=mode==='sim'?'ew-resize':'default';
  label('countdown','');hide('status');hide('warning');
  pump();
}
$('cast').onclick=begin;$('again').onclick=begin;
function home(){
  if(mode==='ble')disconnect();
  sound.stopFeedback();
  document.body.classList.remove('minimal');
  closeDialog();phase='home';run=replay=null;paused=pressed=drag=resuming=false;force=0;
  panels('welcome');select(mode);
}
$('home').onclick=home;
function showHaul(game){
  const summary=game.summary,rows=game.catches;
  document.body.classList.add('review');
  hide('logbook',false);
  label('totalWeight',summary.totalKg.toFixed(2)+' kg');
  label('overallRank',summary.title?.name??'暂无数据');
  label('inBand',summary.quality==null?'—':Math.round(summary.quality*100)+'%');
  label('meanForce',newtons(summary.meanN));
  label('peakForce',newtons(summary.peakN));
  const haul=$('haul'),longest=Math.max(...rows.map(c=>c.fish.cm));
  haul.dataset.count=rows.length;
  const images=draw.portraits(rows);
  haul.replaceChildren(...rows.map(({group,fish,quality,count},i)=>{
    const item=$('entry').content.firstElementChild.cloneNode(true);
    const picture=images[i];
    picture.style.width=100*fish.cm/longest+'%';
    item.querySelector('.specimen').append(picture);
    item.querySelector('span').textContent=fish.morph&&!fish.morph.includes(fish.name)?fish.name+' · '+fish.morph:fish.morph||fish.name;
    item.querySelector('strong').textContent=fish.kg.toFixed(2)+' kg';
    item.classList.toggle('rare',fish.rare);
    item.querySelector('.fishStats').textContent=handName[group.hand]+'第 '+group.set+' 组 · '+
      fish.cm.toFixed(1)+' cm · 带内 '+(count?Math.round(quality*100)+'%':'—');
    return item;
  }));
  $('result').scrollTop=0;
}
function finish(){
  document.body.classList.remove('minimal');
  $('resultTrace').hidden=mode!=='ble'||!trace.count;
  phase='complete';panels('result');hide('plate');hide('final',false);
  hide('save',!run);hide('export',!run);
  label('again',isReplay()?'重新回放':'再抛一竿');
  if(replay){
    hide('logbook');
    label('outcome','峰值 '+replay.peak.kg.toFixed(2)+' kg');
    label('totals','首次峰值 '+seconds(replay.peak.us-replay.start)+' s  ·  '+replay.rows.length+' 个样本  ·  '+replay.gaps+' 处缺口');
  }else{
    const s=run.task;
    label('outcome',s.plan.kind==='free'?'垂钓结束':s.status);
    label('totals',run.role+' · 渔获 '+s.groups.length+' 尾 · 完整发力 '+s.completed+' / '+s.plan.sets*s.plan.hands.length*s.plan.reps+' 次');
    showHaul(run.game);
    label('export',s.plan.kind==='free'?'二级参考记录 JSON':'训练记录 JSON');
  }
  if(run)lastRun=run;
  run=replay=null;force=0;pressed=drag=false;
  sound.stopFeedback();
}
function pause(title='已暂停',reason='放松双手，准备好后再继续。',alert=false){
  if(!active()||paused)return;
  label('pauseStats',mode==='ble'?report():'');
  const now=performance.now();
  if(mode==='sim')run?.pump(now,pressed,drag);
  run?.suspend(now,title);
  paused=true;pressed=drag=false;label('pauseTitle',title);label('reason',reason);
  hide('log',!run?.records.length);hide('journal',!run?.records.length);
  hide('endSet',!run?.task.canEnd||!run.records.length||alert);
  hide('resume',!!run?.eof);
  modal('paused');sound.stopFeedback();if(alert)sound.cue('lost');
}
function resume(){
  if(run?.pendingBLE&&!fresh()){openDevice();return}
  if(run?.eof)return;
  paused=false;closeDialog();prev=performance.now();
  run?.resume(prev);deviceUS=null;
}
function confirmSet(){
  if(!run)return;
  if(!paused)pump();
  if(!run.confirm(paused?run.frozen:performance.now()))return;
  if(paused){
    if(run.eof){
      hide('endSet');label('reason','本组已结束。文件没有后续样本，可导出记录。');return;
    }
    resume();
  }
  syncAudio();
}
$('endSet').onclick=$('warning').onclick=confirmSet;
$('resume').onclick=resume;$('pauseBtn').onclick=()=>pause();
$('quit').onclick=()=>{
  if(run&&!run.task.done){
    run.task.quit();
    // Retain the interrupted session for export from the next setup screen.
    lastRun=run;
  }
  home();
};
for(const button of document.querySelectorAll('.diagnostics')){
  button.onclick=()=>saveFile(trace.csv(),'GripFishing-diagnostics-');
}
function download(){
  const record=run??lastRun;
  if(record.task.plan.kind==='free'){
    const data=['t_us,force_kg,data_role',...record.records.map(r=>r.us+','+r.kg+',二级参考数据')];
    saveFile(data.join('\n'),'GripFishing-FreePlay-');
  }else saveFile(csv(record.records),'GripFishing-'+record.source+'-');
}
function saveFile(data,prefix,json=false){
  const type=json?'application/json':'text/csv;charset=utf-8';
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement('a');a.download=prefix+Date.now()+(json?'.json':'.csv');a.href=url;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
$('save').onclick=$('log').onclick=download;
$('previous').onclick=$('journal').onclick=$('export').onclick=()=>{
  const record=run??lastRun;
  saveFile(JSON.stringify(record.report()),'GripFishing-'+record.role+'-',true);
};
function manual(){return !paused&&mode==='sim'&&run?.task.phase==='fight'&&performance.now()>=run.origin}
const pad=n=>String(n).padStart(2,'0');
const newtons=n=>n==null?'—':Math.round(n)+' N';
function plate({fish,title,group,quality,meanN,peakN}){
  panels('result',true);hide('final');hide('plate',false);
  $('plate').classList.remove('fading');
  label('resultTag',fish.morph);
  label('resultTitle',fish.name);
  label('size',fish.kg.toFixed(2)+' kg　'+fish.cm.toFixed(1)+' cm');
  $('rank').dataset.mark=title.mark;label('rank',title.name);
  label('summary',group.completed+' / '+run.task.plan.reps+' 次　均值 '+newtons(meanN)+
    '　峰值 '+newtons(peakN)+'　带内 '+Math.round(quality*100)+'%');
}
function transition(v){
  if(phase===v.state)return;
  phase=v.state;
  if(phase==='complete'){finish();return}
  if(phase==='catch'){
    document.body.classList.remove('minimal');
    plate(v.award);sound.award(v.fish);return;
  }
  if(phase==='cast')sound.cue('cast');
  panels('play');
}
function hud(v){
  const s=run?.task;
  if(phase==='catch'){
    $('plate').classList.toggle('fading',v.time*1000>=displayMs-620);
    return;
  }
  const fight=phase==='fight',meter=fight||!!replay;
  const rest=phase==='rest'||phase==='recovery';
  $('meter').classList.toggle('quiet',!meter);
  hide('status',meter||rest);
  $('status').classList.toggle('release',phase==='land');
  let counter='';
  if(rest){
    const swap=phase==='recovery'&&s.plan.hands.length===2&&s.remaining<=s.plan.switchMs;
    const action=swap?'换 手 · '+handName[s.nextHand]:phase==='recovery'?'组 间 休 息':'休 息';
    const sec=Math.ceil(s.remaining/1000);
    counter=action+' · '+(sec>=60?pad(Math.floor(sec/60))+':'+pad(sec%60):pad(sec)+' s');
  }
  label('countdown',counter);
  if(meter){
    const warn=fight&&s.warning;
    $('meter').classList.toggle('alert',warn);
    hide('warning',!warn);
    if(fight){
      const target=run.game.target;
      $('zone').style.left=(target-.05)*100+'%';$('zone').style.width='10%';
      label('amount',newtons(run.lastN));
      label('progress',(Math.ceil(s.remaining/100)/10).toFixed(1).padStart(4,'0')+' s · '+pad(s.rep)+' / '+pad(s.plan.reps));
      label('feedback',v.zone==='high'?'减小拉力':v.zone==='low'?'加一点力':'');
    }else{
      label('amount',kg.toFixed(2)+' kg');label('feedback','自由测力 · 回放');
      label('progress',seconds(replay.time-replay.start)+' / '+seconds(replay.end-replay.start)+' s');
    }
    $('needle').style.left=clamp(v.force)*100+'%';
  }else if(!rest){
    const next=s.phase==='recovery'&&phase!=='land';
    const hand=next?s.nextHand:s.hand;
    const set=next?1+Math.floor(s.groups.length/s.plan.hands.length):s.set;
    const tag=handName[hand]+' · 第 '+set+' / '+s.plan.sets+' 组';
    const warm=phase==='warmup',land=phase==='land';
    label('phase',warm?'纯玩游戏 · 二级参考数据':tag);
    label('message',warm?'轻松活动手指':land?'松手休息':phase==='cast'?'抛竿':'等待咬钩');
    label('prompt',warm?Math.ceil(v.time)+' s 后抛竿 · 不计入训练计划':land?'正在自动起鱼':
      '起手目标 '+newtons(s.plan.targets[hand].targetN)+' · 听到提示再发力');
  }
}
function syncAudio(){
  if(!run||paused||performance.now()<run.origin)return;
  sound.instruct(run.task,run.game.zone);
}
function pump(){
  if(paused||!run)return;
  const start=run.task.start;
  run.pump(performance.now(),pressed,drag);
  if(start!==run.task.start||run.task.phase!=='fight')pressed=drag=false;
  syncAudio();
  if(run.eof)pause('样本已读完',run.task.canEnd?'可按最后样本时刻确认提前结束本组。':'任务尚未完成。已保留全部样本，可导出记录。');
}
setInterval(pump,20);
function frame(now){
  trace.frame(performance.now());
  const dt=clamp((now-prev)/1000,0,.25);prev=now;
  if(page==='device'){
    label('live',fresh()?kg.toFixed(2)+' kg':'— kg');
    if(fresh()&&$('connection').textContent==='已连接，等待数据…')label('connection','已连接 · 实时预览');
    $('connect').disabled=connecting;$('tare').disabled=!fresh();$('useDevice').disabled=!fresh()||!goodRange();
  }
  if(run?.pendingBLE&&!paused&&!fresh())lost('测量数据中断',silence(performance.now()-lastPacket));
  if(paused){
    label('resume',run?.pendingBLE&&!fresh()?'重新连接':'继续');
  }else if(replay){
    const result=replay.advance(dt);
    if(result.gap){
      const [a,b]=result.gap;
      pause('数据缺口',seconds(a-replay.start)+' – '+seconds(b-replay.start)+' 秒无样本。继续将跳到下一段，不补点。',true);
    }else{
      kg=result.row.kg;force=clamp(kg/limit);
      if(result.done)finish();
    }
  }
  sound.tick(sky==='original'?0:env.rain);
  if(!paused){
    const v=run?run.view(performance.now()):{state:phase,time:0,progress:0,force};
    transition(v);
    if(active())hud(v);
    draw(dt,phase,v.time,v.progress,clamp(v.force),(...args)=>sound.cue(...args),v);
    lakeClock();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
