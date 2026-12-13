const fs=require('fs'),vm=require('vm'),zlib=require('zlib'),assert=require('assert')
process.chdir(__dirname)
const code=Array.from(fs.readFileSync('CrimpQuest-04.html','utf8').matchAll(/<script>([\s\S]*?)<\/script>/g),a=>a[1]).join('\n')
let image,el={},w=930,h=774
const ctx={createImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:i=>image=i}
const env={document:{getElementById:id=>el[id]??={clientWidth:w,clientHeight:h,getContext:()=>ctx,classList:{toggle(){}}}},ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>fn(500),performance:{now:()=>0},devicePixelRatio:1}
vm.createContext(env);vm.runInContext(code,env)
let inspect=q=>vm.runInContext(q,env)
assert(inspect('ids.filter(i=>i>=0).length')>10000)
function preview(){
 let bytes=Buffer.alloc((w*4+1)*h)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=4*(y*w+x);for(let j=0;j<4;j++)bytes[y+1+i+j]=image.data[i+3]?image.data[i+j]:[228,236,233,255][j]}
 const int=n=>{let b=Buffer.alloc(4);b.writeUInt32BE(n);return b},chunk=(name,b)=>{let data=Buffer.concat([Buffer.from(name),b]);return Buffer.concat([int(b.length),data,int(zlib.crc32(data))])}
 fs.writeFileSync('Assembly.png',Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([int(w),int(h),Buffer.from([8,6,0,0,0])])),chunk('IDAT',zlib.deflateSync(bytes)),chunk('IEND',Buffer.alloc(0))]))
}
preview()
el.closeV.onclick();assert.equal(inspect('expl'),0);el.openV.onclick();assert.equal(inspect('expl'),1)
for(let i=0;i<12;i++){
 inspect('sel='+i);el.solo.onclick();assert(inspect('ids.includes('+i+')'));el.all.onclick();el.hide.disabled=false;inspect('toggle('+i+')');assert(!inspect('mask['+i+']'));el.all.onclick()
}
el.reset.onclick();el.frontV.onclick();el.sideV.onclick();el.backV.onclick();console.log('OK • 12 parts, isolate, remove, restore, exploded, closed, views')
