const fs=require('fs'),vm=require('vm'),zlib=require('zlib'),assert=require('assert')
process.chdir(__dirname)
const code=Array.from(fs.readFileSync('CrimpQuest-D1.html','utf8').matchAll(/<script>([\s\S]*?)<\/script>/g),a=>a[1]).join('\n')
let image,el={},w=930,h=774
const ctx={save(){},translate(){},rotate(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){},restore(){},createImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:i=>image=i}
const env={window:{innerWidth:1340,innerHeight:850,matchMedia:()=>({matches:false})},document:{getElementById:id=>el[id]??={setAttribute(k,v){this[k]=v},dataset:{},clientWidth:w,clientHeight:h,getContext:()=>ctx,classList:{toggle(){}}}},ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>fn(500),performance:{now:()=>0},devicePixelRatio:1}
let inspect=new Function(...Object.keys(env),code+'\nreturn q=>eval(q)')(...Object.values(env))
assert(inspect('ids.filter(i=>i>=0).length')>10000)
function preview(file='Assembly.png'){
 let bytes=Buffer.alloc((w*4+1)*h)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=4*(y*w+x);for(let j=0;j<4;j++)bytes[y+1+i+j]=j===3?255:Math.round([228,236,233][j]+(image.data[i+j]-[228,236,233][j])*image.data[i+3]/255)}
 const int=n=>{let b=Buffer.alloc(4);b.writeUInt32BE(n);return b},chunk=(name,b)=>{let data=Buffer.concat([Buffer.from(name),b]);return Buffer.concat([int(b.length),data,int(zlib.crc32(data))])}
 fs.writeFileSync(file,Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([int(w),int(h),Buffer.from([8,6,0,0,0])])),chunk('IDAT',zlib.deflateSync(bytes)),chunk('IEND',Buffer.alloc(0))]))
}
preview()
el.power.onclick();preview('Power.png');el.reset.onclick();
el.closeV.onclick();assert.equal(inspect('expl'),0);el.openV.onclick();assert.equal(inspect('expl'),1)

function row(i){el.list.onclick({target:{closest:q=>({dataset:{i}})}})}
for(let i=0;i<13;i++){
 inspect('sel='+i);el.solo.onclick();assert(inspect('ids.includes('+i+')'));el.all.onclick()
 row(i);assert(!inspect('mask['+i+']'));assert.equal(el['row'+i]['aria-pressed'],'false')
 row(i);assert(inspect('mask['+i+']'));assert.equal(el['row'+i]['aria-pressed'],'true')
}
row(4);el.power.onclick();el.assembly.onclick();assert(!inspect('mask[4]'));el.show.onclick();el.undo.onclick();assert(!inspect('mask[4]'))
el.reset.onclick();el.frontV.onclick();el.sideV.onclick();el.backV.onclick()
env.window.innerWidth=390;env.window.innerHeight=844;el.cv.clientWidth=390;el.cv.clientHeight=380;el.reset.onclick()
assert(inspect('ids.includes(4)'));row(4);assert(!inspect('ids.includes(4)'))

el.reset.onclick()
for(let i=0;i<13;i++)if(inspect('mask['+i+']'))row(i)
assert(!el.empty.hidden);el.restore.onclick();assert(el.empty.hidden);assert(inspect('mask.every(Boolean)'))
row(3);el.measure.onclick();el.sideV.onclick();assert(inspect('showMM'));el.assembly.onclick();assert(!inspect('mask[3]'))
el.undo.onclick();assert(inspect('showMM'));el.reset.onclick()
const main=fs.readFileSync('CrimpQuest-D1.html','utf8')
assert(!main.includes('/*MODEL*/')&&!main.includes('/*THUMBS*/'))
assert.equal((main.match(/data:image\/png;base64,/g)||[]).length,13)
assert(!main.includes('id=hide>移除'))
console.log('OK: empty, restore, dimensions, thumbnails;  13 parts, row toggle, undo, isolate, return, mobile canvas, views')