const fs=require('fs')
process.chdir(require('node:path').join(__dirname, 'D1'))
const file=(name,s)=>fs.writeFileSync(name,s)
let a=fs.readFileSync('../CQ05/model.js','utf8')
a=a.replace(')-33+radius',')-35+radius').replace(')-37+radius',')-43+radius').replace('33-radius','35-radius').replace('37-radius','43-radius').replace(' return [x,y,z]}',` if(radius&&Math.abs(y)>=40&&Math.abs(x)<=14&&Math.abs(z)<=14){
 let m=Math.max(Math.abs(x),Math.abs(z));if(m>0){let k=m/Math.hypot(x,z);x*=k;z*=k}}
 return [x,y,z]}`).replace('fix=quad(30,30)','fix=quad(30.8,34)')
a=a.slice(0,a.indexOf('const front='))+`
const front=part('前壳','70 × 86 × 26 mm · PETG','上下折边各 3 mm，合拢后形成 Ø28 让位孔。两端保留金属连接件，壳体不承载。',139)
const rear=part('后壳与电池托','70 × 86 × 24 mm · PETG','导轨和挡边限制电池横移，右侧独立插头槽，紧固件与电池分区。',-118)
const ears=quad(28.8,20),sym=(...a)=>a.flatMap(x=>[-x,x])
const fmt=(p,r,a,b)=>p.map(([x,y])=>[x,y,r,a,b])
for(let f of [true,false]){
 let holes=f?[...fmt(fix,.85,0,10),...fmt(pcb,.85,13.6,22)]:[...fmt(fix,1.2,-25,0),...fmt(ears,.85,-19,-12)]
 let xs=[...sym(30,31,32,33,34,34.5,35,14,12,10,8,6,4,2,26.5,27.9),0],ys=[...sym(38,39,40,41,42,42.5,43,30)]
 xs.push(...(f?sym(17.4,22.6):[...sym(25.8),-24.3,12.3,13.8,23,15,22.5,24.1]))
 ys.push(...(f?[...sym(25.4,30.6),3,21]:[...sym(17,23,32.3,33.9),-29,0,16,24,29]))
 solid(f?front:rear,f?'#263637':'#354648',xs,ys,f?[0,2,4,6,8,10,12,13.6,14,22,23.6,26]:[-24,-21.6,-19,-15.5,-14,-12,-10,-8,-6,-4,-2,0],(x,y,z)=>{
 let X=abs(x),Y=abs(y)
 if(Y>40)return X>14||abs(z)>14
 if(X>32)return !(f&&x>0&&y>3&&y<21&&z>12&&z<22)
 if(X>27.9&&Y>30)return true
 if(f)return z>23.6||(z>13.6&&X>17.4&&X<22.6&&Y>25.4&&Y<30.6)
 if(z< -21.6)return true
 if(z< -12&&X>25.8&&Y>17&&Y<23)return true
 if(z> -15.5)return false
 let fence=(x> -25.8&&x< -24.3||x>12.3&&x<13.8)&&Y<32.3
 let stop=Y>32.3&&Y<33.9&&x> -25.8&&x<2
 let plug=x>22.5&&x<24.1&&y>0&&y<16
 return fence||stop||plug
 },holes,5)
}
const divider=part('绝缘隔板','63 × 72 × 1.5 mm · 含侧耳','四个侧耳落在独立支柱上，隔板下表面距电池名义 3.6 mm。右下方开过线缺口。',-33)
solid(divider,ivory,[...sym(26.5,31.5),23],[...sym(17,23,36),-30],[-12,-10.5],(x,y)=> (abs(x)<26.5||abs(y)>17&&abs(y)<23)&&!(x>23&&y< -30),fmt(ears,1.2,-13,-10))
const bat=part('锂聚合物电池','34 × 62 × 5 mm · 1,200 mAh','按 Adafruit #258 带保护电池试排。插头、线根和膨胀量另计；不靠压紧软包固定。',-67)
box(bat,'#c4cdd3',-6,0,-18.1,34,62,5,2)
box(bat,'#f2a73f',-6,28,-18.1,34,6,5,1)
box(bat,'#eef0ee',-6,0,-15.55,26,36,.1,1)
for(let i=0;i<7;i++)box(bat,dark,-10,10-i*2,-15.46,12-i%3*2,.6,.06)
`+a.slice(a.indexOf('const cell='))
a=a.replace('23.5,32,7','23.1,32,7').replace('22.99,2,4','22.58,2,4').replace(/for\(let i=0;i<3;i\+\+\)box\(badge[\s\S]*?const harness=/,`
const glyph={C:['111','100','100','100','111'],R:['110','101','110','101','101'],I:['1','1','1','1','1'],M:['10001','11011','10101','10001','10001'],P:['110','101','110','100','100'],Q:['1110','1010','1010','1110','0011'],U:['101','101','101','101','111'],E:['111','100','110','100','111'],S:['111','100','111','001','111'],T:['111','010','010','010','010'],D:['110','101','101','101','110'],1:['01','11','01','01','01']}
function label(s,x,y,d,c){
 for(const ch of s){
 let gl=glyph[ch]
 gl.forEach((l,i)=>{for(let j=0;j<l.length;j++)if(l[j]==='1')box(badge,c,x+j*d,y-i*d,26.02,d,d,.015)})
 x+=(gl[0].length+1.35)*d
 }}
label('CRIMPQUEST',-21.7,-26,1.02,ivory)
label('D1',14,34,.94,lime)
for(let i=0;i<3;i++){
 let x=-14+i*8,y=-1+i*2
 face(badge,lime,[x,y,26.03],[x+5.5,y,26.03],[x+12,y+14,26.03],[x+6.5,y+14,26.03])
}
const harness=`)
a=a.replaceAll('17.3,12.2,-16,','18,12.2,-16.8,').replace('17.3,4.6,-16,','18,4.6,-16.8,').replace('17.3,8,-12.95','18,8,-13.75').replace('x=16.3+i','x=17+i').replaceAll('32.9+i*1.7','34+i*1.7').replaceAll(',-16]',',-16.8]').replace(',-14.30,i%',',-15.46,i%').replace('红色表示实测正极','红色示意正极')
a=a.slice(0,a.indexOf('if(typeof module'))+`
const pads=part('电池固定胶带','2 × 9 × 44 × 1 mm','两条绝缘安装胶带提供面内保持力。材料、胶型和拆卸方法须经电池供应商确认。',-98)
for(let x of [-15,3])box(pads,'#f5ac50',x,0,-21.1,9,44,1,1.2)
const lock=part('隔板螺钉','4 × M2 · 名义长度 6 mm','紧固力经侧耳传入支柱，螺钉不穿过电池。实际底孔和扭矩需打样。',-17)
for(let [x,y] of ears){
 tube(lock,steel,[x,y,-16.5],[x,y,-10.5],.84)
 tube(lock,black,[x,y,-10.5],[x,y,-9.1],2,24)
 tube(lock,'#768992',[x,y,-9.1],[x,y,-9],.9,6)
}
const mount=part('单端定位垫','30 × 8 × 1 mm','仅上端定位，不跨接钢体两端。胶层厚度、贴附区和动态保持力待验证。',-9)
box(mount,dark,0,30,-10,30,8,1,1)
const cap=part('USB-C 防尘塞','5 × 20 × 12 mm · TPU 试样','可拔式遮盖件，侧孔 18 × 10 mm。未做防水、防丢或保持力验证。',139)
solid(cap,black,[31,35,36],[2,3.2,20.8,22],[11,12.2,21.8,23],(x,y,z)=>x>35||y>3.2&&y<20.8&&z>12.2&&z<21.8)
const bolts=part('合壳螺钉','4 × M2 · 名义长度 30 mm','从背部锁入前壳。头部突出 1.2 mm，长度需按实际紧固件复核。',-143)
for(let [x,y] of fix){
 tube(bolts,black,[x,y,-24],[x,y,6],.84,12)
 tube(bolts,black,[x,y,-25.2],[x,y,-24],1.98,24)
 tube(bolts,'#819594',[x,y,-25.24],[x,y,-25.2],.87,6)
}
const pb=part('载板螺钉','4 × M2 · 低头','低头螺钉与钢体之间需验证间隙并补充绝缘。',19)
for(let [x,y] of pcb){
 tube(pb,black,[x,y,12],[x,y,18],.84,12)
 tube(pb,black,[x,y,10.9],[x,y,12],1.95)
 tube(pb,steel,[x,y,10.85],[x,y,10.9],.86,6)
}
if(typeof module!='undefined')module.exports=parts
`
file('model.js',a)
for(let n of ['carrier.cjs','build.cjs']){
 let b=fs.readFileSync('../CQ05/'+n,'utf8').replaceAll('CQ05','D1').replaceAll('CrimpQuest-05','CrimpQuest-D1').replace("['ADC',-11,13,12.5,26.5]","['ADC',-11,13.5,13,26]").replace('console.log(report)',"exportPart(16,'USB-plug');console.log(report)")
 file(n,b)
}

