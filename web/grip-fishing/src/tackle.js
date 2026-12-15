import * as T from 'three';
import {clamp} from './game.js';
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
function grain(){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=384;
  const g=canvas.getContext('2d');
  g.fillStyle='#b4783d';g.fillRect(0,0,512,384);
  let seed=203;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<2700;i++){
    const x=rand()*512,y=rand()*384;
    g.fillStyle=i%4?'#54290625':'#ffd2814a';
    g.fillRect(x,y,.6+rand()*2,2+rand()*104);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}
function makeFloat(brass,steel){
  const group=new T.Group();
  const red=enamel(0xef390d,{emissive:0x550700}),cream=enamel(0xfff1c9);
  const black=enamel(0x122329),amber=enamel(0xffc600,{emissive:0x915000});
  const wood=enamel(0xfff0dc,{map:grain(),clearcoat:.68});
  // A turned pear body with continuous contour and material boundaries.
  const bands=[
    [.003,-.067,black],[.006,-.060,black],[.007,-.058,brass],
    [.009,-.054,black],[.014,-.044,wood],[.020,-.030,wood],
    [.023,-.020,wood],[.0236,-.017,black],[.024,-.015,cream],
    [.0243,-.013,black],[.0245,-.011,brass],[.0248,-.006,black],
    [.025,0,cream],[.0248,.006,cream],[.0243,.009,black],
    [.0232,.014,red],[.021,.020,red],[.017,.026,red],
    [.012,.030,red],[.007,.033,red],[.004,.034,brass]
  ];
  const curve=new T.LatheGeometry(bands.map(([x,y])=>new T.Vector2(x,y)),64);
  const mats=[red,black,cream,brass,wood];
  // LatheGeometry shares normals at the lacquer bands. Reorder indices to
  // batch equally coated faces without breaking the specular highlight.
  const idx=curve.getIndex().array,sorted=[];
  mats.forEach((mat,index)=>{
    const first=sorted.length;
    for(let j=0;j<64;j++)for(let i=0;i<bands.length-1;i++){
      if(bands[i+1][2]!==mat)continue;
      const k=6*((bands.length-1)*j+i);
      for(let a=0;a<6;a++)sorted.push(idx[k+a]);
    }
    curve.addGroup(first,sorted.length-first,index);
  });
  curve.setIndex(sorted);mesh(group,curve,mats);
  ferrule(group,black,-.101,-.066,.0025,.0034);
  ferrule(group,brass,-.102,-.097,.003);
  ring(group,-.105,.0032,.0009,steel);
  ferrule(group,black,.033,.123,.0041,.0032);
  const paint=[[.034,.039,.0047,brass],[.047,.058,.0042,amber],
    [.059,.061,.0042,cream],[.072,.079,.0041,cream],[.079,.096,.00415,red],
    [.096,.101,.00415,black],[.101,.107,.00425,amber],[.107,.137,.00465,red]];
  for(const [a,b,r,mat] of paint)ferrule(group,mat,a,b,r);
  mesh(group,new T.SphereGeometry(.00465,16,12),red,.137);
  ferrule(group,brass,.140,.143,.0025);
  ring(group,.146,.00365,.00095,steel);
  return group;
}

