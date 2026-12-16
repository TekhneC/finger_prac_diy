import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {timeline,replay,csvSamples,replayCsv} from '../src/session.js';
const read = path => fs.readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
const dart=process.env.CQ_DART_REPORTS ? JSON.parse(fs.readFileSync(process.env.CQ_DART_REPORTS,'utf8')) : null;
const task=id=>JSON.parse(read('shared/tasks/'+id+'.json'));
const check=(result,expected)=>{for(const [k,v] of Object.entries(expected))assert.deepEqual(result[k],v,k)};
for(const c of JSON.parse(read('shared/replays/sessions.json')))test(c.name,()=>{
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
