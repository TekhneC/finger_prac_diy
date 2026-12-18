// Exercise the actual standalone page. Freeze only its input clock so captures
// can be repeated without changing the production renderer or exposing cheats.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const folder='test-output/v1';
fs.mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1360,height:765}});
  const errors=[];
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
  page.on('console',e=>{if(e.type()==='error'){console.error(e.text());errors.push(e.text())}});
  await page.addInitScript(()=>{
    window.elapsed=0;
    performance.now=()=>window.elapsed;
  });
  await page.goto(new URL('../index.html',import.meta.url).href);
  const shot=async name=>{
    await page.waitForTimeout(370);
    await page.screenshot({path:folder+'/'+name+'.jpg',quality:94});
    console.log(name);
    assert.deepEqual(errors,[]);
  };
  const click=id=>page.locator('#'+id).click();
  const time=ms=>page.evaluate(ms=>{window.elapsed=window.start+ms},ms);
  await page.waitForFunction(()=>!document.body.inert);
  const css=await page.locator('style').allTextContents();
  assert.doesNotMatch(css.join(''),/backdrop-filter|#d2ff86/i);
  await click('volume');await click('volume');
  await click('settings');
  await page.selectOption('#hands','R');await page.fill('#sets','1');await page.fill('#reps','1');await click('apply');
  const setTime=async hour=>{
    await page.evaluate(hour=>{
      const slider=document.getElementById('timeOfDay');
      slider.value=hour*60;slider.dispatchEvent(new Event('input'));
    },hour);
    await page.waitForTimeout(175);
  };
  await setTime(6.5);await shot('welcome');
  for(const [type,dice] of [['rainbow',.15],['brook',.64],['lake',.95]]){
    for(const rare of [false,true]){
      await page.evaluate(([species,rare])=>{
        window.start=window.elapsed;
        const random=Math.random,queue=[species,species>.9?.05:.9,.68,rare?0:.99,.6];
        Math.random=()=>queue.shift()??random();
        document.getElementById('cast').click();
        Math.random=random;
      },[dice,rare]);
      await time(3400);await page.waitForSelector('#meter:not(.quiet)');
      const track=await page.locator('#track').boundingBox();
      await page.mouse.move(track.x+track.width*.8,track.y);
      await page.mouse.down();
      await time(6900);
      const hours=[['dawn',6.5],['noon',12],['dusk',16.65],['night',22]];
      if(type==='rainbow'&&!rare)for(const [name,hour] of hours){
        await setTime(hour);await shot('meter-'+name);
      }
      await time(13300);
      await page.waitForSelector('#play #status.release');
      await page.mouse.up();await time(16600);await page.waitForSelector('#plate');
      assert.match(await page.innerText('#summary'),/1 \/ 1 次/);
      const name=type+(rare?'-rare':'');
      for(const [light,hour] of hours){
        await setTime(hour);await shot(name+'-'+light);
      }
      assert.equal(await page.innerText('#resultTitle'),{rainbow:'虹鳟',brook:'溪鳟',lake:'湖鳟'}[type]);
      assert.equal(!!(await page.innerText('#resultTag')),rare);
      await time(24000);await click('home');
    }
  }
  await click('settings');await page.fill('#reps','3');await click('apply');
  await setTime(6.5);await click('cast');
  await page.evaluate(()=>window.elapsed+=3400);
  await page.waitForSelector('#meter:not(.quiet)');
  const track=await page.locator('#track').boundingBox();
  await page.mouse.move(track.x+track.width*.8,track.y);await page.mouse.down();
  await page.evaluate(()=>window.elapsed+=9800);await shot('release-in');
  await page.evaluate(()=>window.elapsed+=200);await shot('release-out');
  await page.evaluate(()=>window.elapsed+=1900);
  await page.getByText('休 息 · 04 s',{exact:true}).waitFor();
  await page.mouse.up();await shot('rest');
  await page.evaluate(()=>window.elapsed+=3900);await shot('resume-in');
  await page.evaluate(()=>window.elapsed+=200);await shot('resume-out');
  await page.evaluate(()=>window.elapsed+=2700);
  await page.waitForSelector('#warning');await shot('warning');
  await page.evaluate(()=>window.elapsed+=700);

  await page.waitForSelector('#play #status.release');
  await page.evaluate(()=>window.elapsed+=3000);
  await page.waitForSelector('#plate');await shot('juvenile');
  assert.deepEqual(errors,[]);
}finally{await browser.close()}

