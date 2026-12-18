import * as T from 'three';
import {clamp} from './game.js';
import {blank,cork,winding} from './finish.js';
import {rodRain} from './rod-rain.js';
const V=T.Vector3,Y=new V(0,1,0),P=Math.PI;
const metal=(color,metalness=.62,roughness=.29)=>new T.MeshStandardMaterial({color,metalness,roughness});
function part(parent,geo,mat,x=0,y=0,z=0){
  const mesh=new T.Mesh(geo,mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
}
function cylinder(root,mat,r,h,y,r2=r,x=0,z=0){
  return part(root,new T.CylinderGeometry(r2,r,h,32),mat,x,y,z);
}
function bridge(root,mat,a,b,r){
  const obj=cylinder(root,mat,r,a.distanceTo(b),0);
  obj.position.lerpVectors(a,b,.5);obj.quaternion.setFromUnitVectors(Y,b.clone().sub(a).normalize());return obj;
}
function handle(black,brass,silver){
  const h=new T.Group();
  const grip=cork();
  cylinder(h,black,.020,.52,.02);
  cylinder(h,grip,.028,.19,-.145,.025);
  const lathe=[[.024,.114],[.026,.119],[.026,.124],[.025,.14],[.0215,.177],[.021,.194],[.0215,.218],[.021,.226]];
  part(h,new T.LatheGeometry(lathe.map(v=>new T.Vector2(...v)),48),grip);
  for(let i=0;i<12;i++)cylinder(h,i===1||i===10?brass:black,.021,.002,.037+i*.0031);
  for(const [y,r,len,m] of [
    [-.043,.027,.018,black],[.076,.023,.031,black],[.102,.024,.022,silver],
    [.117,.026,.007,brass],[.226,.022,.012,black],[.236,.020,.006,brass],
    [.249,.017,.021,black],[.261,.014,.004,silver]
  ])cylinder(h,m,r,len,y);
  for(let i=0;i<7;i++)cylinder(h,i===2?brass:black,.02455,.002,.08+.0038*i);
  // Local +Y follows the rod. Reel and handle rotate about different axes.
  bridge(h,silver,new V(0,.03,.012),new V(0,-.018,.094),.011);
  bridge(h,black,new V(0,.044,.015),new V(0,-.004,.09),.008);
  const reel=new T.Group();h.add(reel);reel.position.set(0,0,.102);
  part(reel,new T.SphereGeometry(.05,30,18),black,0,-.008).scale.set(.78,1.5,.96);
  const spindle=new T.Group();reel.add(spindle);
  for(const [y,r,len,m] of [
    [.04,.057,.03,black],[.054,.058,.004,silver],[.064,.05,.016,black],
    [.071,.049,.007,brass],[.093,.042,.04,metal(0x949d82,.25)],
    [.113,.05,.005,brass],[.118,.046,.006,black],[.126,.027,.011,silver],[.134,.022,.008,black]
  ])cylinder(reel,m,r,len,y);
  for(let i=0;i<15;i++)cylinder(reel,silver,.0425,.0006,.076+.00235*i);
  const wire=new T.CatmullRomCurve3([new V(-.06,.045,0),new V(-.062,.1,0),new V(-.03,.135,-.041),new V(.036,.133,-.04),new V(.063,.09,0),new V(.06,.04,0)]);
  part(spindle,new T.TubeGeometry(wire,40,.0025,8,false),silver);
  for(const side of [-1,1]){
    bridge(spindle,black,new V(side*.05,.034,0),new V(side*.062,.095,0),.007);
    part(spindle,new T.SphereGeometry(.009),brass,side*.062,.094);
    for(const [r,x,m] of [[.034,.03,silver],[.029,.035,black],[.016,.04,brass],[.011,.044,black]]){
      cylinder(reel,m,r,.01,0,r,side*x).rotation.z=P/2;
    }
  }
  const crank=new T.Group();reel.add(crank);
  bridge(crank,silver,new V(-.044,0,0),new V(-.097,.056,.016),.008);
  bridge(crank,black,new V(-.094,.055,.016),new V(-.122,.086,.017),.0085);
  part(crank,new T.SphereGeometry(.018),black,-.138,.086,.017).scale.x=1.58;
  return {h,spindle,crank};
}
function strand(root,count,color,alpha){
  const geo=new T.BufferGeometry();
  const attr=new T.BufferAttribute(new Float32Array(count*3),3);
  geo.setAttribute('position',attr);
  const obj=new T.Line(geo,new T.LineBasicMaterial({color,opacity:alpha,transparent:true,depthWrite:false}));
  attr.line=obj;
  obj.frustumCulled=false;root.add(obj);return attr;
}
export function rod(parent,camera){
  const scene=new T.Group();scene.name='rod';parent.add(scene);
  const black=metal(0x1b252c,.68,.28),brass=metal(0xda9b4e,.86,.25),silver=metal(0xb1b7bd,.86,.22);
  const {h,spindle,crank}=handle(black,brass,silver);scene.add(h);
  const count=64,wrap=winding(),ceramic=metal(0x1b1c26,.38,.18);
  const radius=u=>.003+.011*(1-u)**1.3;
  const guides=[.20,.37,.53,.67,.79,.89,.96,1].map(u=>{
    u=Math.round(u*count)/count;
    const g=new T.Group();scene.add(g);
    const r=radius(u),eye=.006+.020*(1-u)**2;
    cylinder(g,wrap,r+.0016,.053,0);
    for(let sign of [-1,1]){
      cylinder(g,brass,r+.002,.0036,sign*.024);
      cylinder(g,silver,r+.002,.0012,sign*.0195);
      bridge(g,silver,new V(0,sign*.024,r),new V(0,0,r+.009),.00165);
    }
    const offset=r+eye+.007;
    part(g,new T.TorusGeometry(eye,.0021,8,24),silver,0,0,offset).rotation.x=P/2;
    part(g,new T.TorusGeometry(eye-.002,.0017,8,24),ceramic,0,0,offset).rotation.x=P/2;
    return {g,u,offset};
  });
  const thread=strand(scene,guides.length+1,0xe9e8cf,.77), line=strand(scene,42,0xfff8e4,.87);
  const points=Array.from({length:count+1},()=>new V());
  const updateBlank=blank(scene,points,radius);
  scene.traverse(o=>{
    if(o.isMesh)o.material.defines.FISHING_ROD=1;
  });
  const droplets=rodRain(scene,h,points,radius);
  const axis=new V(),base=new V(),end=new V(),p=new V(),tip=new V();
  const normal=new V(),cross=new V(),basis=new T.Matrix4(),down=new V(0,-1,0);
  function align(obj,v){
    cross.crossVectors(v,down).normalize();normal.crossVectors(cross,v);
    obj.quaternion.setFromRotationMatrix(basis.makeBasis(cross,v,normal));
  }
  function screen(out,x,y,z){
    const k=2*z*Math.tan(camera.fov*P/360);
    out.set((x-.5)*k*camera.aspect,camera.position.y+(.59-y)*k,-z);
  }
  return function(t,dt,target,load,lift,shake,reel,stow,ready,tow,env,motion,live){
    const {day}=env.light;
    const a=Math.min(1,camera.aspect/1.65), drift=Math.sin(.94*t)*.004;
    const side=clamp(target.x/-target.z,-.42,.42);
    screen(base,.5+.346/a+stow*.52,.826+drift+stow*.25,.62);
    screen(end,.5+.055/a+side*.27+lift*.16+stow*.68,
      .367+drift*2+load*.112-lift*.47+shake*.021+stow*.38-ready*.165,2.94);
    const bend=(.048+.45*load+shake*.016)*(1-lift*.8);
    for(let i=0;i<=count;i++){
      const u=i/count;
      p.lerpVectors(base,end,u);
      p.y+=bend*u*(1-u*u);
      p.x-=bend*.24*u*(1-u);
      points[i].copy(p);
    }
    updateBlank();
    h.position.copy(base);align(h,axis.subVectors(points[1],base).normalize());
    droplets(env,live);
    crank.rotation.x+=dt*reel*6;spindle.rotation.y+=dt*reel*12;
    p.set(0,.122,.06).applyQuaternion(h.quaternion).add(base);
    thread.setXYZ(0,p.x,p.y,p.z);
    guides.forEach(({g,u,offset},i)=>{
      const j=Math.round(u*count);
      g.position.copy(points[j]);align(g,axis.subVectors(points[j],points[j-1]).normalize());
      tip.set(0,0,offset).applyQuaternion(g.quaternion).add(g.position);
      thread.setXYZ(i+1,tip.x,tip.y,tip.z);
    });
    thread.needsUpdate=true;
    if(tow)tow(tip,target);
    let sag=Math.min(.31,Math.max(.015,(tip.y-target.y)*.10))*(1-clamp(load*1.97))*(1-.91*ready);
    if(motion){
      // Limit slack by the projected span, especially when the tackle
      // crosses the tip in depth. A long 3D curve can double back on screen.
      const span=Math.hypot(tip.x/tip.z-target.x/target.z,
        (tip.y-camera.position.y)/tip.z-(target.y-camera.position.y)/target.z);
      sag=Math.min(sag+motion.sag,.23*span*Math.min(-tip.z,-target.z));
    }
    for(let i=0;i<42;i++){
      const u=i/41;
      p.lerpVectors(tip,target,u);
      p.y-=sag*4*u*(1-u);
      if(motion)p.x-=.11*sag*4*u*(1-u);
      line.setXYZ(i,p.x,p.y,p.z);
    }
    thread.line.material.opacity=.26+.32*day;
    line.line.material.opacity=(.37+.38*day)*(1-.22*ready)*(1-clamp(stow*1.9));
    line.needsUpdate=true;
  };
}
