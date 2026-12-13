const fs=require('fs')
process.chdir(__dirname)
let k=fs.readFileSync('CQ05-mechanical.kicad_pcb','utf8').slice(0,-1).replace('(44 "Edge.Cuts"','(38 "B.Mask" user "b.mask") (39 "F.Mask" user "f.mask") (44 "Edge.Cuts"')
let svg=fs.readFileSync('PCB-1to1.svg','utf8').split('</g>')[0]
const nets=['','GND','3V3','SCLK','DOUT','SCL','SDA','AINP1','AINN1']
nets.forEach((name,i)=>k+='(net '+i+' "'+name+'")\n')
let table=['ref,net,x_mm,y_mm,wire_to'],pads=[],lines=[]
function pad(name,x,y,n,to){
 let net=nets[n]
 pads.push([x,y,n,name]);table.push([name,net,x,y,to].join(','))
 k+='(footprint "CQ:Wire" (layer "F.Cu") (at '+(100+x)+' '+(100-y)+') (attr through_hole) (fp_text reference "'+name+'" (at 0 0) (layer "F.SilkS") hide (effects (font (size 0.65 0.65) (thickness 0.11)))) (fp_text value "'+net+'" (at 0 0) (layer "F.SilkS") hide (effects (font (size 0.65 0.65) (thickness 0.11)))) (pad "1" thru_hole circle (at 0 0) (size 1.9 1.9) (drill 0.9) (layers "*.Cu" "*.Mask") (net '+n+' "'+net+'")))\n'
}
;['GND','3V3','D2','D3','D5','D4'].forEach((s,i)=>pad('X'+(i+1),3*i,24,i+1,'XIAO '+s))
;['VCC','GND','SCLK','DOUT'].forEach((s,i)=>pad('A'+(i+1),-3,21-i*3,[2,1,3,4][i],'CS1238 '+s))
;['SCL','SDA','GND','VIN'].forEach((s,i)=>pad('I'+(i+1),15,-i*3,[5,6,1,2][i],'4503 '+s))
;['red','black','white','green'].forEach((s,i)=>pad('J'+(i+1),-21,7-i*3,[2,1,7,8][i],'Bridge '+s))
pad('A5',-15,-3,7,'CS1238 AINP1');pad('A6',-15,-6,8,'CS1238 AINN1')
function wire(n,...path){
 let layer=n===2?'B.Cu':'F.Cu',w=n<3?.55:.3
 for(let i=1;i<path.length;i++){
 let [x,y]=path[i-1],[a,b]=path[i]
 lines.push([x,y,a,b,n,w,layer])
 k+='(segment (start '+(100+x)+' '+(100-y)+') (end '+(100+a)+' '+(100-b)+') (width '+w+') (layer "'+layer+'") (net '+n+'))\n'
 svg+='<path d="M'+x+' '+(-y)+'L'+a+' '+(-b)+'" stroke="'+(n===2?'#c76130':n===1?'#425268':'#17797d')+'" stroke-width="'+w+'"/>'
 }}
wire(3,[-3,15],[3,15],[6,18],[6,24])
wire(4,[-3,12],[6,12],[9,15],[9,24])
wire(5,[12,24],[12,3],[15,0])
wire(6,[15,24],[17,22],[17,-1],[15,-3])
wire(7,[-21,1],[-19,1],[-15,-3])
wire(8,[-21,-2],[-19,-2],[-15,-6])
wire(2,[3,24],[3,21],[-3,21],[-21,21],[-21,7])
wire(2,[3,21],[3,-7],[5,-9],[15,-9])
wire(1,[0,24],[0,18],[-3,18],[-18,18],[-18,4],[-21,4])
wire(1,[-21,4],[-22.8,4],[-22.8,-10],[-20.8,-12],[10,-12],[10,-8],[12,-6],[15,-6])
// Ground zone excludes the area under the proposed antenna.
k+='(zone (net 1) (net_name "GND") (layer "B.Cu") (hatch edge 0.5) (connect_pads (clearance 0.35)) (min_thickness 0.25) (fill yes (thermal_gap 0.35) (thermal_bridge_width 0.4)) (polygon (pts (xy 76.6 68.6) (xy 123.4 68.6) (xy 123.4 118) (xy 76.6 118))))\n'
for(let [x,y,n,name] of pads)svg+='<circle cx="'+x+'" cy="'+(-y)+'" r=".95" fill="#d29420"/><circle cx="'+x+'" cy="'+(-y)+'" r=".45" fill="white"/><text font-size="1.15" x="'+(x+(x===-21||x===15?2:-2))+'" y="'+(-y+(y===24?-1.6:.4))+'">'+name+'</text>'
// Sample trace centres every <=0.05 mm and compare foreign nets, mounting holes and edges.
let gap=Infinity
function dist(x,y,[a,b,c,d]){let u=c-a,v=d-b,t=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)/(u*u+v*v)));return Math.hypot(x-a-t*u,y-b-t*v)}
function check(x,y,r,n,layer){
 gap=Math.min(gap,24-Math.abs(x)-r,32-Math.abs(y)-r,Math.hypot(Math.abs(x)-20,Math.abs(y)-28)-1.2-r)
 for(let [u,v,j] of pads)if(j!==n)gap=Math.min(gap,Math.hypot(x-u,y-v)-r-.95)
 for(let line of lines)if(line[4]!==n&&(!layer||layer===line[6]))gap=Math.min(gap,dist(x,y,line)-r-line[5]/2)
}
for(let [x,y,n] of pads)check(x,y,.95,n)
for(let [x,y,a,b,n,w,l] of lines){let m=Math.ceil(20*Math.hypot(x-a,y-b));for(let j=0;j<=m;j++)check(x+(a-x)*j/m,y+(b-y)*j/m,w/2,n,l)}
for(let n=1;n<nets.length;n++){
 let nodes=pads.filter(p=>p[2]===n).map(p=>p.slice(0,2).join()),seen=new Set([nodes[0]])
 for(let j=0;j<lines.length;j++)for(let [x,y,a,b,m] of lines)if(n===m){let u=[x,y].join(),v=[a,b].join();if(seen.has(u)||seen.has(v)){seen.add(u);seen.add(v)}}
 if(nodes.some(p=>!seen.has(p)))throw Error('open '+n)
}
console.log('8 nets connected; sampled gap before fill',gap)
if(gap<.25)throw Error('clearance')
fs.writeFileSync('CQ05-wire.kicad_pcb',k+')')
fs.writeFileSync('pads.csv',table.join('\n'))
fs.writeFileSync('PCB-routing.svg',svg+'</g></svg>')
fs.writeFileSync('pads.json',JSON.stringify(pads))
