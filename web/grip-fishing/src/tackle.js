import * as T from 'three';
import {clamp} from './game.js';
import {castPosition} from './cast.js';
import {floatFinish} from './float-finish.js';
import {wornMetal} from './finish.js';
const V=T.Vector3, tau=2*Math.PI;
const smooth=x=>T.MathUtils.smoothstep(x,0,1);
const enamel=(color,props={})=>new T.MeshPhysicalMaterial({
  color,clearcoat:.85,clearcoatRoughness:.17,roughness:.32,metalness:.04,...props
});
function mesh(parent,geo,mat,y=0){
  const o=new T.Mesh(geo,mat);parent.add(o);o.position.y=y;return o;
}
function ring(parent,y,r,thick,mat){
  return mesh(parent,new T.TorusGeometry(r,thick,10,32),mat,y);
}
function ferrule(parent,mat,y0,y1,r,rTop=r){
  return mesh(parent,new T.CylinderGeometry(rTop,r,y1-y0,32),mat,(y0+y1)/2);
}
function wire(parent,path,r,mat,n=48){
  const curve=new T.CatmullRomCurve3(path);
  return mesh(parent,new T.TubeGeometry(curve,n,r,8,false),mat);
}
export function makeFloat(brass=enamel(0xd3a252,{metalness:.84}),steel=enamel(0xa4a8a8,{metalness:.9})){
  const group=new T.Group();
  const red=enamel(0xef390d,{emissive:0x550700}),cream=enamel(0xfff1c9);
  const black=enamel(0x122329),amber=enamel(0xffc600,{emissive:0x915000});
  const profile=[[.003,-.067],[.0058,-.061],[.009,-.054],[.014,-.044],
    [.020,-.030],[.023,-.020],[.0246,-.010],[.025,0],[.0243,.009],
    [.0231,.014],[.021,.020],[.017,.026],[.012,.030],[.007,.033],[.004,.034]];
  const spline=new T.SplineCurve(profile.map(([x,y])=>new T.Vector2(x,y)));
  const body=new T.LatheGeometry(spline.getPoints(54),64);
  const {position,uv}=body.attributes;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)+.25,(position.getY(i)+.067)/.101);
  mesh(group,body,floatFinish());
  // Recessed seats, brass lips and thread wraps at both ends of the blank.
  const binding=enamel(0x573220,{clearcoat:.39,roughness:.56});
  for(const [y,rad,step] of [[-.071,.0035,-.00078],[.039,.0044,.00087]]){
    const turns=[];
    for(let i=0;i<=104;i++){
      const a=tau*i/16;
      turns.push(new V(rad*Math.cos(a),y+i*step/16,rad*Math.sin(a)));
    }
    wire(group,turns,.00052,binding,104);
  }
  ferrule(group,brass,-.070,-.064,.004,.0054);
  ferrule(group,brass,.0319,.036,.0078,.0047);
  ring(group,.033,.0063,.00069,brass).rotation.x=Math.PI/2;
  ring(group,-.062,.0058,.0007,brass).rotation.x=Math.PI/2;
  ferrule(group,black,-.101,-.066,.0025,.0034);
  ferrule(group,brass,-.102,-.097,.003);
  ring(group,-.105,.00325,.00094,steel);
  ferrule(group,brass,-.093,-.0915,.00287);
  ferrule(group,black,.033,.123,.0041,.0032);
  const paint=[[.034,.039,.0047,brass],[.047,.058,.0042,amber],
    [.059,.061,.0042,cream],[.072,.079,.0041,cream],[.079,.096,.00415,red],
    [.096,.101,.00415,black],[.101,.107,.00425,amber],[.107,.137,.00465,red]];
  for(const [a,b,r,mat] of paint)ferrule(group,mat,a,b,r);
  mesh(group,new T.SphereGeometry(.00465,16,12),red,.137);
  ferrule(group,brass,.139,.144,.0036,.0024);
  ring(group,.146,.00365,.00095,steel);
  return group;
}

