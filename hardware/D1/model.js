// mm. x right, y up the pull axis, z towards face. Node and browser share these triangles.
const parts=[],tri=(p,c,a,b,d)=>p.mesh.push([a,b,d,c])
function part(name,spec,note,d){let p={name,spec,note,d,mesh:[]};parts.push(p);return p}
const face=(p,c,a,b,d,e)=>{tri(p,c,a,b,d);tri(p,c,d,e,a)}
function box(p,c,x,y,z,w,h,t,r=0){
 let rim=[]
 for(let i=0;i<4;i++)for(let j=0;j<=(r?5:0);j++){
 let a=(i+j/5)*Math.PI/2
 rim.push([x+([1,-1,-1,1][i])*(w/2-r)+r*Math.cos(a),y+(i<2?1:-1)*(h/2-r)+r*Math.sin(a)])}
 let l=z-t/2,u=z+t/2
 rim.forEach((v,i)=>{let q=rim[(i+1)%rim.length],a=[...v,l],b=[...q,l],d=[...q,u],e=[...v,u]
 face(p,c,a,b,d,e);tri(p,c,[x,y,u],e,d);tri(p,c,[x,y,l],b,a)})
}
function tube(p,c,a,b,r,n=20){
 const unit=v=>v.map(x=>x/Math.hypot(...v)),cross=([x,y,z],[i,j,k])=>[y*k-z*j,z*i-x*k,x*j-y*i]
 let w=unit(b.map((x,i)=>x-a[i])),u=unit(cross(w,Math.abs(w[2])<.9?[0,0,1]:[1,0,0])),v=cross(w,u)
 let pt=(o,k)=>o.map((x,i)=>x+r*(u[i]*Math.cos(k*2*Math.PI/n)+v[i]*Math.sin(k*2*Math.PI/n)))
 for(let i=0;i<n;i++){let A=pt(a,i),B=pt(a,i+1),D=pt(b,i+1),E=pt(b,i);face(p,c,A,B,D,E);tri(p,c,a,B,A);tri(p,c,b,E,D)}
}
// Boundary mesher for orthogonal solids, with mapped circular bores and rounded outer corners
function solid(p,c,xs,ys,zs,test,holes=[],radius=0){
 let X=new Set(xs),Y=new Set(ys)
 for(let [x,y,r] of holes)for(let i=-4;i<=4;i++){X.add(x+i*r/4);Y.add(y+i*r/4)}
 let axes=[X,Y,new Set(zs)].map(s=>[...s].sort((a,b)=>a-b)),[xx,yy,zz]=axes
 function point(ijk){let [x,y,z]=ijk.map((i,k)=>axes[k][i])
 for(let [a,b,r] of holes){
 let u=x-a,v=y-b,m=Math.max(Math.abs(u),Math.abs(v))
 if(m>0&&m<=r+1e-6){let s=m/Math.hypot(u,v);return [a+u*s,b+v*s,z]}}
 if(radius){let u=Math.abs(x)-35+radius,v=Math.abs(y)-43+radius
 if(u>0&&v>0){let k=Math.max(u,v)/Math.hypot(u,v);x=Math.sign(x)*(35-radius+u*k);y=Math.sign(y)*(43-radius+v*k)}}
 if(radius&&Math.abs(y)>=40&&Math.abs(x)<=14&&Math.abs(z)<=14){
 let m=Math.max(Math.abs(x),Math.abs(z));if(m>0){let k=m/Math.hypot(x,z);x*=k;z*=k}}
 return [x,y,z]}
 let nx=xx.length-1,ny=yy.length-1,nz=zz.length-1,mask=new Uint8Array(nx*ny*nz)
 let idx=([i,j,k])=>(i*ny+j)*nz+k
 for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)for(let k=0;k<nz;k++){
 let t=[i,j,k], [x,y,z]=t.map((v,d)=>(axes[d][v]+axes[d][v+1])/2)
 mask[idx(t)]=test(x,y,z)&&!holes.some(([a,b,r,l,h])=>Math.abs(x-a)<r&&Math.abs(y-b)<r&&z>l&&z<h)}
 for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)for(let k=0;k<nz;k++){
 let t=[i,j,k];if(!mask[idx(t)])continue
 for(let d=0;d<3;d++)for(let s of [-1,1]){
 let q=t.slice();q[d]+=s;if(q[d]>=0&&q[d]<axes[d].length-1&&mask[idx(q)])continue
 let a=t.slice();if(s>0)a[d]++
 let b=a.slice(),e=a.slice();b[(d+1)%3]++;e[(d+2)%3]++;let f=b.slice();f[(d+2)%3]++
 face(p,c,...(s>0?[a,b,f,e]:[a,e,f,b]).map(point))
 }}
}
const abs=Math.abs,quad=(x,y)=>[[x,y],[-x,y],[x,-y],[-x,-y]],fix=quad(30.8,34),pcb=quad(20,28)
const dark='#20343d',black='#16242c',steel='#bdcbd1',gold='#f4c066',lime='#cefa60',ivory='#e4e9e6'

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
const cell=part('S 型测力传感器','50.8 × 76.2 × 19 · 300 kgf','实购台账外廓，DYLY-103 同规格参考合金钢。开槽、中心孔、线根及螺纹深度为示意。',0)
solid(cell,'#bac7cf',[-25.4,-19,19,25.4],[-38.1,-17,-14,14,17,38.1],[-9.5,9.5],(x,y)=>!(y>14&&y<17&&x<19||y< -14&&y> -17&&x> -19),[[0,0,10,-10,10]])
const ring=part('M12 吊环与锁母','M12 × 1.75 · 304 不锈钢吊环','仅螺纹与吊环材质按台账。环形、螺杆、螺母均示意，不计入机身尺寸。',0)
for(let s of [-1,1]){
 tube(ring,steel,[0,s*38.1,0],[0,s*48.1,0],10.95,6)
 tube(ring,'#8c9ba2',[0,s*48.1,0],[0,s*54,0],8)
 let V=(a,b)=>[(15+4.5*Math.cos(b))*Math.cos(a),s*(68+(15+4.5*Math.cos(b))*Math.sin(a)),s*4.5*Math.sin(b)]
 for(let i=0;i<100;i++)for(let j=0;j<36;j++){let a=i*Math.PI/50,b=j*Math.PI/18,h=Math.PI/50,k=Math.PI/18;face(ring,steel,V(a,b),V(a+h,b),V(a+h,b+k),V(a,b+k))}
}
const board=part('定制载板','48 × 64 × 1.6 · FR-4','双层板，四个 Ø2.4 孔，中心距 40 × 56。20 个分线焊盘，连接见 pads.csv。',35)
solid(board,'#16766d',[-24,24],[-32,32],[12,13.6],()=>true,pcb.map(([x,y])=>[x,y,1.2,11,14]))
for(let [x,y] of /*PADS*/[]) {tube(board,gold,[x,y,13.6],[x,y,13.68],.95,16);tube(board,dark,[x,y,13.68],[x,y,13.69],.45,12)}
const cpu=part('XIAO ESP32C3','21 × 17.8 · BLE 5','Seeed 113991054。平面尺寸来自官方，总高、USB 位置、天线和焊点等需按板本复测。',62)
box(cpu,black,13.5,12,14.8,21,17.8,1.2,.7)
box(cpu,steel,10,12,16.6,11,11,2.4,.8)
box(cpu,steel,20.5,12,17.1,9,9,3.4,.6)
box(cpu,black,25.05,12,17.1,.15,7.7,2.4)
box(cpu,'#84939c',25.14,12,17.1,.1,5.8,.65)
for(let i=0;i<7;i++)for(let y of [4,20])box(cpu,gold,5.88+2.54*i,y,15.45,1.45,1.5,.15,.3)
for(const q of new Set(cpu.mesh.flatMap(t=>t.slice(0,3))))q[2]+=1.2
const adc=part('CS1238 无焊针板','13 × 26 × 8 · 空间预算','通道 A，AINP1 / AINN1。示意板框及焊孔，尺寸和基准待所购 SKU 确认。',62)
box(adc,'#19538a',-11,13.5,15,13,26,1.6,.55)
box(adc,black,-11,15,16.7,4,8.7,1.8,.25)
for(let i=0;i<7;i++)for(let s of [-1,1])box(adc,steel,-11+s*2.55,11.19+1.27*i,16.1,1.2,.5,.5)
for(let i=0;i<5;i++)for(let y of [2,25]){
 let x=-16+2.5*i
 tube(adc,gold,[x,y,15.8],[x,y,15.9],.79,16)
 tube(adc,black,[x,y,15.9],[x,y,15.92],.45,16)}
