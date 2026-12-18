// Tap the rain and master gain nodes inside the test browser only.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']});
try{
  const p=await browser.newPage({viewport:{width:960,height:600}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(dest,...rest){
      const result=connect.call(this,dest,...rest);
      if(dest instanceof AudioDestinationNode)window.master=this;
      if(this instanceof AudioBufferSourceNode&&this.buffer?.numberOfChannels===2&&this.loop){
        const analyser=this.context.createAnalyser();
        window.rainNode=dest;
        dest.connect(analyser);
        const data=new Float32Array(analyser.fftSize);
        window.level=()=>{
          analyser.getFloatTimeDomainData(data);
          return Math.sqrt(data.reduce((s,x)=>s+x*x,0)/data.length);
        };
      }
      return result;
    };
  });
  await p.goto(new URL('../index.html',import.meta.url).href);
  await p.click('#weather');await p.click('[data-condition=rain]');
  await p.waitForFunction(()=>window.rainNode?.gain.value>.32&&window.level()>.007);
  const wet=await p.evaluate(()=>window.level());
  await p.click('#volume');await p.waitForFunction(()=>window.master.gain.value<.001);
  await p.click('#volume');await p.waitForFunction(()=>window.master.gain.value>.6);
  await p.click('#weather');await p.click('[data-condition=clear]');
  await p.waitForFunction(()=>window.rainNode.gain.value<.001&&window.level()<.0002);
  const dry=await p.evaluate(()=>window.level());
  console.log('Rain RMS, wet and dry',wet,dry);
  assert.ok(wet>dry*30);
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
