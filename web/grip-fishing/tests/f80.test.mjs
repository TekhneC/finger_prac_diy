import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fightMotion} from '../src/fight-motion.js';
import {Sound} from '../src/sound.js';
import {F80,prescription,roundBreak} from '../src/f80.js';
import {Fishing,targetAt,band} from '../src/game.js';
import {catchFish,rarity,title,species,displayLength,summarize} from '../src/catch.js';
import {Run,readReplay} from '../src/run.js';

const plan={hands:'R',sets:1,reps:3,curve:'fixed',right:300};
test('catch sizing preserves small fish length ratios even in portrait',()=>{
  for(const aspect of [.46,1,1.78]){
    const size=cm=>displayLength(cm,aspect);
    assert.ok(Math.abs(size(41.2)/size(29.2)-41.2/29.2)<1e-9);
    assert.ok(size(98)>size(75)&&size(75)>size(48));
    assert.ok(size(110)<1.76*aspect);
  }
});
test('whole catch uses accepted sample counts, includes short sets and caps rank above PB',()=>{
  const rows=[{fish:{kg:.28},count:10,inBand:0,meanN:60,peakN:75,severe:false},
    {fish:{kg:.79},count:90,inBand:90,meanN:240,peakN:250,severe:false}];
  const s=summarize(rows);
  assert.equal(s.totalKg,1.07);assert.equal(s.meanN,222);assert.equal(s.peakN,250);
  assert.equal(s.quality,.9);assert.equal(s.title.name,'静水控弦');
  rows[0].severe=true;
  assert.equal(summarize(rows).title.name,'张力娴熟');
  assert.equal(summarize([]).quality,null);assert.equal(summarize([]).title,null);
});
function feed(s,from,to,n){
  for(let t=from;t<to;t+=100)s.sample(t,n);
}
const example=Array.from({length:186},(_,i)=>[i*100,i<50?230:i<100?250:i<160?0:200]);
test('F80 Flutter fixture: include 18500 before confirmation, close with no extra rest',()=>{
  const s=new F80(plan);
  for(const [ms,n] of example){
    s.sample(ms,n);
    assert.equal(s.warning,ms===18500);
    if(ms===17500)assert.equal(s.lowSince,17500);
  }
  assert.equal(s.done,false);
  assert.ok(s.endSet(18500));
  assert.equal(s.status,'训练结束');assert.equal(s.completed,1);
  assert.deepEqual(s.records.map(r=>[r.startMs,r.durationMs,r.count,r.meanN,r.peakN,r.reason]),
    [[0,10000,100,240,250,'完成'],[16000,2500,26,200,200,'提前结束本组']]);
  assert.equal(s.warnings.length,1);
});
test('same CSV, varying render cadence, target, RNG: exact samples and identical F80',()=>{
  const data=readReplay(readFileSync(new URL('./F80-300N.csv',import.meta.url),'utf8'),true);
  const original=structuredClone(data);
  let expected;
  for(const step of [17,33,333,19000])for(const curve of ['fixed','wave']){
    const run=new Run({...plan,curve},'csv',data,0);
    for(let t=0;t<=18500+step;t+=step){run.pump(t);run.view(t)}
    assert.equal(run.task.now,18500);assert.ok(run.confirm(18500));
    const report=run.report();
    assert.deepEqual(report.samples.map(r=>[r[3]/1000,r[2]]),example);
    assert.deepEqual(report.records,expected??=report.records);
    assert.equal(report.game.catches.length,1);
    assert.ok(report.game.catches[0].fish.tier===0);
  }
  assert.deepEqual(data,original);
});
test('unweighted mean, duplicate timestamps, zero samples and manual boundary',()=>{
  const s=new F80(plan);
  for(const pair of [[0,50],[100,290],[100,450],[7000,170]])s.sample(...pair);
  s.endSet(10000);
  assert.deepEqual([s.records[0].meanN,s.records[0].peakN,s.completed],[170,290,1]);
  assert.equal(s.phase,'rest');
  s.advance(26000);
  assert.equal(s.records[1].meanN,null);assert.equal(s.records[1].peakN,null);
  assert.equal(s.gaps.length,1);
});
test('grace, equality at 70%, exactly 500 ms, 501 ms, interruption and release reset',()=>{
  const s=new F80(plan);
  feed(s,0,1600,0);s.sample(2000,200);s.sample(2500,200);
  assert.ok(s.warning);
  s.sample(2600,210);assert.equal(s.warning,false);
  feed(s,2700,3800,200);assert.ok(s.warning);
  s.sample(4201,0);assert.equal(s.warning,false);assert.equal(s.releaseSince,null);
  s.sample(4701,0);s.sample(5201,0);assert.equal(s.releaseSince,5201);
  s.interrupt('中断');assert.equal(s.releaseSince,null);
  feed(s,5300,7000,0);s.sample(7000,11);assert.equal(s.releaseSince,null);
  feed(s,7100,9100,10);assert.equal(s.done,false);
  s.sample(9100,10);assert.ok(s.done);
});
test('relax for 2 s after warning with calibrated threshold: one small fish, no escape',()=>{
  const g=new Fishing({...plan,release:17});
  feed(g,0,10000,240);feed(g,10000,16000,0);feed(g,16000,18600,200);
  feed(g,18600,20600,17);assert.ok(!g.session.done);
  g.sample(20600,17);
  assert.equal(g.session.records[1].durationMs,4600);
  assert.equal(g.session.groups[0].trigger,'放松收竿');
  assert.equal(g.catches[0].fish.tier,0);assert.equal(g.catches.length,1);
});
test('3 s with no start after rest keeps the last completed rep, never counts an imaginary rep',()=>{
  const g=new Fishing(plan);
  feed(g,0,10000,240);const d=g.distance;
  feed(g,10000,19000,0);
  assert.equal(g.session.done,false);assert.equal(g.distance,d);
  g.sample(19000,0);
  assert.equal(g.session.records.length,1);
  assert.equal(g.catches[0].quality,1);assert.equal(g.catches[0].meanN,240);
  assert.equal(g.session.groups[0].trigger,'次间休后未起拉');
  const started=new F80(plan);
  feed(started,0,10000,240);feed(started,10000,16500,0);
  started.sample(16500,11);feed(started,16600,19100,0);assert.ok(!started.done);
});
test('per-hand recovery clock, final duration and no catch on quit',()=>{
  const s=new F80();
  assert.equal(s.target.pbN,300);s.advance(186000);assert.equal(s.remaining,15000);
  s.advance(201000);assert.equal(s.target.pbN,250);assert.equal(s.hand,'L');
  s.advance(387000);assert.equal(s.remaining,279000);
  s.advance(666000);assert.equal(s.hand,'R');assert.equal(s.set,2);
  s.advance(1800000);assert.equal(s.now,1719000);assert.equal(s.completed,72);
  const game=new Fishing({...plan,sets:2,reps:1});
  feed(game,0,10100,240);assert.equal(game.session.remaining,480000);
  assert.equal(game.view().state,'land');game.sample(13000,0);assert.equal(game.view().state,'catch');
  game.sample(20000,0);assert.equal(game.view().state,'recovery');
  game.sample(490000,240);assert.equal(game.view().state,'fight');
  game.session.quit(491000);assert.equal(game.catches.length,1);
});
test('simulation is fixed step, overload gives no advantage, free mode is secondary only',()=>{
  const options={...plan,reps:1,kind:'free'};
  const trial=(ratio,step)=>{
    const run=new Run(options,'sim',null,0);
    assert.equal(run.view(0).state,'warmup');
    run.sim=ratio;
    for(let ms=0;ms<10000;ms+=step)run.pump(ms+run.origin,false,true);
    run.pump(10000+run.origin,false,true);
    assert.equal(run.report().countsTowardPlan,false);
    assert.equal(run.report().dataRole,'二级参考数据');
    assert.equal(run.task.records[0].count,500);
    return run.game;
  };
  const good=trial(.8,20),over=trial(1,510);
  assert.ok(good.distance>over.distance);
  assert.deepEqual(good.session.records,trial(.8,217).session.records);
  assert.equal(over.catches.length,1);
});
test('weight tiers, morph odds, silhouettes, glow and ranks are independent of base scores',()=>{
  const dice={species:0,mass:0,size:1,condition:.7,morph:.5};
  const limits={rainbow:[[.25,.6],[.7,2.2],[2.3,4.5]],brook:[[.15,.35],[.4,1.1],[1.2,2.2]],lake:[[.8,1.8],[2,5.5],[6,9.5]]};
  for(const [id,p] of [['rainbow',0],['brook',.7],['lake',.95]]){
    assert.deepEqual(species[id].weights,limits[id]);
    for(const tier of [0,1,2]){
      for(const mass of [0,1]){
        const f=catchFish(tier?1:.5,.93,{...dice,species:p,mass,size:tier===2?0:1});
        if(tier===0)assert.notEqual(f.id,'lake');else assert.equal(f.id,id);
        assert.equal(f.tier,tier);
        assert.equal(f.kg,limits[f.id][tier][mass]);
        assert.equal(f.glow.intensity,[.62,.76,.92][tier]);
        assert.ok(f.cm>0&&f.beat>0&&f.splash>0);
      }
    }
    const rare=catchFish(1,1,{...dice,species:p,morph:0});
    assert.equal(rare.glow.intensity,{rainbow:1.25,brook:1.15,lake:1.2}[id]);
  }
  for(let i=0;i<2000;i++){
    const f=catchFish(i/2000,Math.random());
    assert.ok(['rainbow','brook'].includes(f.id)&&f.tier===0&&f.glow.intensity>0);
  }
  for(const species of [0,.75]){
    const small=catchFish(.5,.5,{...dice,species,morph:0});
    assert.ok(small.rare&&small.tier===0&&small.glow.intensity>1);
  }
  assert.equal(rarity(1,0),.05);assert.equal(rarity(1,.8),.18);assert.ok(Math.abs(rarity(1,1)-.25)<1e-12);
  assert.equal(title(0,false).name,'稳步完成');assert.equal(title(.6,false).name,'张力娴熟');
  assert.equal(title(.8,true).name,'张力娴熟');assert.equal(title(.8,false).name,'静水控弦');
});
test('wave and four control zones do not alter 80% reference',()=>{
  assert.deepEqual([0,5000,10000].map(t=>targetAt(t,'wave')),[.8,.78,.81]);
  for(let t=0;t<=10000;t+=10){
    const f=targetAt(t,'wave');assert.ok(f>=.75&&f<=.85);
    assert.equal(targetAt(t,'fixed'),.8);
  }
  assert.deepEqual([.699,.7,.75,.85,.851].map(f=>band(f)),['drop','low','good','good','high']);
  assert.throws(()=>prescription({release:210}));
});

