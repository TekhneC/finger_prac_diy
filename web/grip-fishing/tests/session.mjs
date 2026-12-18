// Offline UI check with an accelerated source clock, including the actual
// download payloads. No change to the evaluator, browser BLE or WebGL setup.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']});
try{
  const p=await browser.newPage({viewport:{width:1152,height:720}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
  p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
  await p.addInitScript(()=>{window.ms=0;performance.now=()=>window.ms});
  const click=id=>p.locator('#'+id).click();
  const tick=async ms=>{
    await p.evaluate(t=>window.ms+=t,ms);
    await p.waitForTimeout(100);
  };
  const file=async id=>{
    const event=p.waitForEvent('download');
    await click(id);
    return fs.readFileSync(await (await event).path(),'utf8');
  };
  await p.goto(new URL('../index.html',import.meta.url).href);
  await click('settings');
  await p.selectOption('#hands','R');await p.fill('#sets','1');await p.fill('#reps','3');
  await p.selectOption('#curve','fixed');await click('apply');
  await click('sources');await click('asTraining');
  const rows=Array.from({length:186},(_,i)=>[i*100,i<50?230:i<100?250:i<160?0:200].join(','));
  await p.locator('#upload').setInputFiles({name:'f80.csv',mimeType:'text/csv',buffer:Buffer.from('t_ms,force_n\n'+rows.join('\n'))});
  await click('cast');await tick(10000);
  await p.getByText('休 息 · 06 s',{exact:true}).waitFor();
  await tick(2000);await p.screenshot({path:'test-output/rest.jpg'});
  await tick(6500);await p.getByText('样本已读完').waitFor();await click('endSet');
  await tick(2600);await p.waitForSelector('#plate');
  assert.match(await p.innerText('#summary'),/1 \/ 3 次/);
  await tick(7000);
  const report=JSON.parse(await file('export'));
  assert.equal(report.status,'训练结束');assert.equal(report.completed,1);
  assert.equal(report.samples.length,186);assert.equal(report.warnings[0].ms,18500);
  assert.deepEqual(report.records.map(r=>[r.durationMs,r.meanN,r.peakN,r.reason]),
    [[10000,240,250,'完成'],[2500,200,200,'提前结束本组']]);
  await click('home');await click('sources');await p.locator('[data-mode=sim]').click();
  await click('settings');await p.selectOption('#kind','free');
  await p.fill('#release','8');await click('apply');await click('cast');
  await p.getByText('轻松活动手指',{exact:true}).waitFor();
  await tick(11300);await p.waitForSelector('#meter:not(.quiet)');
  const rect=await p.locator('#track').boundingBox();
  await p.mouse.move(rect.x+.8*rect.width,rect.y);await p.mouse.down();
  await tick(10000);await p.mouse.up();await tick(6000);await tick(3000);
  await tick(2500);await p.waitForSelector('#plate');await tick(7000);
  const free=JSON.parse(await file('export'));
  assert.equal(free.dataRole,'二级参考数据');assert.equal(free.countsTowardPlan,false);
  assert.equal(free.groups[0].trigger,'次间休后未起拉');
  assert.equal(free.plan.release,8);assert.equal(free.records.length,1);
  const csv=await file('save');assert.match(csv,/^t_us,force_kg,data_role\n.*二级参考数据/);
  // Two unattended sets with a short, explicitly selected recovery.
  await click('home');await click('settings');await p.selectOption('#kind','plan');
  await p.fill('#sets','2');await p.fill('#reps','3');
  assert.match(await p.innerText('#planNote'),/预计再等 15 秒/);
  await p.selectOption('#recovery','480');
  assert.match(await p.innerText('#planNote'),/预计再等 7 分钟 3 秒/);
  await p.fill('#reps','12');
  assert.match(await p.innerText('#planNote'),/预计再等 4 分钟 39 秒/);
  await click('shortBreak');
  assert.equal(await p.inputValue('#recovery'),'30');
  assert.match(await p.innerText('#planNote'),/预计再等 15 秒/);
  assert.ok(await p.locator('#shortBreak').isHidden());
  await p.selectOption('#hands','R');await p.fill('#sets','2');await p.fill('#reps','1');
  assert.match(await p.innerText('#planNote'),/30 秒/);
  await p.selectOption('#recovery','15');await click('apply');
  assert.match(await p.innerText('#planLabel'),/同手休 15 秒/);
  await click('cast');await tick(7800);await tick(2500);await p.waitForSelector('#plate');
  await tick(7000);
  await p.getByText('组 间 休 息 · 06 s',{exact:true}).waitFor();
  await tick(2200);await p.getByText('右手 · 第 2 / 2 组',{exact:true}).waitFor();
  await tick(3300);await p.waitForSelector('#meter:not(.quiet)');
  await tick(4500);await tick(9400);
  const short=JSON.parse(await file('export'));
  assert.equal(short.plan.recoveryMs,15000);
  assert.equal(short.groups.length,2);assert.equal(short.game.catches.length,2);
  assert.equal(short.game.summary.fishCount,2);
  assert.equal(short.game.summary.totalKg,Number(short.game.catches.reduce((sum,c)=>sum+c.fish.kg,0).toFixed(2)));
  assert.equal(short.groups[1].startMs-short.groups[0].endMs,15000);
  assert.deepEqual(errors,[]);
  console.log('PASS: F80 fixture import, rest, confirmation, JSON and hands-free Free Play export');
}finally{await browser.close()}