for(let i=0;i<4;i++)box(adc,steel,-14+i*2,7,16.3,1,2,1)
const imu=part('六轴 IMU','25.3 × 17.8 × 4.6 · #4503','LSM6DS3TR-C，I²C 0x6A / 0x6B。用于机身倾斜和短时相对旋转。',62)
box(imu,'#493e83',0,-10,15,25.3,17.8,1.6,.6)
box(imu,black,0,-10,16.3,2.5,3,1,.15)
for(let x of [-10,10])box(imu,ivory,x,-10,17.3,5,6,3,.3)
for(let i=0;i<8;i++)tube(imu,gold,[-9+i*2.54,-17,15.8],[-9+i*2.54,-17,16],.75,10)
const ant=part('天线预留区','32 × 7 × 1 · 占位','仅作空间预留。随附天线和线缆须实测，金属邻近条件下需复测 BLE。',88)
box(ant,black,0,-24,23.1,32,7,1,1)
for(let i=0;i<6;i++)box(ant,gold,-12+i*4,-24,22.58,2,4,.02)
const badge=part('面盖标识','表面印刷 · 示意','非结构件，标识不计入外廓。',139)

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
const harness=part('电池线束与插头','1S · JST-PH 2P → BAT±','红色示意正极，深色表示负极。焊盘位置示意，按实板背面极性标记接线。拆解时线长随视图延展。',-67)
box(harness,'#fff7e6',18,12.2,-16.8,8,7.4,5.8,.6)
box(harness,'#d3dbd7',18,4.6,-16.8,8,7.6,5.6,.6)
box(harness,ivory,18,8,-13.75,4.3,6,.6,.4)
for(let i=0;i<2;i++){
 const c=i?'#151e2b':'#ee3524',x=17+i*2,y=-34.3+i*1.7,z=14.44
 const route=pts=>{for(let j=1;j<pts.length;j++)tube(harness,c,pts[j-1],pts[j],.54,12)}
 route([[7-i*2,30,-16.8],[7-i*2,34+i*1.7,-16.8],[x,34+i*1.7,-16.8],[x,15.5,-16.8]])
 route([[x,1,-16.8],[x,y+2,-16.8],[x+2,y,-16.8],[24.6,y,-16.8],[26.6,y,-14],[26.6,y,z-2],[26.6,y,z],[23.5+i*1.8,y,z],[23.5+i*1.8,-1-i*1.8,z],[18+i*2,-1-i*1.8,z],[18+i*2,8,z]])
 box(cpu,gold,18+i*2,8,15.31,1.6,2.7,.18,.2)
 tube(cpu,steel,[18+i*2,8,14.55],[18+i*2,8,15.35],.63,16)
}
for(let i=0;i<8;i++)box(bat,black,-12+i*1.4,-10,-15.46,i%3?.5:.95,6,.1)
for(let i=0;i<3;i++)box(cpu,'#929e9e',9,11+i,19.02,5-i,.32,.06)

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