test('BLE device clock survives batching, a paused gap and a device clock restart',()=>{
  function capture(batch){
    const run=new Run(plan,'ble',null,100);
    const origin=run.origin;
    for(const [ms,n] of example){
      if(ms===11000){
        run.suspend(origin+10900,'暂停');
        run.resume(origin+40900);
        run.input({us:0,kg:0},origin+40900);
      }
      const us=ms<11000?17000+ms*1000:(ms-11000)*1000+99999;
      run.input({us,kg:n/9.80665},origin+Math.ceil(ms/batch)*batch+(ms>=11000?30000:0));
    }
    assert.ok(run.confirm(origin+48500));
    return run.report();
  }
  const a=capture(100),b=capture(500);
  assert.deepEqual(a.records,b.records);
  assert.equal(a.samples[110][0],0);
  assert.equal(a.samples[111][0],99999);
  assert.equal(a.samples[111][3],11000000);
  assert.equal(a.samples[110][3],10900001);
  assert.equal(a.samples[110][4],2);
  assert.equal(a.records[0].durationMs,10000);
  assert.equal(a.records[1].durationMs,2500);
  assert.equal(a.warnings[0].ms,18500);
  assert.equal(a.gaps.length,1);
  assert.equal(a.countsTowardPlan,true);
});

