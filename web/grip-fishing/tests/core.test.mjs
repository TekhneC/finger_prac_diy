import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {packet,diagPacket,parse,csv,Replay} from '../src/input.js';
import {castDuration} from '../src/game.js';
import {castMotion,castPosition} from '../src/cast.js';
import {Vector3} from 'three';
import {Environment,lighting,localHour,timeText,weatherPresets} from '../src/environment.js';
const data=parse(fs.readFileSync(new URL('../../../docs/planning/demo.csv',import.meta.url),'utf8'));
test('automatic weather rotates without repeats and manual weather stays fixed',()=>{
  const env=new Environment({clock:()=>12,seed:37});
  env.setAutomatic(true);
  for(let i=0;i<12;i++){
    const prev=env.target,delay=env.weatherDue-env.elapsed;
    assert.ok(delay>=45&&delay<=90);
    env.update(delay-.1);assert.equal(env.target,prev);
    env.update(.11);assert.notDeepEqual(env.target,prev);
  }
  env.setAutomatic(false);env.setWeather(weatherPresets.rain);
  env.update(200);assert.equal(env.target.rain,1);
  env.setAutomatic(true,true);env.update(.01);assert.equal(env.target.rain,0);
});
test('cast meets release velocity and reaches the float mark with the leader extended',()=>{
  const rest=new Vector3(.071,1.45,-.88);
  for(const width of [.31,1]){
    const mark=new Vector3(-1.078*width,.01,-14);
    const at=t=>castPosition(new Vector3(),t,rest,mark);
    assert.ok(at(0).distanceTo(rest)<1e-8);
    assert.ok(at(castDuration).distanceTo(mark)<1e-8);
    const dt=1e-6;
    for(const t of [.2,.425]){
      const incoming=at(t).sub(at(t-dt)).divideScalar(dt);
      const outgoing=at(t+dt).sub(at(t)).divideScalar(dt);
      assert.ok(incoming.distanceTo(outgoing)<.001);
    }
    assert.ok(at(.55).y>at(.425).y);
    assert.ok(at(.55).z<at(.425).z);
  }
  assert.ok(castMotion(.4).pitch<castMotion(.4).trail);
  assert.ok(castMotion(castDuration).length>castMotion(0).length);
});
test('rain waits for cloud cover, survives time changes and fades to zero on reversal',()=>{
  const env=new Environment({clock:()=>12,seed:37});
  assert.equal(env.rain,0);
  env.setWeather(weatherPresets.rain);
  env.update(1);assert.equal(env.rain,0);
  for(let i=0;i<210;i++)env.update(1/60);
  const value=env.rain;
  assert.ok(value>0&&value<1);
  env.setTime('manual',22,0);env.update(0);assert.equal(env.rain,value);
  env.setWeather(weatherPresets.overcast);env.update(.01);
  assert.ok(env.rain<value&&env.rain>value*.97);
  env.setWeather(weatherPresets.rain);env.update(.1);assert.ok(env.rain>value*.97);
  env.setWeather(weatherPresets.breeze);env.update(5);assert.equal(env.rain,0);
  assert.throws(()=>env.setWeather({rain:NaN}));
});
test('crosswind changes sign smoothly, still air stops drift, and the grip dries after rain',()=>{
  const env=new Environment({clock:()=>12,seed:37});
  const step=n=>{for(let i=0;i<n;i++)env.update(1/60)};
  assert.equal(env.wetness,0);
  env.setWeather(weatherPresets.rain);
  const speeds=[];
  for(let i=0;i<32;i++){step(60);speeds.push(env.crosswind)}
  assert.ok(Math.min(...speeds)<-.7&&Math.max(...speeds)>.7);
  assert.ok(env.wetness>.99);
  env.setWeather({direction:-1});step(300);
  assert.ok(env.crosswind<-.9);
  env.setWeather({direction:1});step(1);
  assert.ok(env.crosswind<0);
  step(300);assert.ok(env.crosswind>.9);
  env.setWeather({wind:0});step(1500);
  assert.ok(Math.abs(env.crosswind)<.00001&&env.rain>.99);
  const before=env.windDistance;
  env.update(0);assert.equal(env.windDistance,before);
  step(60);assert.ok(Math.abs(env.windDistance-before)<.00001);
  env.setWeather(weatherPresets.overcast);step(300);
  assert.equal(env.rain,0);assert.ok(env.wetness>.35&&env.wetness<.7);
  step(2400);assert.equal(env.wetness,0);
});
test('replay reproduces timestamps, samples and gap independent of render rate',()=>{
  for(const fps of [12,30,60,144]){
    const replay=new Replay(data);let last;
    assert.equal(data.length,6186);
    assert.deepEqual(replay.peak,{kg:8,us:3000000});
    do{
      last=replay.advance(1/fps);
      if(last.gap)assert.deepEqual(last.gap,[14995313,16003125]);
    }while(!last.done);
    assert.equal(replay.gaps,1);assert.equal(last.row.us,29995313);
  }
  assert.deepEqual(parse(csv(data)),data);
});
test('malformed CSV and duplicate timestamps fail visibly',()=>{
  for(const s of ['foo','t_us,force_kg\n1,1\n1,1','t_us,force_kg\n1,\n2,3'])assert.throws(()=>parse(s));
});
test('MVP notification holds variable sample counts and decodes optional 0x7F telemetry',()=>{
  const v=new DataView(new ArrayBuffer(18));v.setUint8(0,1);v.setUint8(1,16);
  v.setFloat32(2,1.5,true);v.setUint32(6,99,true);
  v.setFloat32(10,7.25,true);v.setUint32(14,3999999999,true);
  assert.deepEqual(packet(v),[{kg:1.5,us:99},{kg:7.25,us:3999999999}]);
  v.setUint8(1,24);assert.throws(()=>packet(v));v.setUint8(0,0);assert.deepEqual(packet(v),[]);

  // 6-sample standard Tindeq packet (50 bytes)
  const v6=new DataView(new ArrayBuffer(2+6*8));v6.setUint8(0,1);v6.setUint8(1,48);
  for(let i=0;i<6;i++){v6.setFloat32(2+i*8,2.5+i,true);v6.setUint32(6+i*8,1000+i*4882,true)}
  const r6=packet(v6);
  assert.equal(r6.length,6);assert.equal(r6[0].kg,2.5);assert.equal(r6[5].us,1000+5*4882);

  // Opt-in 0x7F diagnostic telemetry packet (20 bytes)
  const d=new DataView(new ArrayBuffer(20));d.setUint8(0,0x7f);d.setUint8(1,18);
  d.setUint32(2,340,true);d.setUint32(6,2040,true);d.setUint32(10,339,true);
  d.setUint16(14,1,true);d.setUint16(16,2,true);d.setUint16(18,12,true);
  assert.deepEqual(packet(d),[]);
  assert.deepEqual(diagPacket(d),{pktSeq:340,samplesTotal:2040,txConfOk:339,txErr:1,congest:2,connIntMs:15});
});
test('local time, midnight, manual stops and a complete day use independent clocks',()=>{
  let wall=localHour(new Date(2026,2,1,23,45));
  const env=new Environment({clock:()=>wall,seed:37});
  assert.equal(timeText(env.hour),'23:45');
  env.setTime('manual',.25,2);
  env.update(1);assert.equal(timeText(env.hour),'00:00');
  env.update(2);assert.equal(timeText(env.hour),'00:15');
  wall=7.25;env.update(1);assert.equal(timeText(env.hour),'00:15');
  env.setTime('local');env.update(3);assert.equal(timeText(env.hour),'07:15');
  wall=7.50;env.update(.1);assert.equal(timeText(env.hour),'07:30');
  env.setTime('cycle');
  for(let i=0;i<900;i++)env.update(1/60);
 assert.equal(timeText(env.hour),'13:30');
  for(let i=0;i<2700;i++)env.update(1/60);
  assert.equal(timeText(env.hour),'07:30');
  assert.equal(lighting(0).moonPower,1);
  assert.equal(lighting(12).sunPower,1);
  assert.ok(lighting(7).sun[0]<lighting(17).sun[0]);
});
test('the western ridge progressively hides the disk before the sky turns dark',()=>{
  assert.equal(lighting(6.5).dusk,0);
  assert.equal(lighting(12).sunView,1);
  const sunset=lighting(17+24/60);
  assert.ok(sunset.sunView>.4&&sunset.sunView<.65);
  assert.equal(sunset.dusk,1);
  const hidden=lighting(17+33/60);
  assert.equal(hidden.sunView,0);
  assert.ok(hidden.sunPower>.95&&hidden.day>.8);
  let previous=lighting(17.25).sunView;
  for(let second=1;second<=45*60;second+=5){
    const {sunView}=lighting(17.25+second/3600);
    assert.ok(sunView>=0&&sunView<=1&&Math.abs(previous-sunView)<.02);
    if(second>=18*60)assert.equal(sunView,0);
    previous=sunView;
  }
  assert.equal(lighting(22).moonView,1);
  const moonset=lighting(5.45);
  assert.ok(moonset.moonView>0&&moonset.moonView<.5);
});
test('wind changes are continuous, random per seed and independent of time presets',()=>{
  const a=new Environment({clock:()=>12,seed:37}),b=new Environment({clock:()=>12,seed:13});
  assert.notEqual(a.breeze,b.breeze);
  a.update(100);
  const t=a.travel,initial=a.breeze;
  a.setTime('manual',22,0);a.setWeather(weatherPresets.overcast);a.update(0);
  assert.equal(a.travel,t);assert.equal(a.breeze,initial);
  a.update(1/60);
  assert.ok(a.travel>t&&a.travel<t+.03&&a.wind>1&&a.wind<1.01&&a.cover<.41);
  a.update(25);assert.ok(a.cover>.90&&a.wind>1.39);
  a.setWeather({wind:0});a.update(25);
  const calm=a.travel;a.update(1);
  assert.ok(a.breeze<.00001&&a.travel-calm<.00001);
});

import {Trace} from '../src/trace.js';
test('400 ms browser stall with continuous device samples, context and reconnect',()=>{
  const t=new Trace();
  t.start(0);
  t.packet([{us:0},{us:4900}],3000);
  t.frame(3000);
  t.frame(3400);
  t.packet([{us:9800},{us:14700}],3400);
  t.tasks([{startTime:3001,duration:380}]);
  t.packet([{us:19600}],3410);
  t.start(3500);
  t.packet([{us:50}],3550);
  const rows=t.csv().split('\r\n').slice(1).map(s=>s.split(','));
  assert.equal(t.events,3);
  assert.equal(t.peak,400);
  assert.deepEqual(rows.filter(r=>r[1]==='packet').map(r=>[r[3],r[6],r[11]]),
    [['','','1'],['400','4900','1'],['10','4900','1'],['','','0']]);
  t.stop();
});
