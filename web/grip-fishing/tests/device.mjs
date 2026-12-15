// End-to-end test against a synthetic GATT peripheral. No radio or hardware required.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parse} from '../src/input.js';
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']});
try{
  const p=await browser.newPage({viewport:{width:900,height:600}});
  const errors=[];p.on('pageerror',err=>{console.error(err);errors.push(err.message)});
  await p.addInitScript(()=>{
    const events=window.commands=[];
    let timer;
    function fake(){
      const device=new EventTarget(),data=new EventTarget();
      const control={service:{device},async writeValueWithResponse(bytes){
        events.push(bytes[0]);
        if(bytes[0]===0x65){
          let us=0;
          timer=setInterval(()=>{
            const v=data.value=new DataView(new ArrayBuffer(18));
            v.setUint8(0,1);v.setUint8(1,16);
            for(let i=2;i<=10;i+=8){
              v.setFloat32(i,1.5,true);v.setUint32(i+4,us,true);us+=25000;
            }
            if(window.badDelta!=null){
              v.setUint32(14,v.getUint32(6,true)+window.badDelta,true);
              v.setFloat32(10,9,true);
              window.badDelta=null;
            }
            data.dispatchEvent(new Event('characteristicvaluechanged'));
          },50);
        }else if(bytes[0]===0x66)clearInterval(timer);
      }};
      data.startNotifications=async()=>{};
      device.gatt={
        connected:false,
        connect:async function(){this.connected=true;return this},
        getPrimaryService:async()=>({getCharacteristic:async id=>id.startsWith('7e4e1702')?data:control}),
        disconnect(){clearInterval(timer);this.connected=false;device.dispatchEvent(new Event('gattserverdisconnected'))}
      };
      window.drop=()=>device.gatt.disconnect();return device;
    }
    Object.defineProperty(navigator,'bluetooth',{value:{requestDevice:async()=>fake()}});
  });
  await p.goto(new URL('../index.html',import.meta.url).href);
  const click=async id=>p.locator('#'+id).click();
  await click('sources');await p.locator('[data-mode=ble]').click();await click('connect');await click('tare');
  await p.locator('#scale').fill('3');await click('useDevice');await click('cast');
  await p.getByText('保持张力',{exact:true}).waitFor();
  await p.evaluate(()=>window.drop());await p.locator('#pauseTitle').waitFor();
  assert.equal(await p.locator('#pauseTitle').innerText(),'设备已断开');
  await p.getByText('重新连接',{exact:true}).waitFor();await click('resume');
  await click('connect');await click('useDevice');await click('resume');
  for(const delta of [0,-1,250001]){
    await p.waitForTimeout(300);
    await p.evaluate(d=>{window.badDelta=d},delta);
    await p.locator('#pauseTitle').waitFor();
    assert.equal(await p.locator('#pauseTitle').innerText(),'测量数据中断');
    await p.getByText('继续',{exact:true}).waitFor();
    await click('resume');
  }
  await p.waitForTimeout(600);await click('pauseBtn');
  const download=p.waitForEvent('download');
  await click('log');const f=await download;
  const rows=parse(fs.readFileSync(await f.path(),'utf8'));
  assert(rows.length>10&&rows.every(v=>v.kg===1.5));
  assert.equal(rows.filter((v,i)=>i&&v.us-rows[i-1].us>250000).length,4);
  await click('quit');await p.waitForTimeout(300);
  assert.deepEqual(await p.evaluate(()=>window.commands),[101,100,101,102]);
  assert.deepEqual(errors,[]);
  console.log('PASS: synthetic MVP preview, tare, fight, disconnect, reconnect, resume, CSV segments and stop',rows.length);
}finally{await browser.close()}