// Use arc length for both the taper and the wear map, keeping abrasion
// on the bend when the lure swings. The final section narrows to a point.
function hook(fly,steel){
  const path=[[0,-.036,0],[.00015,-.045,.0005],[.0025,-.052,.001],
    [.008,-.0555,.0013],[.0155,-.0546,.0016],[.020,-.050,.0019],
    [.0208,-.044,.0022],[.0195,-.037,.0026],[.0164,-.0308,.0032]];
  const curve=new T.CatmullRomCurve3(path.map(p=>new V(...p)));
  const tube=new T.TubeGeometry(curve,72,1,12,false);
  const {position,normal}=tube.attributes,center=new V();
  for(let i=0;i<=72;i++){
    const u=i/72;
    curve.getPointAt(u,center);
    const r=.00114*(1+.09*Math.sin(u*Math.PI))*(1-.985*Math.max(0,(u-.75)/.25)**1.35);
    for(let j=0;j<=12;j++){
      const k=i*13+j;
      position.setXYZ(k,center.x+normal.getX(k)*r,center.y+normal.getY(k)*r,center.z+normal.getZ(k)*r*.86);
    }
  }
  tube.computeVertexNormals();
  // Smooth the duplicated vertices along the UV seam.
  for(let i=0;i<=72;i++){
    const k=i*13;
    center.set(normal.getX(k)+normal.getX(k+12),normal.getY(k)+normal.getY(k+12),normal.getZ(k)+normal.getZ(k+12)).normalize();
    for(const j of [k,k+12])normal.setXYZ(j,center.x,center.y,center.z);
  }
  mesh(fly,tube,steel);
  const barb=mesh(fly,new T.ConeGeometry(.00065,.0042,10),steel);
  barb.position.set(.0181,-.0387,.0025);barb.rotation.z=2.54;
}

// A weighted streamer. The soft wing is built from tapered, individually
// curved barbs, all in one draw call. Eye, collar and ribbing are 3D parts.
export function makeFly(){
  const root=new T.Group(),fly=new T.Group();root.add(fly);
  const steel=wornMetal(),brass=wornMetal(true);
  const scarlet=new T.MeshStandardMaterial({color:0x973520,roughness:.74});
  const silk=enamel(0x203730,{roughness:.6,clearcoat:.22});
  ring(fly,-.002,.00235,.00072,steel);
  mesh(fly,new T.SphereGeometry(.0056,40,24),brass,-.009);
  const wrap=[];
  for(let i=0;i<=100;i++){
    const a=i/100*tau*5,r=.00438+.00012*Math.sin(3*a+.7);
    wrap.push(new V(Math.cos(a)*r,-.0121-i*.000041,Math.sin(a)*r));
  }
  wire(fly,wrap,.00055,scarlet,125);
  ferrule(fly,silk,-.039,-.016,.0026,.0044);
  const spiral=[];
  for(let i=0;i<=90;i++){
    const f=i/90,a=f*tau*7,r=.00452-.00175*f;
    spiral.push(new V(Math.cos(a)*r,-.016-f*.022,Math.sin(a)*r));
  }
  wire(fly,spiral,.00048,brass,96);
  hook(fly,steel);
  const pos=[],cols=[],idx=[];
  let seed=19;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const palette=[0x3e5644,0x193632,0x647145,0xc9ab6d,0xcd652b,0xb63a15,0xd5c89c,0xdb9024];
  function barb(base,dx,dz,length,width,colour,barred){
    const c=new T.Color(colour),a=rand()*tau;
    // Narrow fibres share a sweeping curve but separate at their free ends.
    // Keep them in one opaque mesh, avoiding alpha sorting on the pendulum.
    for(let j=0;j<4;j++){
      const start=pos.length/3,spread=(j-1.5)*width;
      const extent=length*(.79+.23*rand()),tint=.48+rand()*.63;
      const drift=.004*(rand()-.5),curl=rand()*tau;
      for(let i=0;i<=14;i++){
        const f=i/14,u=f*extent/length;
        const x=dx*(u+.27*Math.sin(Math.PI*u))+.0015*Math.sin(u*5+a)
          +spread*(.28+1.27*f)+.00068*Math.sin(u*12+curl)*f;
        const z=dz*u+.0016*Math.sin(u*4+a)+drift*f;
        const r=(.000045+.23*width)*(1-f**1.6);
        const mult=tint*(.57+.55*f)*(barred&&(i+1)%5<2?.29:1)*(.8+.32*rand());
        for(const sign of [-1,1]){
          pos.push(x+r*sign,base-f*extent,z+sign*r*Math.cos(a+u*3));
          cols.push(c.r*mult,c.g*mult,c.b*mult);
        }
        const k=start+i*2;
        if(i)idx.push(k-2,k-1,k,k,k-1,k+1);
      }
    }
  }
  for(let i=0;i<99;i++){
    const tail=i<58,a=rand()*tau;
    const dx=tail?-.014-rand()*.015:Math.sin(a)*.014-.002;
    const dz=(tail?.011:.016)*Math.cos(a);
    const length=tail?.047+rand()*.032:.018+rand()*.018;
    barb(-.014-rand()*.002,dx,dz,length,.00045+rand()*.0013,
      palette[Math.floor(rand()*palette.length)],i%3===0);
  }
  const geo=new T.BufferGeometry();geo.setIndex(idx);
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(cols,3));geo.computeVertexNormals();
  mesh(fly,geo,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.69}));
  return root;
}

