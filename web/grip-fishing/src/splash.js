import * as T from 'three';
import {clamp} from './game.js';

const V=T.Vector3,tau=Math.PI*2,g=9.81,up=new V(0,1,0);
// A thin sheet leaves the perimeter of the cavity and tears into tapered
// fingers. Velocity varies around the rim and follows the impacting object.
function sheet(scene,{sprayLight,skyLight}){
  const n=156,depth=8,geo=new T.BufferGeometry(),idx=[],uv=[];
  const positions=new T.BufferAttribute(new Float32Array((n+1)*(depth+1)*3),3);
  for(let i=0;i<=n;i++)for(let j=0;j<=depth;j++){
    uv.push(i/n,j/depth);
    const k=i*(depth+1)+j;
    if(i&&j)idx.push(k-depth-2,k-depth-1,k,k-depth-2,k,k-1);
  }
  geo.setAttribute('position',positions);geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  const mat=new T.ShaderMaterial({
    uniforms:{sprayLight,skyLight,fade:{value:1},seed:{value:0},age:{value:0}},side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`varying vec2 st;varying vec3 view;
      void main(){
        st=uv;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        view=-mv.xyz;gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 st;varying vec3 view;uniform float fade,seed,age;
      uniform vec4 sprayLight,skyLight;
      void main(){
        float angle=6.283185*st.x;
        float lace=sin(angle*19.+seed+st.y*3.)*.31+sin(angle*33.-st.y*1.8)*.2+sin(angle*48.+st.y*3.)*.16;
        float edge=smoothstep(.83,1.,st.y);
        float cut=sin(angle*51.+st.y*13.-age*4.)*.27+sin(angle*89.-st.y*5.)*.3;
        float holes=smoothstep(.01,.29,lace+cut+st.y*.31+age*.27-.24);
        vec3 water=mix(vec3(.036,.234,.29),vec3(.95,.97,1.),clamp(.24+lace+edge,0.,1.));
        water+=vec3(.14,.08,.03)*max(0.,-cos(angle));
        // The moving sheet supplies its own normals. Only a few wet folds
        // align with the moon, while the interior transmits the dark lake.
        float day=sprayLight.x,moon=sprayLight.y;
        vec3 N=normalize(cross(dFdx(view),dFdy(view)));
        vec3 V=normalize(view);
        vec3 L=normalize(vec3(sprayLight.zw,-.78));
        float fresnel=pow(max(0.,1.-abs(dot(N,V))),3.);
        float glint=pow(max(0.,dot(reflect(-V,N),L)),15.);
        float rim=clamp(.19+lace*.57+.51*edge+.33*fresnel,0.,1.);
        vec3 night=mix(vec3(.006,.021,.044),vec3(.10,.17,.26),rim);
        float fringe=smoothstep(.56,.96,rim)*(.36+.64*max(0.,dot(N,L)));
        night+=moon*vec3(.62,.81,1.)*(rim*(.14+.15*max(0.,dot(N,L)))+.72*glint+.72*fringe);
        water*=mix(vec3(1.),vec3(1.1,.89,.72),skyLight.y*skyLight.z);
        float opacity=mix(.34+.34*edge+.20*fresnel+.12*moon,.52+.3*edge,day);
        gl_FragColor=vec4(mix(night,water,day),opacity*(1.-holes)*fade);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=2;scene.add(mesh);
  let born=-5,energy=0,seed=0;
  const drift=new V();
  return {
    fire(p,t,power,velocity,phase){
      mesh.position.copy(p);mesh.position.y=.002;born=t;seed=phase;
      energy=power;drift.copy(velocity).multiplyScalar(.19);mat.uniforms.seed.value=seed;
    },
    step(t){
      const age=t-born;
      const lifetime=.43*energy;
      mesh.visible=age>=0&&age<lifetime;
      if(!mesh.visible)return;
      const f=age/lifetime;
      mat.uniforms.fade.value=clamp((1-f)*1.45);mat.uniforms.age.value=f;
      let k=0;
      for(let i=0;i<=n;i++){
        const a=i/n*tau,c=Math.cos(a),s=Math.sin(a);
        const v=(1.4+.23*Math.sin(5*a+seed)+.32*Math.sin(13*a)+.27*Math.sin(21*a-seed)+.16*Math.sin(44*a+seed))*energy;
        const height=Math.max(.002,v*age-.5*g*age*age);
        const speed=(1.12+.26*Math.sin(6*a+seed)+.13*Math.cos(13*a))*energy;
        for(let j=0;j<=depth;j++){
          const u=j/depth,r=.095*energy+age*speed*(.72+.54*u*u);
          positions.setXYZ(k++,r*c+drift.x*age,height*u,r*s+drift.z*age);
        }
      }
      positions.needsUpdate=true;
    }
  };
}
export function spraySystem(scene,water){
  const max=850,particles=[],crowns=Array.from({length:3},()=>sheet(scene,water));
  const bead=new T.MeshPhysicalMaterial({color:0xd0f0f6,roughness:.19,metalness:.1,
    clearcoat:.9,transparent:true,opacity:.79,depthWrite:false});
  const drops=new T.InstancedMesh(new T.SphereGeometry(1,6,4),bead,max);
  const daylight=bead.color.clone(),cloudy=new T.Color(0x749abb),moonlit=new T.Color(0xb6d8f4);
  drops.frustumCulled=false;drops.renderOrder=3;scene.add(drops);
  const dummy=new T.Object3D(),vel=new V();
  let index=0,seed=15,secondary=0;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function burst(p,t,energy,velocity,impact=true){
    water.splash(p,t,energy);
    if(impact)crowns[index++%crowns.length].fire(p,t,energy,velocity,rand()*tau);
    const count=Math.floor(impact?212*energy:30*energy);
    for(let i=0;i<count&&particles.length<max;i++){
      const a=rand()*tau,c=Math.cos(a),s=Math.sin(a);
      const mass=rand()**2,drag=.13+.26*rand();
      const speed=energy*(.35+2.45*rand());
      const x=p.x+c*.083*energy,z=p.z+s*.083*energy;
      const vx=c*speed+velocity.x*drag,vz=s*speed+velocity.z*drag;
      const vy=energy*(.75+rand()*2.94)*(1-mass*.3);
      const radius=(.0038+.011*mass)*(.58+.42*energy);
      particles.push({x,z,vx,vy,vz,radius,t,secondary:impact&&mass>.68});
    }
  }
  function step(t){
    for(const sheet of crowns)sheet.step(t);
    const {x:day,y:moon}=water.sprayLight.value;
    bead.color.copy(cloudy).lerp(moonlit,moon).lerp(daylight,day);
    bead.opacity=T.MathUtils.lerp(.52+.24*moon,.79,day);
    bead.clearcoat=T.MathUtils.lerp(.15+.62*moon,.9,day);
    bead.specularIntensity=T.MathUtils.lerp(.25+.65*moon,1,day);
    bead.roughness=.19+.13*(1-day)*(1-moon);
    let n=0;
    for(let i=particles.length-1;i>=0;i--){
      const d=particles[i],a=t-d.t;
      dummy.position.set(d.x+d.vx*a,.008+d.vy*a-.5*g*a*a,d.z+d.vz*a);
      if(dummy.position.y<0){
        if(d.secondary&&t>=secondary){water.splash(dummy.position,t,.185);secondary=t+.075}
        particles[i]=particles[particles.length-1];particles.pop();continue;
      }
      vel.set(d.vx,d.vy-g*a,d.vz);
      const stretch=1+Math.min(1.65,vel.length()*.46);
      dummy.scale.set(d.radius,d.radius*stretch,d.radius);
      dummy.quaternion.setFromUnitVectors(up,vel.normalize());
      dummy.updateMatrix();drops.setMatrixAt(n++,dummy.matrix);
    }
    drops.count=n;drops.instanceMatrix.needsUpdate=true;
  }
  return {burst,step};
}
