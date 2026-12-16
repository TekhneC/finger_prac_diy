import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {packet,parse,csv,Replay} from '../src/input.js';
import {band,Round} from '../src/game.js';
import {Environment,lighting,localHour,timeText,weatherPresets} from '../src/environment.js';
const data=parse(fs.readFileSync(new URL('../../../docs/planning/demo.csv',import.meta.url),'utf8'));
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
test('MVP notification holds two samples and skips other opcodes',()=>{
  const v=new DataView(new ArrayBuffer(18));v.setUint8(0,1);v.setUint8(1,16);
  v.setFloat32(2,1.5,true);v.setUint32(6,99,true);
  v.setFloat32(10,7.25,true);v.setUint32(14,3999999999,true);
  assert.deepEqual(packet(v),[{kg:1.5,us:99},{kg:7.25,us:3999999999}]);
  v.setUint8(1,24);assert.throws(()=>packet(v));v.setUint8(0,0);assert.deepEqual(packet(v),[]);
});
test('demo never rewards excess tension, times out and automatically lands',()=>{
  assert.equal(band(.38),'good');assert.equal(band(.68),'good');
  for(const force of [0,.38,.51,.68,1]){
    const r=new Round();
    for(let i=0;i<60*53;i++)r.tick(1/60,force);
    assert.equal(r.phase,force===0||force===1?'escape':'catch');
    assert.equal(r.progress,r.phase==='escape'?0:1);
  }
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
  const round=new Round();
  for(let i=0;i<900;i++){env.update(1/60);round.tick(1/60,.50)}
  assert.equal(round.phase,'land');assert.equal(timeText(env.hour),'13:30');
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

import {intervalRules, targetAt, evaluatePull, oneSidedFeedback} from '../src/interval.js';
const cases = JSON.parse(fs.readFileSync(new URL('../../../shared/replays/interval_v01.json',import.meta.url)));
for (const fixture of cases) test(fixture.name, () => {
  const {id, mvcN, samples, endMs, expected} = fixture;
  const rules = intervalRules(id);
  assert.equal(rules.version, '0.1');
  assert.equal(targetAt(rules, mvcN, rules.pullMs), null);
  const valid = expected.inBandMs + expected.aboveMs + expected.belowMs;
  assert.deepEqual(evaluatePull(rules, mvcN, samples, 0, endMs),
    {...expected, inBandRatio: valid ? expected.inBandMs / valid : null});
});

test('one-sided limits only evaluate the configured side', () => {
  assert.deepEqual(oneSidedFeedback('short', 200, 170), {lowerN:170, met:true});
  assert.equal(oneSidedFeedback('short', 200, 300).met, true);
  assert.deepEqual(oneSidedFeedback('light', 200, 100), {referenceN:80, upperN:100, overLimit:false});
  assert.equal(oneSidedFeedback('light', 200, 101).overLimit, true);
  assert.equal(oneSidedFeedback('light', 200, 0).overLimit, false);
  assert.equal(oneSidedFeedback('light', null, 200), null);
});
