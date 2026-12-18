import {bundle} from '../study/bundle.mjs';
import {chromium} from 'playwright-core';
import fs from 'node:fs';
import assert from 'node:assert/strict';

// Measure the complete game renderer (including offscreen passes) while
// driving the exact same fight. Do not enable dynamic resolution or SwiftShader.
const width=Number(process.env.WIDTH||1920),height=Math.round(width*9/16);
const rounds=Number(process.env.ROUNDS||4),frames=Number(process.env.FRAMES||150);
const transitions=Boolean(process.env.TRANSITIONS);
const script=await bundle(`
  import {world} from './src/scene.js';
  import {Environment,weatherPresets} from './src/environment.js';
  import {createMountains} from './src/mountains.js';
  window.ready=(async()=>{
  window.presets=weatherPresets;
  const environment=new Environment({clock:()=>6.5,seed:37});
  window.draw=world(document.querySelector('canvas'),{fixedResolution:true,initialWeather:'original',environment,peak:await createMountains()});
  })();`,true,true);
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
const errors=[];
try{
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
  page.on('console',e=>{if(e.type()==='error'){console.error(e.text());errors.push(e.text())}});
  await page.setContent('<style>body{margin:0}canvas{display:block}</style><canvas></canvas>');
  await page.addScriptTag({content:script});
  await page.evaluate(()=>window.ready);
  await page.waitForTimeout(800);
  const device=await page.evaluate(()=>{
    const g=window.gl=document.querySelector('canvas').getContext('webgl2');
    const ext=window.ext=g.getExtension('EXT_disjoint_timer_query_webgl2');
    if(!ext)throw Error('No GPU timer extension');
    const id=g.getExtension('WEBGL_debug_renderer_info');
    return {width:g.drawingBufferWidth,height:g.drawingBufferHeight,renderer:g.getParameter(id.UNMASKED_RENDERER_WEBGL),browser:navigator.userAgent};
  });
  console.log(device);
  assert.equal(device.width,width);
  const configurations=transitions?[['layers',true]]:[['original',false],['layers',false],['layers',true],['volume',true]];
  const runs=[];
  for(let r=-1;r<rounds;r++){
    // Rotate the first condition to distribute warm-up and clock drift.
    for(let j=0;j<configurations.length;j++){
      const [mode,trees]=configurations[(j+Math.max(0,r))%configurations.length];
      const stats=await page.evaluate(async({mode,trees,frames,transitions})=>{
        const stats=window.draw.setWeather(mode,trees);
        const raf=()=>new Promise(requestAnimationFrame);
        const gpu=[],intervals=[],pending=[];
        let prev,invalid=0;
        function collect(){
          if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
            invalid+=pending.length;for(const q of pending)gl.deleteQuery(q);pending.length=0;
          }
          while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
            const q=pending.shift(),ms=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
            if(ms>0)gpu.push(ms);else invalid++;
            gl.deleteQuery(q);
          }
        }
        // Warm the shader, drain the previous wake and keep visual time
        // independent of machine frame rate.
        window.draw(4,'home',0,0,0,()=>{});
        const weather=['clear','breeze','overcast','clear','overcast','breeze'];
        const env=window.draw.environment;
        for(let i=-35;i<frames;i++){
          const at=await raf();collect();
          const s=1.5+(transitions?(i+35)%450:i+35)/60;
          if(transitions&&i===0)env.setTime('cycle',6.5);
          if(transitions&&i%600===0)env.setWeather(window.presets[weather[(i/600)%6]]);
          let q;
          if(i>=0){
            intervals.push(at-prev);q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
          }
          window.draw(1/60,'fight',s,s*.1,.5,()=>{});
          if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(q)}
          prev=at;
        }
        for(let k=0;pending.length&&k<200;k++){await raf();collect()}
        return {mode,trees,...stats,gpu,intervals,invalid:invalid+pending.length};
      },{mode,trees,transitions,frames:r<0?10:frames});
      if(r<0)continue;
      const median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
      console.log(r,mode,stats.trees,stats.gpu.length,median(stats.gpu),median(stats.intervals));
      runs.push({r,...stats});
    }
  }
  const summary=configurations.map(([mode,show])=>{
    const cond=runs.filter(x=>x.mode===mode&&Boolean(x.trees)===show);
    const samples=cond.flatMap(x=>x.gpu).sort((a,b)=>a-b);
    const intervals=cond.flatMap(x=>x.intervals).sort((a,b)=>a-b);
    const p=(a,q)=>Number(a[Math.floor(a.length*q)]?.toFixed(3));
    assert.ok(samples.length>=rounds*frames*.9,'Too many invalid queries');
    return {mode,trees:cond[0].trees,triangles:cond[0].triangles,n:samples.length,
      gpu50:p(samples,.5),gpu95:p(samples,.95),raf50:p(intervals,.5),raf95:p(intervals,.95)};
  });
  console.table(summary);assert.deepEqual(errors,[]);
  fs.mkdirSync('test-output',{recursive:true});
  fs.writeFileSync('test-output/'+(transitions?'cycle-':'perf-')+width+'.json',JSON.stringify({device,rounds,frames,summary,runs}));
}finally{await browser.close()}