test('audio cues respect grace, release priority, wave preview and the two rest beats',()=>{
  const sound=new Sound(),signals=[];
  let disconnected=0;
  sound.ctx={currentTime:0,createGain:()=>({connect(){},disconnect(){disconnected++}})};
  sound.signal=(...args)=>signals.push(args);
  const s=new F80({...plan,curve:'wave'});
  function tick(ms,n,zone='drop'){
    signals.length=0;
    sound.ctx.currentTime=ms/1000;
    s.sample(ms,n);sound.instruct(s,zone);
    return signals.map(a=>a[0]);
  }
  tick(0,0);
  assert.deepEqual(tick(1400,0),[]);
  tick(1500,5);tick(2000,5);
  assert.deepEqual(tick(2500,5),[164,164,554]);
  tick(3000,5);
  assert.deepEqual(tick(3500,5),[440]);
  tick(4000,240,'good');
  assert.ok(tick(4500,240,'good').includes(350));
  assert.ok(!tick(4600,240,'good').includes(350));
  assert.deepEqual(tick(10000,0),[880,440]);
  assert.equal(disconnected,1);
  assert.deepEqual(tick(13990,0),[]);
  assert.deepEqual(tick(14000,0),[524]);
  assert.deepEqual(tick(14020,0),[]);
  assert.deepEqual(tick(15000,0),[660]);
});