// A weighted streamer. The soft wing is built from tapered, individually
// curved barbs, all in one draw call. Eye, collar and ribbing are 3D parts.
function makeFly(brass,steel){
  const root=new T.Group(),fly=new T.Group();root.add(fly);
  const scarlet=enamel(0xb01b0a),silk=enamel(0x203730,{roughness:.6,clearcoat:.22});
  ring(fly,-.002,.002,.0006,steel);
  mesh(fly,new T.SphereGeometry(.0056,24,16),brass,-.009);
  ferrule(fly,scarlet,-.016,-.012,.0048);
  ferrule(fly,silk,-.039,-.016,.0026,.0044);
  const spiral=[];
  for(let i=0;i<=90;i++){
    const f=i/90,a=f*tau*7,r=.00452-.00175*f;
    spiral.push(new V(Math.cos(a)*r,-.016-f*.022,Math.sin(a)*r));
  }
  wire(fly,spiral,.00048,brass,96);
  wire(fly,[[0,-.037],[.0002,-.046],[.003,-.052],[.0105,-.054],
    [.016,-.051],[.018,-.044],[.017,-.038]].map(([x,y])=>new V(x,y,.0015)),.00094,steel);
  const pos=[],cols=[],idx=[];
  let seed=19;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const palette=[0x3e5644,0x1b3635,0x728055,0xe8ca87,0xe87727,0xc73a11,0xe5e3c6,0xfcb638];
  function barb(base,dx,dz,length,width,colour,barred){
    const start=pos.length/3;
    const c=new T.Color(colour).multiplyScalar(.64+rand()*.64),a=rand()*tau;
    for(let i=0;i<=8;i++){
      const f=i/8;
      const x=dx*(f+.27*Math.sin(Math.PI*f))+.0015*Math.sin(f*5+a);
      const z=dz*f+.0012*Math.sin(f*4+a);
      const r=width*(1-f**1.7),mult=barred&&i%3===2?.17:1;
      for(const sign of [-1,1]){
        pos.push(x+r*sign,base-f*length,z+sign*r*.53);
        cols.push(c.r*mult,c.g*mult,c.b*mult);
      }
      const k=start+i*2;
      if(i)idx.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  for(let i=0;i<99;i++){
    const tail=i<58,a=rand()*tau;
    const dx=tail?-.014-rand()*.015:Math.sin(a)*.019;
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
  const bob=makeFloat(brass,steel),fly=makeFly(brass,steel);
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
  const up=new V(0,1,0),axis=new V(),rest=new V(),release=new V();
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
  function place(t,state,time,force,surface,target,water,day){
    leader.material.opacity=.36+.31*day;
    const home=state==='home',casting=state==='cast',wait=state==='wait';
    const replay=state==='replay'||state==='blePreview';
    const held=home||casting,show=held||wait||replay;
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
    const castBack=casting?smooth(time/.36):0;
    const u=casting?clamp((time-.36)/.99):0;
    let tilt=-pendulum*2.1,pitch=.06*Math.cos(1.97*t),trailing=0;
    if(held){
      // Lift from the near pose, then follow the cast until lake contact.
      release.set(.42,2.02,-1.8);
      bob.position.lerpVectors(rest,release,castBack);
      if(u>0){
        bob.position.lerpVectors(release,surface,u);
        bob.position.y+=4.905*.99*.99*u*(1-u);
      }
      tilt+=castBack*(.16+.32*Math.sin(4.4*u));
      pitch-=castBack*(.81+.61*Math.sin(Math.PI*u));
      trailing=castBack;
      water.float(null);
    }else{
      const k=wait?time:8;
      const damping=Math.exp(-5.4*k);
      const nibble=wait?.038*Math.exp(-(((k-.99)/.082)**2))+.069*Math.exp(-(((k-1.42)/.083)**2))+.36*smooth((k-1.63)/.30):.055*force;
      bob.position.copy(surface);
      bob.position.y=.004+.016*drift-.114*damping*Math.sin(16*k)-nibble;
      tilt=.093*drift-.3*damping*Math.cos(13*k)-.16*nibble/.2;
      pitch=-.83*damping*Math.cos(11*k)+.065*Math.sin(t*3.2);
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
    axis.set(swing+.19*trailing,-1+.94*trailing,.91*trailing+.056*Math.cos(3*t)).normalize();
    end.copy(base).addScaledVector(axis,.133*scale);
    fly.position.copy(end);
    fly.rotation.set(.18*Math.cos(t*2.28)-trailing*1.21,.31*Math.sin(1.87*t),swing+.22+.56*trailing,'ZXY');
    fly.scale.setScalar(scale);
    connect(.0022*drift+.014*trailing,.014*trailing);
    target.copy(loop);
    return 1-castBack;
  }
  place.tow=tow;
  return place;
}
