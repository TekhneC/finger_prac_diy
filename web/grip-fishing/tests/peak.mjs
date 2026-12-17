import {chromium} from 'playwright-core';
import {bundle,folder,full} from '../study/bundle.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
fs.mkdirSync(folder,{recursive:true});
const script=await bundle(`
import {world} from './src/scene.js';
import {Environment} from './src/environment.js';
import {createPeak} from './study/peak.js';
window.ready=(async()=>{
  const peak=await createPeak();
  const env=new Environment({clock:()=>12,seed:37});
  const draw=world(document.querySelector('canvas'),{fixedResolution:true,environment:env,peak});
  const g=document.querySelector('canvas').getContext('webgl2');
  env.wind=0;env.setWeather({wind:0});
  const read=(x,y,w,h)=>{
    const data=new Uint8Array(w*h*4);
    g.readPixels(x,864-y-h,w,h,g.RGBA,g.UNSIGNED_BYTE,data);
    return data;
  };
  const mean=(x,y,w,h)=>{
    const a=read(x,y,w,h);let sum=0;
    for(let i=0;i<a.length;i+=4)sum+=.2126*a[i]+.7152*a[i+1]+.0722*a[i+2];
    return +(sum/(w*h)).toFixed(2);
  };
  window.show=(hour,version='peak',cover=.40,phase='home',dt=0)=>{
    peak.split(version==='baseline'?1:0);
    env.setTime('manual',hour,0);env.cover=cover;env.setWeather({cover});
    draw(dt,phase,0,0,0,()=>{});
    return [mean(1022,170,65,69),mean(1160,170,65,69),mean(1022,168,203,86)];
  };
  window.check=()=>{
    function frame(hour,version){
      show(hour,version);
      return read(0,0,1536,864);
    }
    const before=frame(15.5,'baseline'),after=frame(15.5);
    let changed=0,external=0,water=0;
    for(let i=0;i<before.length;i+=4){
      if(before[i]===after[i]&&before[i+1]===after[i+1]&&before[i+2]===after[i+2])continue;
      const y=863-Math.floor(i/(4*1536)),x=i/4%1536;
      if(y<510)changed++;else water++;
      if(${full?'x<118||x>1506||y>422&&y<556':'x<860||x>1350||y>360&&y<570'})external++;
    }
    frame(16.7);frame(22);frame(9);
    const reverse=frame(15.5);
    const mismatch=reverse.reduce((n,c,i)=>n+(c!==after[i]),0);
    return {changed,water,external,mismatch};
  };
  window.rock=()=>{
    const sample=(hour,mode)=>{
      show(hour,mode);
      return read(1022,168,203,86);
    };
    const dawn=sample(6.5,'baseline'),picks=[];
    for(let i=0;i<dawn.length;i+=4){
      if(dawn[i]>170&&dawn[i]-dawn[i+2]>15)picks.push(i);
    }
    const luma=(a,i)=>.2126*a[i]+.7152*a[i+1]+.0722*a[i+2];
    function measure(mode){
      const early=sample(9,mode),noon=sample(12,mode),pm=sample(14.4,mode);
      let moved=0;
      for(let i=0;i<early.length;i+=4){
        const y=[early,noon,pm].map(a=>luma(a,i));
        if(Math.max(...y)-Math.min(...y)>=5)moved++;
      }
      const lights=[6.5,9,12,14.4,15.5,16.7,17.55].map(h=>{
        const a=sample(h,mode);
        return +(picks.reduce((v,i)=>v+luma(a,i),0)/picks.length).toFixed(1);
      });
      return {moved,lights};
    }
    return {count:picks.length,baseline:measure('baseline'),peak:measure('peak')};
  };
  // Distant east range, two central peaks, lower spur, western ridge, upper spur.
  const patches=[[405,298,74,18],[640,262,90,32],[815,232,63,36],[1216,223,25,40],[1320,190,32,15],[1159,137,16,32]];
  const zoneMeans=()=>patches.map(rect=>mean(...rect));
  window.zones=()=>{
    return [6.5,9,12,14.4,15.5,16.7,17.55,22].map(hour=>{
      show(hour);
      return [hour,...zoneMeans()];
    });
  };
  window.sweep=(panorama)=>{
    let max=0,at=0,zone=0,afternoon=0;
    let prev;
    for(let i=panorama?0:720;i<=(panorama?1440:1079);i++){
      const hour=i/60,stats=show(hour);
      if(panorama)stats.push(...zoneMeans());
      if(prev)for(let j=0;j<stats.length;j++){
        const delta=Math.abs(stats[j]-prev[j]);
        if(delta>max){max=delta;at=hour;zone=j}
        if(i>720&&i<1080&&j<3)afternoon=Math.max(afternoon,delta);
      }
      prev=stats;
    }
    return {max,at,zone,afternoon};
  };
})();`);
const browser=await chromium.launch({channel:'chrome'});
try{
  const p=await browser.newPage({viewport:{width:1536,height:864}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',e=>{if(e.type()==='error'){errors.push(e.text());console.error(e.text())}});
  await p.setContent('<style>body{margin:0}canvas{display:block}</style><canvas></canvas>');
  await p.addScriptTag({content:script});await p.evaluate(()=>window.ready);
  await p.waitForTimeout(750);
  await p.evaluate(()=>show(9,'peak',.4,'home',.1));
  assert.deepEqual(errors,[]);
  const results=[];
  const times=[['0630',6.5],['0900',9],['1200',12],['1424',14.4],['1530',15.5],['1642',16.7],['1724',17.4],['1733',17.55],['1800',18],['2200',22],['overcast',15.5,.91],['catch',15.5,.40,'catch']];
  const diff=await p.evaluate(()=>window.check());
  const rock=await p.evaluate(()=>window.rock());
  console.log(rock);
  assert.ok(rock.count>0&&rock.baseline.moved===0&&rock.peak.moved>0);
  assert.ok(rock.peak.lights[4]<rock.baseline.lights[4]);
  console.log(diff);
  assert.ok(diff.changed>10000&&diff.water>1000&&diff.external===0&&diff.mismatch===0);
  const zones=full?await p.evaluate(()=>window.zones()):null;
  if(full){
    console.log(zones);
    for(let i=1;i<zones[0].length;i++){
      assert.ok(Math.abs(zones[2][i]-zones[3][i])>1,'Static zone '+i);
      assert.ok(zones[4][i]>zones[6][i]&&zones[6][i]>zones[7][i],'Twilight zone '+i);
    }
  }
  const sweep=process.env.QUICK?null:await p.evaluate(panorama=>window.sweep(panorama),full);
  for(const [label,hour,cover=.40,phase='home'] of times){
    const row={label,hour};
    if(phase==='catch')await p.evaluate(()=>show(15.5,'peak',.4,'catch',1));
    for(const version of ['baseline','peak']){
      row[version]=await p.evaluate(args=>show(...args),[hour,version,cover,phase]);
      if(process.env.QUICK&&version==='baseline'&&fs.existsSync(folder+'/baseline-'+label+'.jpg'))continue;
      await p.screenshot({path:folder+'/'+version+'-'+label+'.jpg',quality:98});
    }
    console.log(label,row.baseline,row.peak);results.push(row);
  }
  console.log(sweep);assert.deepEqual(errors,[]);
  if(sweep)assert.ok(sweep.afternoon<2,'Afternoon brightness jump');
  assert.deepEqual(results[1].baseline,results[2].baseline);
  assert.notDeepEqual(results[1].peak,results[2].peak);
  assert.ok(results[9].peak[2]<60);
  fs.writeFileSync(folder+'/light.json',JSON.stringify({diff,rock,zones,sweep,results},null,2));
}finally{await browser.close()}