export function tackle(scene,camera){
  const brass=enamel(0xe7a944,{roughness:.23,metalness:.86});
  const steel=enamel(0x9da6a8,{roughness:.19,metalness:.93});
  const bob=makeFloat(brass,steel),fly=makeFly();
  scene.add(bob,fly);
  const lineGeo=new T.BufferGeometry();
  const knots=new T.BufferAttribute(new Float32Array(3*17),3);
  lineGeo.setAttribute('position',knots);
  const leader=new T.Line(lineGeo,new T.LineBasicMaterial({color:0xe2efec,transparent:true,opacity:.82}));
  leader.frustumCulled=false;scene.add(leader);
  const swivel=new T.Group();scene.add(swivel);
  ring(swivel,.005,.0028,.00065,steel);
  ring(swivel,-.005,.0028,.00065,steel);
  ferrule(swivel,brass,-.0035,.0035,.0026);
  const end=new V(),base=new V(),point=new V(),loop=new V();
  const up=new V(0,1,0),axis=new V(),rest=new V(),impact=new V();
  let wasCasting=false,hookWet=false;
  const visibility=(show,withFly)=>{
    bob.visible=show;
    fly.visible=show&&withFly;
    leader.visible=swivel.visible=show;
  };
  function connect(slack,drop){
    for(let i=0;i<=16;i++){
      const v=i/16;
      point.lerpVectors(base,end,v);
      point.x+=Math.sin(v*Math.PI)*slack;
      point.y-=Math.sin(v*Math.PI)*drop;
      knots.setXYZ(i,point.x,point.y,point.z);
      if(i===5)swivel.position.copy(point);
    }
    knots.needsUpdate=true;
    axis.subVectors(base,end).normalize();
    swivel.quaternion.setFromUnitVectors(up,axis);
  }
  const sizeAt=z=>1+1.04*smooth((-z-2)/10);
  // Use the current rod tip to keep the rig on the taut line during a jump.
  function tow(tip,target){
    const reveal=smooth((target.y-.015)/.17);
    if(!reveal)return;
    const scale=sizeAt(target.z);
    end.copy(target);
    axis.subVectors(tip,target).normalize();
    // A little residual lift as the body rolls out of the water.
    axis.y+=.24*reveal;
    axis.normalize();
    // The cast pays out the leader that was gathered for the near pose.
    bob.position.copy(end).addScaledVector(axis,.83+.108*scale);
    bob.position.y-=.68*(1-reveal);
    bob.scale.setScalar(scale);
    bob.quaternion.setFromUnitVectors(up,axis);
    base.copy(bob.position).addScaledVector(axis,-.108*scale);
    loop.copy(bob.position).addScaledVector(axis,.149*scale);
    visibility(true,false);
    connect(0,0);
    if(loop.y>0)target.copy(loop);
  }
  function place(t,state,time,force,surface,target,water,day,motion){
    leader.material.opacity=.36+.31*day;
    const home=state==='home',casting=state==='cast',wait=state==='wait';
    const replay=state==='replay'||state==='blePreview';
    const held=home||casting,show=held||wait||replay;
    if(!wasCasting)hookWet=false;
    wasCasting=casting;
    place.touch=null;
    visibility(show,held);
    if(!show){water.float(null);return 0}
    const width=camera.aspect;
    const narrow=smooth((1.29-width)/.52);
    // Leave space for the two-line title and controls on portrait screens.
    const small=innerWidth<=720 && width<1.45;
    const room=small?Math.max(.26,.67-(170+.154*innerWidth)/innerHeight):1;
    const z=small?Math.max(1.05,.49/room):.88+.16*narrow;
    const pendulum=.034*Math.sin(2.2*t)+.012*Math.sin(t*3.12);
    const center=small?.59-(.22+.15/z):.064+.158*narrow;
    rest.set((.047+narrow*.057)*width*z+pendulum*(1-.65*narrow),
      camera.position.y+center*z+.007*Math.sin(t*1.7),-z);
    const drift=.5*Math.sin(t*3.75)+.31*Math.sin(t*2.13+.88)+.19*Math.sin(t*5.27);
    let tilt=-pendulum*2.1,pitch=.06*Math.cos(1.97*t);
    if(held){
      if(casting){
        castPosition(bob.position,time,rest,surface);
        tilt=tilt*motion.ready+motion.roll;
        pitch=pitch*motion.ready+motion.pitch;
      }else bob.position.copy(rest);
      water.float(null);
    }else{
      const k=wait?time:8;
      const damping=Math.exp(-5.4*k);
      const nibble=wait?.038*Math.exp(-(((k-.99)/.082)**2))+.069*Math.exp(-(((k-1.42)/.083)**2))+.36*smooth((k-1.63)/.30):.055*force;
      bob.position.copy(surface);
      bob.position.y=.004+.006*damping+.016*drift*(1-damping)-.114*damping*Math.sin(16*k)-nibble;
      tilt=.093*drift*(1-damping)+.10*damping*Math.cos(13*k)-.16*nibble/.2;
      pitch=-.72*damping*Math.cos(11*k)+.065*Math.sin(t*3.2)*(1-damping);
    }
    // Keep the indicator legible at casting distance without enlarging the rig
    // in front of the player. Both line ends follow the attachment rings.
    const scale=sizeAt(bob.position.z);
    bob.scale.setScalar(scale);
    bob.rotation.set(pitch,.18*Math.sin(t*1.55),tilt,'ZXY');
    base.set(0,-.108*scale,0).applyQuaternion(bob.quaternion).add(bob.position);
    loop.set(0,.149*scale,0).applyQuaternion(bob.quaternion).add(bob.position);
    if(wait||replay){
      if(loop.y<=0){water.float(null);visibility(false,false);return 0}
      water.float(bob.position,loop,scale);
      // The lake occludes the rest of the rig after landing.
      leader.visible=swivel.visible=false;
      target.copy(loop);
      return 0;
    }
    const swing=-pendulum*2.4+.105*Math.sin(t*3.55);
    const follow=casting?motion.ready:1;
    const pitchFly=(casting?motion.trail:0)+.056*Math.cos(3*t)*follow;
    const rollFly=(casting?motion.yaw:0)+swing*follow;
    axis.set(Math.sin(rollFly)*Math.cos(pitchFly),-Math.cos(rollFly)*Math.cos(pitchFly),-Math.sin(pitchFly));
    end.copy(base).addScaledVector(axis,casting?motion.length:.133);
    if(casting&&!hookWet&&end.y<.056*scale){
      impact.copy(end);impact.y=.004;
      place.touch=impact;hookWet=true;
    }
    fly.position.copy(end);
    fly.rotation.set(pitchFly+.12*Math.cos(t*2.28)*follow,.31*Math.sin(1.87*t),rollFly+.22*follow,'ZXY');
    fly.scale.setScalar(scale);
    connect(.0022*drift+.005*(1-follow),casting?motion.slack:.014);
    target.copy(loop);
    return follow;
  }
  place.tow=tow;
  return place;
}