// Each gallery is self-contained so the visual comparison works offline, too.
const lights={dawn:'清晨',noon:'正午',dusk:'黄昏',night:'夜间'};
const specimens={meter:'发力标尺',rainbow:'虹鳟','rainbow-rare':'黄金虹鳟',
  brook:'溪鳟','brook-rare':'溪鳟 · 秋韵红腹型',lake:'湖鳟','lake-rare':'湖鳟 · 深湖银灰型'};
function photo(key,caption){
  const jpeg=fs.readFileSync(folder+'/'+key+'.jpg','base64');
  return '<button><img src="data:image/jpeg;base64,'+jpeg+'" alt="'+caption+'">'+caption+'</button>';
}
function strip(name,items){
  return '<h2>'+name+'</h2><section>'+items.join('')+'</section>';
}
const gallery=Object.entries(specimens).map(([key,title])=>strip(title,
  Object.entries(lights).map(([light,time])=>photo(key+'-'+light,time)))).join('');
fs.writeFileSync(folder+'/GripFishing-v1-preview.html',`<!doctype html><html lang="zh"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>晨曦湖 · Grip Fishing v1.0 画面核对</title>
<style>
body{margin:5vw;background:#12191c;color:#f2efe9;font:15px/1.65 system-ui,sans-serif}
h1,h2{font:normal 34px "Songti SC",SimSun,serif}h2{font-size:21px;margin:2.5em 0 .8em}
p,button{color:#b8c0c4}section{display:grid;grid-template-columns:repeat(4,1fr);gap:1.2vw}
button{background:none;border:0;padding:0;cursor:zoom-in;font:inherit;text-align:left}img{display:block;width:100%;margin-bottom:6px}
button:hover{color:#cbb07a}dialog{padding:0;border:0;background:none;overflow:hidden;cursor:zoom-out}
dialog::backdrop{background:#070e11f2}dialog img{width:min(95vw,161vh);margin:0}
@media(max-width:1000px){section{grid-template-columns:repeat(2,1fr)}}
@media(max-width:580px){section{grid-template-columns:1fr}}
</style>
<h1>晨曦湖 · Grip Fishing v1.0</h1>
<p>离线试玩版 · 浏览器截图　/　1360 × 765　/　点击放大，按 Esc 关闭</p>
${strip('出发与收竿',[photo('welcome','待机'),photo('rest','次间休'),photo('warning','掉力提醒'),photo('juvenile','提前结束')])}
${fs.existsSync(folder+'/haul-12.jpg')?strip('本轮结算 · 体长同比例',[photo('haul-2','0.28 kg 与 0.79 kg'),photo('haul-6','双手各 3 组'),photo('haul-12','双手各 6 组'),photo('haul-mobile','手机布局')]):''}
${strip('次间休前后 · 同一条鱼',[photo('release-in','卸力前 0.1 秒'),photo('release-out','卸力后 0.1 秒'),photo('resume-in','起拉前 0.1 秒'),photo('resume-out','起拉后 0.1 秒')])}
${gallery}
<dialog></dialog><script>
const modal=document.querySelector('dialog');
for(const el of document.querySelectorAll('button'))el.onclick=()=>{
  modal.replaceChildren(el.firstChild.cloneNode());modal.showModal();
};
modal.onclick=()=>modal.close();
</script></html>`);
