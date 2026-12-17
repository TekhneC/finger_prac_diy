// Freeze the same splash across time and cloud settings. The screen-space
// samples cover the airborne spray and the first rings of the fish re-entry.
import {chromium} from 'playwright-core';
import {bundle} from '../study/bundle.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const dir='test-output/'+(process.env.OUTPUT||'impact');
fs.mkdirSync(dir,{recursive:true});
const script=await bundle(`
import {world} from './src/scene.js';
import {createMountains} from './src/mountains.js';
import {Environment} from './src/environment.js';
window.ready=(async()=>{
  const env=new Environment({clock:()=>12,seed:37});
  const canvas=document.querySelector('canvas');
  const draw=world(canvas,{fixedResolution:true,environment:env,peak:await createMountains()});
  const gl=canvas.getContext('webgl2');
  const frame=(dt,phase,s)=>draw(dt,phase,s,.76,.55,()=>{});
  window.pose=(phase,step,first=0)=>{
    const start={home:0,wait:0,fight:2.35}[phase];
    if(phase==='fight'&&!first)frame(.03,'fight',2.35);
    for(let i=first;i<=step;i++)frame(1/60,phase,start+i/60);
    window.redraw=(hour,cover=.4)=>{
      env.setTime('manual',hour,0);env.setWeather({cover});env.cover=cover;
      frame(0,phase,start+step/60);
      const x=695,y=555,w=392,h=260;
      const buf=new Uint8Array(w*h*4);
      gl.readPixels(x,1080-y-h,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);
      let bright=0,sum=0,peak=0;
      for(let i=0;i<buf.length;i+=4){
        const v=Math.round(.2126*buf[i]+.7152*buf[i+1]+.0722*buf[i+2]);
        sum+=v;peak=Math.max(peak,v);if(v>145)bright++;
      }
      return {bright,peak,mean:+(sum/(w*h)).toFixed(2)};
    };
  };
})();`,true,true);
const browser=await chromium.launch({channel:'chrome'});
try{
  const p=await browser.newPage({viewport:{width:1920,height:1080}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',e=>{if(e.type()==='error'){errors.push(e.text());console.error(e.text())}});
  await p.setContent('<style>body{margin:0}canvas{display:block}</style><canvas></canvas>');
  await p.addScriptTag({content:script});await p.evaluate(()=>window.ready);
  await p.waitForTimeout(800);
  const pose=(...args)=>p.evaluate(a=>window.pose(...a),args);
  const rows={};
  async function shot(name,hour,cover=.4){
    const result=await p.evaluate(a=>window.redraw(...a),[hour,cover]);
    console.log(name,result);rows[name]=result;
    await p.screenshot({path:dir+'/'+name+'.png'});
  }
  await pose('home',3);await shot('hook',12);await shot('hook-night',22);
  await pose('wait',7);await shot('cast',22);await shot('cast-day',12);
  await pose('fight',63);await shot('night',22);await shot('day',12);await shot('cloud',22,.94);
  await shot('dusk',16.7);await shot('twilight',18.3);await shot('moon-low',19.3);
  assert.deepEqual(await p.evaluate(()=>window.redraw(22)),rows.night);
  await pose('fight',74,64);await shot('settle',22);
  fs.writeFileSync(dir+'/stats.json',JSON.stringify(rows,null,2));
  assert.ok(rows.night.bright<100 && rows.night.peak<205,'Self-lit foam at night');
  assert.ok(rows.day.peak>rows.dusk.peak && rows.dusk.peak>rows.night.peak);
  assert.ok(rows.night.peak>rows.cloud.peak && rows.cloud.peak>85,'Check moonlight and cloud cover');
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
