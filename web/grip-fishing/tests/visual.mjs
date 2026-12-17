import {bundle} from '../study/bundle.mjs';
import {chromium} from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
fs.mkdirSync('test-output',{recursive:true});
// Drive only the renderer with repeatable inputs and fixed time steps.
const script=await bundle(`
import {world} from './src/scene.js';
import {catchFish} from './src/catch.js';
import {Environment} from './src/environment.js';
import {createMountains} from './src/mountains.js';
window.ready=(async()=>{
const environment=new Environment({clock:()=>12,seed:37});
const draw=world(document.querySelector('canvas'),{fixedResolution:true,environment,peak:await createMountains()});
window.environment=environment;
window.weather=draw.setWeather;
window.sway=draw.setSway;
window.setGlow=draw.setCatchGlow;
window.paintCatch=(species,size,morph,completion,lit)=>{
  const fish=catchFish(completion,.85,{species,size,morph,mass:.4,condition:.5});
  if(!lit)fish.glow={...fish.glow,intensity:0};
  draw(0,'catch',0,1,0,()=>{},{fish});
};
window.paint=(dt,phase,clock,progress=0,load=0)=>draw(dt,phase,clock,progress,load,()=>{});
})();`,true,true);
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']});
try{
  const w=process.env.WIND?1920:Number(process.env.WIDTH)||1440;
  const p=await browser.newPage({viewport:{width:w,height:Math.round(w*9/16)}});
  const errors=[];
  p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
  p.on('console',e=>{if(e.type()==='error'){console.error(e.text());errors.push(e.text())}});
  await p.setContent('<style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>');
  await p.addScriptTag({content:script});
  await p.evaluate(()=>window.ready);
  await p.waitForTimeout(750);
  if(process.env.WIND){
    // Track the top 25 dark pixels of the right-bank spruce against the
    // sky. Compare the same three seconds at fixed 1080p for every setting.
    const spans=await p.evaluate(()=>{
      const gl=document.querySelector('canvas').getContext('webgl2');
      const pixels=new Uint8Array(140*70*4);
      const settings=[0,1,1.5],positions=settings.map(()=>[]);
      for(let i=0;i<=30;i++){
        settings.forEach((level,j)=>{
          window.sway(level);
          window.paint(i&&j===0?.1:0,'home',0);
          gl.readPixels(1760,995,140,70,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          let x=0,count=0;
          for(let y=69;y>=0&&count<25;y--)for(let u=0;u<140&&count<25;u++){
            const k=(140*y+u)*4;
            if(pixels[k+1]<115&&pixels[k+2]<115){x+=u;count++}
          }
          if(count!==25)throw new Error('No crown in view');
          positions[j].push(x/count);
        });
      }
      return positions.map(xs=>Math.round(Math.max(...xs)-Math.min(...xs)));
    });
    console.log('Right-bank crown, horizontal span in pixels at 0%, 100%, 150%',spans);
    assert.ok(spans[0]<=2&&spans[1]>20&&spans[2]>spans[1]*1.3);
    assert.deepEqual(errors,[]);
  }else{
  const frame=async (...args)=>p.evaluate(a=>window.paint(...a),args);
  const shot=async(name,clip)=>{
    await p.screenshot({path:path.resolve('test-output/'+name+'.jpg'),quality:96,clip});
    console.log(name);
  };
  if(!process.env.FISH_ONLY){
    if(process.env.SKY)await p.evaluate(mode=>window.weather(mode,true),process.env.SKY);
    for(const [name,hour] of [['dawn',6.5],['noon',12],['dusk',16.7],['partialSun',17.4],
      ['behindRidge',17.55],['twilight',18],['moonrise',19.3],['night',22],['moonset',4.1]]){
      await p.evaluate(h=>window.environment.setTime('manual',h,0),hour);
      await frame(.01,'home',0);await shot(name);
    }
    await p.evaluate(()=>window.environment.setTime('manual',6.5,0));
    await frame(.02,'home',0);await shot('scenery');
    await frame(.58,'home',0);await shot('swing');
    await frame(6,'home',0);await shot('drift');
    await frame(.18,'cast',.18);await shot('prep');
    await frame(.56,'cast',.74);await shot('cast');
    await frame(.55,'cast',1.29);await shot('drop');
    await frame(.1,'wait',0);
    await frame(.115,'wait',.115);await shot('float');
    await frame(.61,'wait',.725);await shot('upright');
    await frame(.70,'wait',1.425);await shot('nibble');
    await frame(.51,'wait',1.935);await shot('bite');
    await frame(.1,'fight',0,0,.47);
    for(let i=1;i<=4;i++)await frame(.05,'fight',i*.05,0,.58);
    await shot('strike');
    for(let i=0;i<18;i++)await frame(.15,'fight',.35+i*.15,.55,.6);
    await shot('jump');
    for(let i=1;i<=7;i++)await frame(.08,'fight',2.9+i*.08,.7,.58);
    await shot('reentry');
    await frame(.12,'fight',3.58,.72,.53);await shot('foam');
  }
  await frame(1,'catch',0,1);
  await frame(.01,'catch',0,1);
  await shot('profile');
  await frame(1.5,'catch',0,1);await shot('profile2');
  await p.evaluate(()=>window.environment.setTime('manual',16.7,0));
  await frame(.2,'catch',0,1);await shot('catchSunset');
  await p.evaluate(()=>window.environment.setTime('manual',22,0));
  await frame(.3,'catch',0,1);await shot('catchNight');
  // Compare the same frozen time and pose. The pass must be local to the
  // caught trout, with no effect on ordinary jumps, gear or landscape.
  const glowPixels=await p.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2');
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    function render(phase,intensity){
      window.setGlow({color:0xffebb7,intensity});
      window.paint(0,phase,phase==='fight'?2.8:0,phase==='fight'?.45:1,.48);
      const data=new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
      return data;
    }
    function diff(phase){
      const off=render(phase,0),on=render(phase,1);
      let n=0;
      for(let i=0;i<on.length;i+=4)if(Math.abs(off[i]-on[i])>4)n++;
      return n/(w*h);
    }
    return ['catch','fight','home'].map(diff);
  });
  console.log('Glow pixel fraction (catch, jump, home)',glowPixels);
  assert.ok(glowPixels[0]>.01&&glowPixels[0]<.4);
  assert.equal(glowPixels[1],0);assert.equal(glowPixels[2],0);
  // Check actual pixels with the production fish selection and glow gain.
  // A nonzero setting alone does not guarantee a visible edge in sunlight.
  const fractions=await p.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2');
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const off=new Uint8Array(w*h*4),on=new Uint8Array(off.length);
    const results=[];
    for(const hour of [12,22]){
      window.environment.setTime('manual',hour,0);
      window.paint(.1,'catch',0,1);
      for(const species of [.15,.64,.95]){
        for(const [size,morph,completion] of [[.9,.99,1],[0,.99,1],[.9,0,1],[.9,.99,.3]]){
          if(species>.9&&completion<1)continue;
          for(const data of [off,on]){
            window.paintCatch(species,size,morph,completion,data===on);
            gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
          }
          let n=0;
          for(let i=0;i<off.length;i+=4)if(on[i]-off[i]>16)n++;
          results.push(n/(w*h));
        }
      }
    }
    return results;
  });
  console.log('Catch glow, minimum lit pixel fraction across',fractions.length,'cases',Math.min(...fractions));
  assert.ok(fractions.every(f=>f>.003&&f<.4));
  assert.deepEqual(errors,[]);
  }
}finally{await browser.close()}