test('short simulated sets have a 30 s recovery or a 15 s switch, with independent device and CSV defaults',()=>{
  const settings={...plan,sets:2,reps:1};
  const sim=new Run(settings,'sim',null,0);
  sim.game.advance(10000);
  assert.equal(sim.task.remaining,30000);
  sim.game.advance(39999);assert.equal(sim.task.phase,'recovery');
  sim.game.advance(40000);assert.equal(sim.task.phase,'fight');
  assert.equal(sim.task.set,2);
  const both=new Run({...settings,hands:'RL'},'sim',null,0);
  both.game.advance(10000);assert.equal(both.task.remaining,15000);
  both.game.advance(35000);assert.equal(both.task.remaining,15000);
  both.game.advance(50000);assert.equal(both.task.hand,'R');
  for(const mode of ['ble','csv']){
    const standard=new Run(settings,mode,[],0);
    standard.game.advance(10000);
    assert.equal(standard.task.remaining,480000);
  }
  const free=new Run({...settings,kind:'free'},'ble',null,0);
  assert.equal(free.task.plan.recoveryMs,30000);
  assert.equal(free.role,'二级参考数据');
  const custom=new Run({...settings,recovery:'15'},'ble',null,0);
  custom.game.advance(10000);
  assert.equal(custom.task.remaining,15000);
  assert.equal(custom.role,'自定义间歇');
  assert.equal(custom.report().countsTowardPlan,false);
  assert.equal(new Run({...settings,recovery:'480'},'sim',null,0).task.plan.recoveryMs,480000);
  assert.throws(()=>prescription({recoveryMs:12000}));
});

test('break preview matches the live clock for full single and alternating sets',()=>{
  for(const hands of ['R','L','RL','LR'])for(const reps of [1,3,12,24]){
    for(const recoveryMs of [15000,30000,60000,120000,480000]){
      const s=new F80({hands,reps,recoveryMs,sets:2});
      while(s.groups.length<hands.length)s.advance(s.end);
      assert.equal(roundBreak(hands,reps,recoveryMs),s.remaining);
    }
  }
  assert.equal(roundBreak('RL',3,480000),423000);
  assert.equal(roundBreak('RL',3,30000),15000);
});

test('same fish, same distance and continuous path through both rest boundaries',()=>{
  const g=new Fishing(plan);
  const track=()=>{
    const v=g.view();
    return fightMotion(v.state,v.time,v.progress,14-6.1*v.progress,1,v);
  };
  const first=g.fish;
  assert.ok(track().strike);
  for(const start of [0,16000]){
    feed(g,start,start+10000,240);
    g.advance(start+9999);
    const before=track(),d=g.distance;
    g.sample(start+10000,0);
    const release=track();
    assert.equal(release.coast,1);
    for(let t=0;t<=7;t+=.05){
      const rest=t<6;
      const path=fightMotion(rest?'rest':'fight',rest?t:t-6,d,12,1,
        {rep:g.session.rep+(rest?0:1),reps:3});
      assert.ok(path.submerge<.06);
      assert.ok(!path.airborne&&!path.strike);
    }
    feed(g,start+10100,start+16000,0);
    g.advance(start+15999);
    const held=track();
    g.sample(start+16000,0);
    const next=track();
    assert.equal(next.strike,false);
    assert.equal(next.coast,1);
    assert.equal(g.distance,d);
    assert.equal(g.view().fish,first);
    for(const [a,b] of [[before,release],[held,next]]){
      for(const k of ['side','depth','submerge','roll']){
        assert.ok(Math.abs(a[k]-b[k])<.002,k);
      }
      assert.ok(Math.cos(a.yaw-b.yaw)>.9999);
    }
  }
});
