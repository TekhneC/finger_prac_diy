// Fresh WebGL state and identical clocks for each trial. The baseline omits
// the optional shader entirely, including its texture fetches and uniforms.
import {chromium} from 'playwright-core';
import {bundle,folder as studyFolder,target} from '../study/bundle.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const samples=Number(process.env.FRAMES||900),rounds=Number(process.env.ROUNDS||4);
const rainTest=process.argv.includes('--rain');
const folder=rainTest?'test-output/rain':studyFolder;
const scripts={};
const variants=rainTest?['overcast','noRings','rain']:['baseline',target];
for(const variant of variants){
  const on=variant!=='baseline';
  scripts[variant]=await bundle(`
    import {world} from './src/scene.js';
    import {Environment,weatherPresets} from './src/environment.js';
    ${on?"import {createPeak} from './study/peak.js';":''}
    window.ready=(async()=>{
      const environment=new Environment({clock:()=>12,seed:37});
      ${rainTest?`const weather=weatherPresets.${variant==='overcast'?'overcast':'rain'};
      environment.setWeather(weather);
      Object.assign(environment,weather,{wetness:weather.rain,rings:${variant!=='noRings'}});`:''}
      const draw=world(document.querySelector('canvas'),{environment,fixedResolution:true,peak:${on?'await createPeak()':'null'}});
      window.draw=draw;
    })();`,on,rainTest||target==='panorama');
}
const sizes=Object.fromEntries(Object.entries(scripts).map(([k,s])=>[k,Buffer.byteLength(s)]));
const browser=await chromium.launch({channel:'chrome'});
const runs=[],errors=[];
let device;
try{
  for(let round=0;round<rounds;round++){
    for(const variant of round%2?[...variants].reverse():variants){
      const p=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
      await p.setContent('<style>body{margin:0}canvas{display:block}</style><canvas></canvas>');
      await p.addScriptTag({content:scripts[variant]});
      await p.evaluate(()=>window.ready);
      await p.waitForTimeout(780);
      const result=await p.evaluate(async samples=>{
        const gl=document.querySelector('canvas').getContext('webgl2');
        const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
        if(!ext)throw Error('Missing GPU timer queries');
        const id=gl.getExtension('WEBGL_debug_renderer_info');
        const device={renderer:gl.getParameter(id.UNMASKED_RENDERER_WEBGL),browser:navigator.userAgent,
          width:gl.drawingBufferWidth,height:gl.drawingBufferHeight};
        const pending=[],gpu=[],raf=[],submit=[];
        function collect(){
          if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
            for(const q of pending)gl.deleteQuery(q);
            pending.length=0;
          }
          while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
            const q=pending.shift(),ms=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
            if(ms>0)gpu.push(ms);
            gl.deleteQuery(q);
          }
        }
        let last;
        // Warm start includes a breach, the splash and both daylight states.
        for(let i=-150;i<=samples;i++){
          const t=await new Promise(requestAnimationFrame);
          if(i>0)raf.push(t-last);
          if(i===samples)break;
          last=t;collect();
          const hour=i<0?(i<-75?22:15.5):(6+24*i/samples)%24;
          draw.environment.setTime('manual',hour,0);
          const s=1.5+(i+150)%450/60;
          const q=i>=0?gl.createQuery():null;
          if(q)gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
          const start=performance.now();
          draw(1/60,'fight',s,s*.1,.5,()=>{});
          if(q){submit.push(performance.now()-start);gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(q)}
        }
        for(let i=0;pending.length&&i<150;i++){await new Promise(requestAnimationFrame);collect()}
        return {device,gpu,raf,submit};
      },samples);
      await p.close();
      assert.deepEqual(errors,[]);
      device??=result.device;
      assert.deepEqual(result.device,device);
      assert.equal(device.width,1920);assert.equal(device.height,1080);
      assert.doesNotMatch(device.renderer,/swiftshader|llvmpipe/i);
      assert.ok(result.gpu.length>=.98*samples);
      runs.push({variant,round,...result});
      console.log(variant,round,stats([runs.at(-1)]));
    }
  }
}finally{await browser.close()}
function stats(entries){
  const row={};
  for(const key of ['gpu','raf','submit']){
    const a=entries.flatMap(e=>e[key]).sort((x,y)=>x-y);
    for(const k of [50,95,99])row[key+k]=+a[Math.ceil(k/100*a.length)-1].toFixed(4);
    if(key==='gpu')row.valid=a.length;
    if(key==='raf')row.over16=a.filter(t=>t>1000/60).length;
  }
  return row;
}
const summary=Object.keys(scripts).map(variant=>({variant,...stats(runs.filter(x=>x.variant===variant))}));
console.log(device,sizes);console.table(summary);
fs.mkdirSync(folder,{recursive:true});
fs.writeFileSync(folder+'/perf.json',JSON.stringify({device,sizes,rounds,samples,summary,runs}));
