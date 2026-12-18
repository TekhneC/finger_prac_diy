// Compare the same exposed length of the float stem against the adjacent lake.
// Project markers from the live rig so that both its tilt and bobbing are included.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {bundle} from '../study/bundle.mjs';
import fs from 'node:fs';

const folder='test-output/rain';
fs.mkdirSync(folder,{recursive:true});
const script=await bundle(`
import {world} from './src/scene.js';
import {createMountains} from './src/mountains.js';
import {Environment,weatherPresets} from './src/environment.js';
import {Vector3} from 'three';
window.ready=(async()=>{
  const env=new Environment({clock:()=>12,seed:37});
  env.setWeather(weatherPresets.overcast);Object.assign(env,weatherPresets.overcast);
  const canvas=document.querySelector('canvas');
  let camera,bob,renderer;
  const draw=world(canvas,{environment:env,fixedResolution:true,peak:await createMountains(),
    studio:s=>{
      camera=s.camera;renderer=s.renderer;
      s.equipment.traverse(o=>{if(o.geometry?.type==='LatheGeometry')bob=o.parent});
    }});
  const gl=canvas.getContext('webgl2'),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  const marker=y=>bob.localToWorld(new Vector3(0,y,0)).project(camera);
  const frame=(dt,t)=>draw(dt,'wait',t,0,0,()=>{});
  window.testRain=(t,hour)=>{
    env.setTime('manual',hour,0);
    frame(.083,t);
    const tip=marker(.137),base=marker(.047);
    if(!bob.visible||bob.position.z!==-14)throw Error('Float not exposed');
    const cx=Math.round((tip.x+1)*w*.5),cy=Math.round((tip.y+1)*h*.5);
    const span=(tip.y-base.y)*h*.5;
    const pix=new Uint8Array(48*36*4);
    function sample(wet){
      env.rain=env.wetness=wet;env.setWeather({rain:wet});
      frame(0,t);
      gl.readPixels(cx-24,cy-32,48,36,gl.RGBA,gl.UNSIGNED_BYTE,pix);
      const luma=(x,y)=>{
        const i=((y+32)*48+x+24)*4;
        return .2126*pix[i]+.7152*pix[i+1]+.0722*pix[i+2];
      };
      let sum=0,n=0;
      for(let i=0;i<span;i++){
        const x=Math.floor((tip.x+1+(base.x-tip.x)*i/span)*w*.5)-cx;
        const y=Math.floor((tip.y+1)*h*.5-i)-cy;
        let water=0;
        for(let d=8;d<=14;d++)water+=(luma(x+d,y)+luma(x-d,y))/14;
        sum+=Math.abs(luma(x,y)-water);n++;
      }
      return {contrast:sum/n,calls:renderer.info.render.calls};
    }
    const dry=sample(0),rain=sample(1),off=sample(0);
    return {hour,t,dry,rain,off,retained:rain.contrast/dry.contrast};
  };
})();`,true,true);
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  const errors=[],rows=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.setContent('<style>body{margin:0}canvas{display:block}</style><canvas></canvas>');
  await page.addScriptTag({content:script});await page.evaluate(()=>window.ready);
  await page.waitForTimeout(750);
  for(const hour of [6.5,12,17+20/60,22,5.45]){
    const batch=await page.evaluate(h=>Array.from({length:12},(_,i)=>window.testRain(.59+.085*i,h)),hour);
    rows.push(...batch);
    console.log(hour,'min contrast retained',Math.min(...batch.map(x=>x.retained)),batch[0]);
  }
  fs.writeFileSync(folder+'/contrast.json',JSON.stringify(rows,null,2));
  assert.deepEqual(errors,[]);
  for(const row of rows){
    assert.deepEqual(row.off,row.dry);
    assert.equal(row.rain.calls-row.dry.calls,3);
    assert.ok(row.dry.contrast>1&&row.retained>=.85,'Float visibility at '+row.hour+' h, '+row.t+' s');
  }
}finally{await browser.close()}
