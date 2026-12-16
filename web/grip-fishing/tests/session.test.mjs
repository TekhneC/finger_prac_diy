import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {timeline,replay,csvSamples,replayCsv} from '../src/session.js';
import {Replay,parse,csv} from '../src/input.js';
import {trainingFlow, warmupTimeline} from '../src/flow.js';
const read = path => fs.readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
const dart=process.env.CQ_DART_REPORTS ? JSON.parse(fs.readFileSync(process.env.CQ_DART_REPORTS,'utf8')) : null;
const task=id=>JSON.parse(read('shared/tasks/'+id+'.json'));
const check=(result,expected)=>{for(const [k,v] of Object.entries(expected))assert.deepEqual(result[k],v,k)};
const flows=JSON.parse(read('shared/replays/flows.json'));
const sessions=JSON.parse(read('shared/replays/sessions.json'));
if(dart)test('every shared fixture has a unique Dart result',()=>{
  assert.deepEqual(Object.keys(dart).sort(),[...sessions,...flows].map(c=>c.name).sort());
});
for(const c of sessions)test(c.name,()=>{
  const input={...task(c.id),...c.task,source:c.csv?'csv':'simulated'};
  const last=timeline(input,c.actions).at(-1);
  const end=c.stopMs??last.startMs+last.durationMs;
  const samples=c.csv?csvSamples(read('docs/planning/demo.csv')):[];
  if(!c.csv)for(let t=0;t<=end;t+=100){
    let force=c.forceN;
    for(const [a,b,f] of c.segments??[])if(t>=a && t<b)force=f;
    if(force!=null)samples.push([t,force]);
  }
  const r=replay(input,samples,c);
  check(r,c.expect);
  for(const [i,fields] of Object.entries(c.checks??{}))check(r.pulls[i],fields);
  if(dart)assert.deepEqual(r,dart[c.name]);
  for(const f of flows.filter(f=>f.session===c.name)){
    const result=trainingFlow(r,f);
    const {mainStartMs:start,mainEndMs:end,endMs}=result;
    assert.deepEqual([start,end-start,endMs-end],f.expect,f.name);
    if(dart)assert.deepEqual(result,dart[f.name],f.name);
  }
  if(c.csv){
    const rows=parse(read('docs/planning/demo.csv'));
    for(const fps of [12,30,60,144]){
      const clock=new Replay(rows), received=[];
      // Consume every reading crossed by a frame, including the first after a gap.
      let frame;
      do {
        frame=clock.advance(1/fps);
        received.push(...rows.slice(received.length,clock.index+1));
      } while(!frame.done);
      assert.deepEqual(replay(input,csvSamples(csv(received)),c),r,`${fps} fps`);
    }
  }
});
test('warmup uses each hand, no mixed-grip target or invented short baseline',()=>{
  const options={warmup:true,recentMvcN:{'右手':300}};
  assert.deepEqual(warmupTimeline(task('light'),options),[]);
  const pulls=id=>warmupTimeline(task(id),options).filter(s=>s.phase==='pull');
  assert.deepEqual(pulls('F80').map(s=>s.targetN),[72,120,168,204,240,60,100,140,170,200]);
  assert.deepEqual(pulls('short').map(s=>s.targetN),[90,150,210,225,240,null,null,null,null,null]);
});
test('cannot skip mandatory recovery',()=>{
  assert.throws(()=>timeline(task('F60'),[{type:'endSet',atMs:398000},{type:'skipRest',atMs:400000}]));
});

test('CSV replay stops at the last reading and excludes the transport gap',()=>{
  const result=replayCsv(task('F60'),'t_us,force_kg\n0,0\n1500000,18\n1800000,18\n2000000,18');
  assert.equal(result.elapsedMs,2000);
  assert.equal(result.missingMs,300);
  assert.equal(result.inBandMs,200);
  assert.equal(result.status,'partial');
});

test('device readings use the same gap threshold as CSV',()=>{
  const report=replay({...task('F60'),source:'ble'},[[1500,180],[1800,180]],{stopMs:2000});
  assert.equal(report.task.source,'ble');
  assert.equal(report.missingMs,300);
  assert.equal(report.inBandMs,200);
});
