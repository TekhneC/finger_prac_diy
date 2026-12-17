// Offline review reel. Both sides are drawn from the same simulation step.
// The first view is a paired crop, followed by a continuous full-frame day.
import {chromium} from 'playwright-core';
import {bundle,folder,full} from './bundle.mjs';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const filename=full?'GripFishing-v0.7-panorama.mp4':'GripFishing-Peak.mp4';
fs.mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  page.on('console',e=>{if(e.type()==='error'){errors.push(e.text());console.error(e.text())}});
  await page.setContent('<style>body{margin:0}#gl{position:absolute;z-index:-1}canvas{display:block}</style><canvas id="gl"></canvas><canvas id="film" width="1920" height="1080"></canvas>');
  const script=await bundle(`
    import {world} from './src/scene.js';
    import {Environment,timeText,phaseName} from './src/environment.js';
    import {createPeak} from './study/peak.js';
    window.ready=(async()=>{
      const peak=await createPeak(),env=new Environment({clock:()=>6.5,seed:37});
      const draw=world(document.querySelector('#gl'),{peak,environment:env,fixedResolution:true});
      Object.assign(window,{draw,env,peak,timeText,phaseName});
    })();`);
  await page.addScriptTag({content:script});
  await page.evaluate(()=>window.ready);
  await page.waitForTimeout(1000);
  const download=page.waitForEvent('download',{timeout:100000});
  const frames=await page.evaluate(async({panoramic,filename})=>{
    const ctx=film.getContext('2d',{alpha:false});
    const stream=film.captureStream(30),chunks=[];
    const rec=new MediaRecorder(stream,{mimeType:'video/mp4;codecs=avc1.420028',videoBitsPerSecond:11700000});
    rec.ondataavailable=e=>chunks.push(e.data);
    const complete=new Promise(resolve=>{rec.onstop=()=>{
      const a=document.createElement('a');a.download=filename;
      a.href=URL.createObjectURL(new Blob(chunks,{type:'video/mp4'}));a.click();resolve();
    }});
    const gradient=ctx.createLinearGradient(0,822,0,1080);
    gradient.addColorStop(0,'rgba(5,19,31,0)');gradient.addColorStop(1,'rgba(5,19,31,.83)');
    const subtitle=ctx.createLinearGradient(0,392,0,540);
    subtitle.addColorStop(0,'rgba(5,19,31,0)');subtitle.addColorStop(1,'rgba(5,19,31,.77)');
    function label(str,x,y,sz,weight=500,color='#f7f6ec'){
      ctx.fillStyle=color;ctx.font=weight+' '+sz+'px "Segoe UI", "Microsoft YaHei",sans-serif';ctx.fillText(str,x,y);
    }
    function value(stops,t){
      const i=stops.findIndex(([s])=>s>t);
      if(i<=0)return stops.at(-1)[1];
      const [a,x]=stops[i-1],[b,y]=stops[i];return x+(y-x)*(t-a)/(b-a);
    }
    const close=[[0,6.5],[1.1,6.5],[4,12],[6.6,15.5],[8.4,15.5],[10.9,16.7],[13,17.55],[14,17.55]];
    const full=[[14,12],[15,12],[19,15.5],[23,16.7],[27.5,17.55],[31.2,19],[33.6,22],[36,26],[38,29.2],[40.5,30.5],[42,30.5]];
    const fish=[[42,15.5],[45.5,15.5]];
    function frame(t,dt){
      const pair=t<14,caught=t>=42;
      const hour=value(pair?close:caught?fish:full,t)%24;
      env.setTime('manual',hour,0);
      if(pair){
        for(let j=0;j<2;j++){
          peak.split(1-j);
          draw(j===0?dt:0,'home',0,0,0,()=>{});
          if(panoramic){
            ctx.save();ctx.translate(0,540*j);
            ctx.drawImage(gl,0,0,1920,540,0,0,1920,540);
            ctx.fillStyle=subtitle;ctx.fillRect(0,392,1920,148);
            label(j?'v0.7   群山光照':'v0.6   原版',50,499,34,600);
            label(timeText(hour),1740,500,45,400);
            ctx.restore();
          }else ctx.drawImage(gl,1096,0,552,621,j*960,0,960,1080);
        }
        ctx.fillStyle='#ffffff90';
        if(panoramic)ctx.fillRect(0,539,1920,2);else ctx.fillRect(959,0,2,1080);
      }else{
        peak.split(0);
        draw(dt,caught?'catch':'home',0,0,0,()=>{});
        ctx.drawImage(gl,0,0);
      }
      if(!pair||!panoramic){ctx.fillStyle=gradient;ctx.fillRect(0,822,1920,258)}
      const text=timeText(hour);
      if(pair&&!panoramic){
        label('v0.6',62,1008,39,600);label('主峰样片',1022,1008,36,500);
        label(text,771,1010,48,300);label(text,1731,1010,48,300);
      }else if(!pair){
        label(text,68,1018,77,300);
        label(caught?'鱼获展示':phaseName(hour),283,975,25,500,'#fed99b');
        label(panoramic?'晨曦湖   /   v0.7':'晨曦湖   /   主峰样片',283,1015,22);
        label('CrimpQuest',1646,1010,34,600);
      }
      let fade=1;
      for(const cut of [14,42])fade=Math.min(fade,Math.min(1,Math.abs(cut-t)/.38));
      fade=Math.min(fade,(45.5-t)/.48);
      if(fade<1){ctx.fillStyle='rgba(5,15,25,'+(1-fade)+')';ctx.fillRect(0,0,1920,1080)}
    }
    frame(0,.1);await new Promise(requestAnimationFrame);frame(0,.1);
    const start=performance.now();let prev=0,count=0;
    rec.start();
    await new Promise(resolve=>{
      function advance(now){
        const t=Math.max(0,(now-start)/1000);
        if(t>=45.5)return resolve();
        if(t*30>=count){frame(t,Math.min(t-prev,.1));prev=t;count=Math.floor(t*30)+1}
        requestAnimationFrame(advance);
      }
      requestAnimationFrame(advance);
    });
    rec.stop();await complete;return count;
  },{panoramic:full,filename});
  await (await download).saveAs(path.resolve(folder,filename));
  assert.deepEqual(errors,[]);console.log('Recorded',frames,'frame slots');
}finally{await browser.close()}
