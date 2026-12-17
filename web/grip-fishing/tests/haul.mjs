// Deterministic catches on a real CSV timeline. No debug API in the game.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const folder='test-output/v1';
fs.mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']});
try{
  const p=await browser.newPage({viewport:{width:1360,height:765}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}});
  await p.addInitScript(()=>{
    window.now=0;performance.now=()=>window.now;
    const random=Math.random;
    window.withDice=fn=>{
      Math.random=()=>window.rolls?.shift()??random();
      try{fn()}finally{Math.random=random}
    };
    const interval=window.setInterval;
    window.setInterval=(fn,ms)=>interval(ms===20?()=>window.withDice(fn):fn,ms);
  });
  const click=id=>p.locator('#'+id).click();
  const shot=name=>p.screenshot({path:folder+'/'+name+'.jpg',quality:95});
  await p.goto(new URL('../index.html',import.meta.url).href);
  await click('volume');await click('weather');
  await p.locator('[data-hour="12"]').click();
  await p.locator('[data-condition="breeze"]').click();
  assert.equal(await p.getAttribute('#randomWeather','aria-pressed'),'false');
  await click('randomWeather');
  assert.equal(await p.getAttribute('#randomWeather','aria-pressed'),'true');
  await p.locator('[data-condition="breeze"]').click();await click('weather');
  for(const n of [2,6,12]){
    await click('settings');
    await p.selectOption('#hands','RL');await p.fill('#sets',String(n/2));await p.fill('#reps','1');
    await p.selectOption('#curve','fixed');await p.selectOption('#recovery','30');await click('apply');
    await click('sources');await p.check('#asTraining');
    const rows=['t_ms,force_n'],dice=[];
    let clock=0;
    for(let i=0;i<n;i++){
      const early=n===2&&i===0;
      const work=early?4500:10000;
      if(n===2)dice.push(.15,.96,early?(.03/.35)**(1/1.45):(.09/1.5)**(1/.45),.99,.5);
      else dice.push([.15,.64,.95][i%3],i%2?.99:.05,[.5,.91,.31,.62][i%4],i%4===1?.01:.99,.5);
      for(let t=0;t<work;t+=100)rows.push([clock+t,early?0:i%2?200:240].join(','));
      clock+=work;
      rows.push([clock,0].join(','));
      if(i<n-1)clock+=15000;
    }
    await p.locator('#upload').setInputFiles({name:'catch.csv',mimeType:'text/csv',buffer:Buffer.from(rows.join('\n'))});
    await p.evaluate(dice=>{window.rolls=dice;window.withDice(()=>document.getElementById('cast').click())},dice);
    await p.evaluate(t=>window.now+=t,clock);
    await p.waitForSelector('#status.release');
    await p.evaluate(()=>window.now+=9500);
    await p.waitForSelector('#haul canvas');
    assert.equal(await p.locator('#haul canvas').count(),n);
    await shot('haul-'+n);
    console.log(await p.innerText('#metrics'));
    const dim=await p.locator('#haul canvas').evaluateAll(nodes=>nodes.map(el=>{
      const a=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
      if(!a[3]&&a[(el.width*el.height/2+el.width/2)*4+3])return el.getBoundingClientRect().width;
      return 0;
    }));
    assert.ok(dim.every(w=>w>0));
    if(n===2){
      assert.deepEqual(await p.locator('.fishName strong').allTextContents(),['0.28 kg','0.79 kg']);
      assert.equal(await p.innerText('#totalWeight'),'1.07 kg');
      assert.ok(dim[1]/dim[0]>1.39);
      assert.equal(await p.innerText('#inBand'),'68%');
    }
    if(n===6){
      const distinct=await p.locator('#haul canvas').evaluateAll(nodes=>new Set(nodes.map(el=>
        el.getContext('2d').getImageData(0,0,el.width,el.height).data.reduce((sum,value)=>sum+value,0))).size);
      assert.equal(distinct,6);
      await p.setViewportSize({width:390,height:844});await shot('haul-mobile');
      assert.equal(await p.locator('#result').evaluate(el=>el.scrollWidth-el.clientWidth),0);
      await p.setViewportSize({width:1360,height:765});
    }
    await click('home');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
