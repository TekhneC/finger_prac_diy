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
 if(radius){let u=Math.abs(x)-33+radius,v=Math.abs(y)-37+radius
 if(u>0&&v>0){let k=Math.max(u,v)/Math.hypot(u,v);x=Math.sign(x)*(33-radius+u*k);y=Math.sign(y)*(37-radius+v*k)}}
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
const abs=Math.abs,quad=(x,y)=>[[x,y],[-x,y],[x,-y],[-x,-y]],fix=quad(30,30),pcb=quad(20,28)
const dark='#20343d',black='#16242c',steel='#bdcbd1',gold='#f4c066',lime='#cefa60',ivory='#e4e9e6'
const front=part('前壳','66 × 74 × 26 · PETG','设计尺寸。板柱与前壳一体，右侧 USB 开窗 18 × 10。左侧为出线预留口。',139)
const rear=part('后壳','66 × 74 × 22 · PETG','设计尺寸。背面四孔用于合壳。上下敞开，避让受力端。',-104)
for(let f of [true,false]){
 let p=f?front:rear,holes=fix.map(([x,y])=>[x,y,f?.85:1.2,-23,9])
 if(f)holes.push(...pcb.map(([x,y])=>[x,y,.85,13.6,22]))
 let sym=v=>v.flatMap(a=>[a,-a])
 solid(p,f?'#38525c':'#47606a',sym([33,32.5,32,31.5,31,30.5,30,28.2,27,22.5,17.5]),[...sym([37,36.5,36,35.5,35,34.5,34,31.5,30.5,25.5]),-10,10,3,21],f?[0,9,12,13.6,22,24,26]:[-22,-20,-12,-10.5,-8,0],
 (x,y,z)=>{let side=abs(x)>27 && !(x>27&&x<28.2&&y< -31.5&&y> -35.5&&z<22&&z> -20) && !(x<0&&abs(y)<10&&abs(z)<8+(f?1:0)) && !(x>0&&y>3&&y<21&&z>12&&z<22)
 return side||(f?z>24||z>13.6&&abs(abs(x)-20)<2.5&&abs(abs(y)-28)<2.5:z< -20||z< -12&&abs(x)>22.5&&abs(y)<30.5)},holes,3)
}
const divider=part('隔板与单端贴片','53.6 × 70 × 1.5 · PETG','隔板贴合后壳两侧台阶。上端一处 30 × 8 × 1 弹性贴片为定位提案，需确认避开应变区。',-33)
solid(divider,ivory,[-26.8,23,26.8],[-35,-30,35],[-12,-10.5],(x,y)=>!(x>23&&y< -30))
box(divider,dark,0,30,-10,30,8,1,1)
const bat=part('锂聚合物电池','34 × 62 × 5 · 1,200 mAh','Adafruit #258 标称包体。含保护电路，右侧为两针插头预留空间。电池仓净深 8，禁止靠合壳压紧。',-67)
box(bat,'#c4cdd3',-5,0,-17,34,62,5,2)
box(bat,'#f2a73f',-5,28,-17,34.1,6,5.1,1)
box(bat,'#eef0ee',-5,0,-14.42,26,36,.13,1)
for(let i=0;i<7;i++)box(bat,dark,-10,10-i*2,-14.3,12-i%3*2,.6,.12)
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
box(ant,black,0,-24,23.5,32,7,1,1)
for(let i=0;i<6;i++)box(ant,gold,-12+i*4,-24,22.99,2,4,.02)
const badge=part('面盖标识','表面印刷 · 示意','非结构件，标识不计入外廓。',139)
for(let i=0;i<3;i++)box(badge,lime,-18+i*5,15+i*2,26.02,3,7+i*4,.04,.9)
for(let i=0;i<5;i++)box(badge,'#8aa5ac',17+i*1.8,-26,26.02,.6,3,.04)
const harness=part('电池线束与插头','1S · JST-PH 2P → BAT±','红色表示实测正极，深色表示负极。焊盘位置示意，按实板背面极性标记接线。拆解时线长随视图延展。',-67)
box(harness,'#fff7e6',17.3,12.2,-16,8,7.4,5.8,.6)
box(harness,'#d3dbd7',17.3,4.6,-16,8,7.6,5.6,.6)
box(harness,ivory,17.3,8,-12.95,4.3,6,.6,.4)
for(let i=0;i<2;i++){
 const c=i?'#151e2b':'#ee3524',x=16.3+i*2,y=-34.3+i*1.7,z=14.44
 const route=pts=>{for(let j=1;j<pts.length;j++)tube(harness,c,pts[j-1],pts[j],.54,12)}
 route([[7-i*2,30,-16],[7-i*2,32.9+i*1.7,-16],[x,32.9+i*1.7,-16],[x,15.5,-16]])
 route([[x,1,-16],[x,y+2,-16],[x+2,y,-16],[24.6,y,-16],[26.6,y,-14],[26.6,y,z-2],[26.6,y,z],[23.5+i*1.8,y,z],[23.5+i*1.8,-1-i*1.8,z],[18+i*2,-1-i*1.8,z],[18+i*2,8,z]])
 box(cpu,gold,18+i*2,8,15.31,1.6,2.7,.18,.2)
 tube(cpu,steel,[18+i*2,8,14.55],[18+i*2,8,15.35],.63,16)
}
for(let i=0;i<8;i++)box(bat,black,-12+i*1.4,-10,-14.30,i%3?.5:.95,6,.1)
for(let i=0;i<3;i++)box(cpu,'#929e9e',9,11+i,19.02,5-i,.32,.06)
if(typeof module!='undefined')module.exports=parts
