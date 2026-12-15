import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
export function init(canvas,select){
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,2))
const scene=new T.Scene(),camera=new T.OrthographicCamera(-100,100,100,-100,1,1800)
const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(new RoomEnvironment(),.03).texture;scene.environmentIntensity=.72
const key=new T.DirectionalLight(0xfffaf4,1.6);key.position.set(-30,100,65);scene.add(key,new T.HemisphereLight(0xfffdf8,0xdce7ef,.52))
const ctl=new OrbitControls(camera,canvas);ctl.enablePan=false;ctl.minZoom=.5;ctl.maxZoom=4
const groups=Array.from({length:10},(_,i)=>{const g=new T.Group();g.userData.id=i;scene.add(g);return g})
let g=groups[1]
const dark=0x212b2e,edge=0x384649,orange=0xff531e,silver=0xb2bdbe,gold=0xe3ab47,pcb=0x095747,black=0x101516
const mats=new Map(),geos=new Map()
function mesh(geo,col,x,y,z,metal=0,rough=.55){
let k=[col,metal,rough].join();if(!mats.has(k))mats.set(k,new T.MeshStandardMaterial({color:col,metalness:metal,roughness:rough}))
let o=new T.Mesh(geo,mats.get(k));o.position.set(x,y,z);g.add(o);return o}
function box(x,y,z,w,h,d,c,r=0,m=0){let k=[w,h,d,r].join();if(!geos.has(k))geos.set(k,r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d));return mesh(geos.get(k),c,x,y,z,m)}
function cyl(x,y,z,r,h,c,axis='y',m=.45,n=32){let o=mesh(new T.CylinderGeometry(r,r,h,n),c,x,y,z,m,.34);if(axis==='x')o.rotation.z=Math.PI/2;if(axis==='z')o.rotation.x=Math.PI/2;return o}
function rect(w,d,r,x=0,z=0){let q=new T.Shape(),a=x-w/2,b=-z-d/2;q.moveTo(a+r,b);q.lineTo(a+w-r,b);q.quadraticCurveTo(a+w,b,a+w,b+r);q.lineTo(a+w,b+d-r);q.quadraticCurveTo(a+w,b+d,a+w-r,b+d);q.lineTo(a+r,b+d);q.quadraticCurveTo(a,b+d,a,b+d-r);q.lineTo(a,b+r);q.quadraticCurveTo(a,b,a+r,b);return q}
function hole(q,x,z,r){const h=new T.Path();h.absarc(x,-z,r,0,2*Math.PI,true);q.holes.push(h)}
function slab(q,y,h,c,m=0){let geo=new T.ExtrudeGeometry(q,{depth:h,bevelEnabled:false,curveSegments:12});geo.rotateX(-Math.PI/2);return mesh(geo,c,0,y,0,m,.38)}
function wire(arr,r,c){return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(arr.map(p=>new T.Vector3(...p))),24,r,9,false),c,0,0,0)}
function print(s,x,y,z,w,d,c='#fff'){let t=document.createElement('canvas');t.width=768;t.height=144;let a=t.getContext('2d');a.font='bold 106px Arial';a.textAlign='center';a.fillStyle=c;a.fillText(s,384,111,746);let map=new T.CanvasTexture(t);map.anisotropy=8;map.colorSpace=T.SRGBColorSpace;let o=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));o.position.set(x,y,z);o.rotation.x=-Math.PI/2;g.add(o)}
let screw=[];for(let x of [-15,46])for(let z of [-21,21])screw.push([x,z])
let lid=rect(106,50,4);lid.holes.push(rect(22,30,3,-38.5));screw.forEach(([x,z])=>hole(lid,x,z,1.2));slab(lid,19,2,dark)
box(-20,21.07,0,2,.14,39,orange,.05);print('CrimpQuest',10,21.1,-1,40,7);print('P H A S E    0 2    /    R 0 1',9,21.1,6,32,2.1,'#ffa578')
for(let i=0;i<5;i++)box(35+i*2,21.06,0,1,.12,11,edge,.05).rotation.y=-.32
g=groups[2]
for(let [x,z] of screw){cyl(x,17,z,1,8,0x687071);for(let i=0;i<15;i++)cyl(x,13.3+i*.4,z,1.05,.15,silver);cyl(x,22,z,1.9,2,0x889092,'y',.85);cyl(x,23.01,z,.87,.04,black,'y',0,6)}
g=groups[3]
let s=new T.Shape();s.moveTo(-12.5,-15.5);s.quadraticCurveTo(-12.5,-17.5,-10.5,-17.5);s.lineTo(12.5,-17.5);s.lineTo(12.5,-10);s.lineTo(-5,-10);s.bezierCurveTo(-7,-10,-7,-6.4,-5,-6.4);s.lineTo(12.5,-6.4);s.lineTo(12.5,15.5);s.quadraticCurveTo(12.5,17.5,10.5,17.5);s.lineTo(-12.5,17.5);s.lineTo(-12.5,10);s.lineTo(5,10);s.bezierCurveTo(7,10,7,6.4,5,6.4);s.lineTo(-12.5,6.4);s.closePath()
let geo=new T.ExtrudeGeometry(s,{depth:11.5,bevelThickness:.25,bevelSize:.22,bevelSegments:3});geo.rotateX(-Math.PI/2);mesh(geo,silver,-38.5,4.75,0,.86,.32)
box(-38.5,16.64,0,13,.28,11,black,.13);print('DYLY-107',-38.5,16.82,-1,10,2);print('200 kg',-38.5,16.82,2,8,1.5,'#e7bf81')
for(let f of [-1,1]){cyl(-38.5,10.5,17.75*f,4,.12,0x4c5050,'z');cyl(-38.5,10.5,17.83*f,3.45,.09,black,'z')}
cyl(-19.5,10.5,0,4.2,13,silver,'x',.8);cyl(-17,10.5,0,4.6,3,0x838885,'x',.8,6);cyl(-12,10.5,0,2.5,3,black,'x')
wire([[-12,10.5,0],[-10,10.5,0],[-8.5,12,0],[-7,14.7,0]],1.45,black)
;[0xe2401b,0x171a1c,0xf4eed5,0x189361].forEach((c,i)=>wire([[-7,14.7,0],[-5.5,15,i-1.5],[-4,13.35,(i-1.5)*2.54]],.35,c))
g=groups[4]
let x=39.5,z=-4
slab(rect(21,17.8,1,x,z),13,1.15,0x122732)
for(let i=-3;i<=3;i++)for(let f of [-1,1]){cyl(x+i*2.54,14.2,z+f*7.9,.9,.1,gold);cyl(x+i*2.54,14.26,z+f*7.9,.46,.1,black)}
box(38,15.1,z,10,1.94,11,0xabb6b9,.33,.8);print('XIAO',38,16.1,z-1,8,2.1,'#303739');print('nRF52840',38,16.1,z+1.4,8,1.3,'#303739')
box(49.1,15.83,z,7.6,3.3,9.2,silver,.89,.85);box(52.94,15.85,z,.1,2.5,8.3,black,.04);box(53,15.85,z,.14,.5,6.6,0x61686b)
box(30.5,14.8,z,1.8,1.4,7,0xeee5cc,.12);for(let i=0;i<5;i++)box(44.3,14.6,z-5+i*2,1,.9,1.2,i===0?orange:black,.14)
g=groups[5]
slab(rect(24,16,.7,12,0),13,1.2,0x113e62);box(12,15.25,0,5,2,5.7,black,.25);print('1237',12,16.29,0,4,1)
for(let i=0;i<4;i++)for(let f of [-1,1]){let zz=(i-1.5)*2.54;cyl(12+10.6*f,14.2,zz,.9,.16,gold);cyl(12+10.6*f,14.3,zz,.48,.1,black);box(12+f*3,14.6,zz/2,1.6,.45,.54,silver,.06);box(12+f*6,14.6,zz,1.8,.8,1,i%2?0xd5b580:black,.1)}
print('CS1237',12,14.3,-6,10,1.6);print('A+   A−',5,14.3,6,6,1.2)
g=groups[6];slab(rect(55,36,1.4,21.5),12,1,pcb)
for(let i=0;i<4;i++){cyl(-4,13.06,(i-1.5)*2.54,.93,.12,gold);cyl(-4,13.15,(i-1.5)*2.54,.5,.09,black)}
for(let i=0;i<8;i++){let a=8+i*1.95,b=15-i*.68;box(a,13.02,b/2,.23,.04,b,0x277e67);box((a+38)/2,13.02,b,38-a,.04,.2,0x277e67);cyl(38,13.06,b,.24,.1,gold)}
for(let i=0;i<6;i++){cyl(2+3*i,13.08,-14,1,.16,gold);box(32+i*2.5,13.48,7,1,.96,1.6,black,.1)}
print('CQ  /  REV 01',42,13.09,14,11,1.6);print('V    G   R    +    −   T',9.5,13.09,-11,17,1.3)
g=groups[7];let plate=new T.Shape();plate.moveTo(-6.5,-18.5);plate.lineTo(43.6,-18.5);plate.lineTo(43.6,-17.4);plate.lineTo(48.4,-17.4);plate.lineTo(48.4,-18.5);plate.lineTo(49.5,-18.5);plate.lineTo(49.5,18.5);plate.lineTo(48.4,18.5);plate.lineTo(48.4,17.4);plate.lineTo(43.6,17.4);plate.lineTo(43.6,18.5);plate.lineTo(-6.5,18.5);plate.closePath();slab(plate,10,.8,0xd49433);print('3240    /    0.8',21,10.85,0,24,3,'#875514')
g=groups[8];box(21.5,5.55,0,52.5,6.3,35,0xc3c8cc,1.15,.6);box(-2.65,5.55,0,4.2,6.34,34.95,0xe69f1e,.6,.3)
box(23,8.73,0,32,.06,20,0xe4e4df);print('FLY   603450',23,8.79,-3,26,3.6,'#353a40');print('3.7 V    1200 mAh    4.44 Wh',23,8.79,2.6,27,2,'#353a40')
for(let i=0;i<2;i++)wire([[-3,6,-13+i*2],[-8,6,-13+i*2],[-10,10,-13+i*2],[-8,14,-13+i*2],[-3,13.4,-13+i*2]],.55,i?black:0xe13b1a)
g=groups[9];slab(rect(106,50,4),0,2,edge)
let shadowTex=document.createElement('canvas');shadowTex.width=shadowTex.height=256
let ctx=shadowTex.getContext('2d');ctx.shadowColor='#1a211e';ctx.shadowBlur=18;ctx.fillStyle='#1a211e';ctx.fillRect(35,42,186,172)
let shade=new T.Mesh(new T.PlaneGeometry(142,73),new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowTex),transparent:true,opacity:.16,depthWrite:false}));shade.rotation.x=-Math.PI/2;scene.add(shade)
for(let f of [-1,1]){
box(12.5,10.5,f*24,77,17,2,edge,.65);cyl(50.3,10.5,22.4*f,2.45,17,edge,'y',0);box(-52.4,10.5,f*12,1.2,17,21,edge,.65)
box(18,6,f*18.65,47,8,1.3,edge,.25);box(21.5,11,f*19.4,44,2,1.6,edge,.25)
for(let a of [2,35])box(a,11.42,f*18.25,6,1.16,2,edge,.2)
if(f===1){box(-26.5,3.3,13,4,2.6,5,orange,.28);box(-25.2,8,13,1.6,10,5,orange,.28)}}
box(-52.4,10.5,0,1.2,17,5,edge);box(52,7.25,0,2,10.5,45,edge,.45)
for(let [zz,d] of [[-16.5,12],[12.5,20]])box(52,15.75,zz,2,6.5,d,edge,.45)
for(let [a,b] of screw){cyl(a,10.5,b,2.7,17,edge,'y',0);cyl(a,18.92,b,1.7,.2,gold);cyl(a,19.04,b,1,.1,black)}
for(let a of [-6.25,49.25])for(let side of [-1,1])box(a,4.8,side*5,1.5,5.6,6,edge,.3)
for(let a of [0,13,26,39])box(a,2.2,0,6,.4,31,0x151a1e,.08)
const moves=[[0,0,0],[0,51,0],[0,69,0],[-23,4,0],[6,32,1],[-6,32,1],[0,16,0],[0,-2,0],[0,-20,0],[0,-40,0]]
const centers=groups.map(o=>new T.Box3().setFromObject(o).getCenter(new T.Vector3()))
let target=new T.Vector3(),dir=new T.Vector3(106,146,245)
function view(v){let vec=v==='plan'?[0,300,.01]:v==='front'?[0,0,300]:dir.toArray();camera.position.copy(target).add(new T.Vector3(...vec).normalize().multiplyScalar(400));camera.zoom=1;ctl.update()}
view('iso')
let w,h
function size(){w=canvas.clientWidth;h=canvas.clientHeight;renderer.setSize(w,h,false)}
size()
function render(t,id,solo,labels){
let b=new T.Box3(),tmp=new T.Box3()
groups.forEach((o,i)=>{o.visible=!!i&&(!solo||id===i);o.position.fromArray(moves[i]).multiplyScalar(t);if(o.visible)b.union(tmp.copy(bounds[i]).translate(o.position))})
let old=target.clone();b.getCenter(target);camera.position.add(target.clone().sub(old));ctl.target.copy(target);ctl.update()
const dim=b.getSize(new T.Vector3()),scale=Math.min((w*(labels&&!solo?(w<550?.73:.69):.9))/(Math.hypot(dim.x,dim.z)),(h-(w<550?176:199))/(Math.hypot(dim.y,dim.z)+dim.x*.12))
const dx=w/scale/2,dy=h/scale/2,offset=(w<550?10:-5)/scale;camera.left=-dx;camera.right=dx;camera.top=dy+offset;camera.bottom=-dy+offset;camera.updateProjectionMatrix()
shade.position.set(2,groups[9].position.y-1,1);shade.visible=!solo&&camera.position.y>target.y+8;shade.material.opacity=.19-t*.07
renderer.render(scene,camera)
return groups.map((o,i)=>{let p=centers[i].clone().add(o.position);if(i===2)p.set(46,22+69*t,-21);if(i===1)p.x=-21;if(i===6){p.x=1;p.z=14};if(i===9){p.x=37;p.z=24}if(i===3){p.x=-38.5-23*t;p.y=16.6};p.project(camera);return [(p.x+1)*w/2,(1-p.y)*h/2]})
}
const bounds=groups.map(o=>new T.Box3().setFromObject(o))
let start;const ray=new T.Raycaster()
canvas.addEventListener('pointerdown',e=>start=[e.clientX,e.clientY])
canvas.addEventListener('pointerup',e=>{if(!start||Math.hypot(start[0]-e.clientX,start[1]-e.clientY)>4)return;let r=canvas.getBoundingClientRect();ray.setFromCamera({x:(e.clientX-r.left)/w*2-1,y:1-(e.clientY-r.top)/h*2},camera);let hit=ray.intersectObjects(groups.filter(o=>o.visible),true)[0];if(hit)select(hit.object.parent.userData.id)})
return {render,view,size,ctl,groups}
}
