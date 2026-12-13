const fs=require('fs'),parts=require('./model.js')
process.chdir(__dirname)
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'')
let html=read('viewer.html').replace('/*THUMBS*/[]',read('thumbs.json')).replace('/*SCHEM*/',read('Battery.svg')).replace('/*MODEL*/',read('model.js').replace('/*PADS*/[]',read('pads.json')))
for(let a of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(a[1])
fs.writeFileSync('CrimpQuest-D1.html',html)
let report=[]
function exportPart(i,file){
 let m=parts[i].mesh.filter(a=>(i!=2||a[3]=='#e4e9e6')&&(i!=6||a[3]=='#16766d')),edges=new Map(),vol=0,buf=Buffer.alloc(84+50*m.length)
 let min=[Infinity,Infinity,Infinity],max=min.map(x=>-x)
 buf.writeUInt32LE(m.length,80)
 m.forEach(([a,b,c],k)=>{
 let pts=[a,b,c]
 for(let j=0;j<3;j++){
 let v=pts[j],u=pts[(j+1)%3]
 min=min.map((x,d)=>Math.min(x,v[d]));max=max.map((x,d)=>Math.max(x,v[d]))
 let key=[v,u].map(v=>v.map(x=>Math.round(1e5*x)).join(','))
 let e=key.slice().sort().join('|'),s=edges.get(e)||[0,0];s[0]++;s[1]+=key[0]<key[1]?1:-1;edges.set(e,s)}
 let [x,y,z]=b.map((v,d)=>v-a[d]),[u,v,t]=c.map((v,d)=>v-a[d]),n=[y*t-z*v,z*u-x*t,x*v-y*u],l=Math.hypot(...n)
 if(l<1e-10)throw Error('degenerate '+k)
 vol+=n.reduce((s,x,j)=>s+x*a[j],0)/6
 ;[...n.map(x=>x/l),...a,...b,...c].forEach((v,j)=>buf.writeFloatLE(v,84+50*k+j*4))
 })
 let bad=[...edges.values()].filter(([n,s])=>n!==2||s!==0)
 if(bad.length||vol<=0)throw Error(file+' '+bad.length+' '+vol)
 let dims=max.map((x,j)=>+(x-min[j]).toFixed(4))
 report.push([file,...dims,m.length,vol.toFixed(2),bad.length].join(','))
 fs.writeFileSync(file+'.stl',buf)
}
;['Front','Rear','Divider',null,null,null,'PCB-fit'].forEach((s,i)=>s&&exportPart(i,s))
exportPart(16,'USB-plug');console.log(report);fs.writeFileSync('mesh-check.csv','part,x_mm,y_mm,z_mm,triangles,volume_mm3,bad_edges\n'+report.join('\n'))
// 1:1 review drawing and KiCad mechanical handoff. Origin is carrier centre.
let k='(kicad_pcb (version 20240108) (generator "CrimpQuest") (general (thickness 1.6)) (paper "A4") (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (36 "B.SilkS" user "b.silkscreen") (37 "F.SilkS" user "f.silkscreen") (44 "Edge.Cuts" user))\n'
let svg='<svg xmlns="http://www.w3.org/2000/svg" width="78mm" height="94mm" viewBox="-39 -47 78 94"><rect x="-39" y="-47" width="78" height="94" fill="white"/><g font-family="Arial" font-size="2.2" fill="#163c40" text-anchor="middle"><text y="-40">D1   /   FRONT    •    mm    /    1:1</text><text y="-36">48 × 64    •    4 × Ø2.4    •    40 × 56</text>'
for(let [name,x,y,w,h] of [['',0,0,48,64],['XIAO',13.5,12,21,17.8],['ADC',-11,13.5,13,26],['IMU',0,-10,25.3,17.8],['ANT ZONE',0,-24,32,7]]){
 let l=x-w/2,t=-y-h/2
 k+='(gr_rect (start '+(100+l)+' '+(100+t)+') (end '+(100+l+w)+' '+(100+t+h)+') (stroke (width 0.1) (type default)) (fill none) (layer "'+(name?'F.SilkS':'Edge.Cuts')+'"))\n'
 svg+='<rect x="'+l+'" y="'+t+'" width="'+w+'" height="'+h+'" stroke="#126f67" fill="'+(name?'#dcede8':'white')+'" stroke-width=".15"/><text x="'+x+'" y="'+(-y+.6)+'">'+name+'</text>'
 if(name)k+='(gr_text "'+name+'" (at '+(100+x)+' '+(100-y)+') (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))\n'
}
for(let x of [-20,20])for(let y of [-28,28]){
 k+='(gr_circle (center '+(100+x)+' '+(100+y)+') (end '+(101.2+x)+' '+(100+y)+') (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts"))\n'
 svg+='<circle cx="'+x+'" cy="'+y+'" r="1.2" stroke="#122e32" fill="none" stroke-width=".12"/>'
}
fs.writeFileSync('D1-mechanical.kicad_pcb',k+')')
fs.writeFileSync('PCB-1to1.svg',svg+'<path d="M-10 38h20m-20 -1v2m20 -2v2" stroke="black" stroke-width=".2"/><text y="43">20 mm check   /   mechanical only</text></g></svg>')
