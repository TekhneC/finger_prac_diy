import * as T from 'three';

// Keep drops on the moving rod and its reel. Distances are local to the
// handle, or measured along the bent blank. All three surfaces share a draw.
const V=T.Vector3,up=new V(0,1,0);
const vertexShader=`
  varying vec3 N,eye;
  void main(){
    mat3 basis=mat3(instanceMatrix);
    vec3 localNormal=normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
    N=normalMatrix*basis*localNormal;
    vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
    eye=-p.xyz;
    gl_Position=projectionMatrix*p;
  }`;
const fragmentShader=`
  uniform float day;
  varying vec3 N,eye;
  void main(){
    vec3 n=normalize(N),v=normalize(eye),r=reflect(-v,n);
    float fresnel=pow(1.-clamp(dot(n,v),0.,1.),3.);
    float cap=smoothstep(.15,.87,r.y);
    float glint=smoothstep(.76,.99,dot(r,normalize(vec3(-.35,.82,.44))));
    float caustic=smoothstep(.36,.86,-n.y)*(1.-fresnel);
    // A dark meniscus borders the sky reflection. Limit both it and the
    // transmitted lower crescent to the surrounding overcast exposure.
    vec3 light=mix(vec3(.023,.043,.075),vec3(.43,.565,.65),day);
    vec3 c=light*(.022+.35*cap+.52*glint+.48*caustic+.18*fresnel);
    gl_FragColor=vec4(c,.39+.27*cap+.17*fresnel+.12*caustic);
    #include <colorspace_fragment>
  }`;

export function rodRain(scene,handle,points,radius){
  let seed=6077;
  const rnd=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const sites=[];
  // Upper and windward faces gather beads. Cork holds smaller droplets.
  function scatter(n,start,end,r,scale,zone){
    for(let i=0;i<n;i++)sites.push({
      zone,r,at:start+(i+rnd())/n*(end-start),angle:rnd()*3.94-1.36,
      size:(.00076+.00219*rnd()**1.55)*scale,
      period:4.4+rnd()*6,phase:rnd(),slide:.003+.021*rnd()**3,
      threshold:rnd()*.73
    });
  }
  scatter(96,.122,.57,0,1.51,'blank');
  scatter(26,.142,.216,.0213,.87,'cork');
  scatter(40,-.235,-.051,.0265,.76,'cork');
  scatter(41,-.023,.035,.020,1.05,'seat');
  scatter(21,.081,.11,.04255,.91,'spool');
  scatter(14,.04,.054,.057,1,'spool');
  scatter(39,-.064,.029,0,1.09,'housing');
  const daylight={value:1};
  const beads=new T.InstancedMesh(new T.SphereGeometry(1,9,7),
    new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{day:daylight},transparent:true,depthWrite:false}),
    sites.length*2);
  beads.instanceMatrix.setUsage(T.DynamicDrawUsage);
  beads.name='rod-water';beads.frustumCulled=false;beads.visible=false;beads.renderOrder=2;
  scene.add(beads);
  const f=new V(),b=new V(),c=new V(),n=new V(),side=new V(),p=new V(),fall=new V();
  const matrix=new T.Matrix4(),scale=new V();
  const smooth=T.MathUtils.smoothstep;
  function bead(width,length,depth){
    side.crossVectors(f,n);
    matrix.makeBasis(side,f,n).scale(scale.set(width,length,depth)).setPosition(p);
    beads.setMatrixAt(beads.count++,matrix);
  }
  return (env,enabled)=>{
    const {wetness,rain,elapsed,crosswind,light}=env;
    beads.visible=enabled&&(wetness>.005||rain>.025);
    if(!beads.visible)return;
    daylight.value=light.day*(1-.47*light.gold);
    beads.count=0;
    for(const s of sites){
      const age=(elapsed/s.period+s.phase)%1;
      const remaining=(1-age)*s.period;
      const incoming=remaining<.044&&rain>s.threshold+.11;
      const amount=smooth(wetness,s.threshold,s.threshold+.25);
      if(!incoming&&!amount)continue;
      const hard=s.zone!=='cork';
      const run=smooth(age,.54,.95);
      const a=s.angle+(hard?.15:0)*run*Math.sin(s.angle);
      const slide=hard?s.slide*run:0;
      if(s.zone==='blank'){
        const u=s.at-slide/2.4,j=u*(points.length-1),i=Math.floor(j);
        f.subVectors(points[i+1],points[i]).normalize();
        b.crossVectors(up,f).normalize();c.crossVectors(f,b);
        n.copy(c).multiplyScalar(Math.cos(a)).addScaledVector(b,Math.sin(a));
        p.lerpVectors(points[i],points[i+1],j-i).addScaledVector(n,radius(u));
      }else if(s.zone==='housing'){
        const v=(s.at-.34*slide+.008)/.075,radial=Math.sqrt(1-v*v);
        const x=radial*Math.sin(a),z=-radial*Math.cos(a);
        p.set(.039*x,.075*v-.008,.102+.048*z).applyQuaternion(handle.quaternion).add(handle.position);
        n.set(x/.039,v/.075,z/.048).normalize().applyQuaternion(handle.quaternion);
        f.copy(up).applyQuaternion(handle.quaternion);
        f.addScaledVector(n,-n.dot(f)).normalize();
      }else{
        const spool=s.zone==='spool';
        const y=s.at-Math.min(slide,spool?.003:.007);
        const r=s.zone!=='cork'?s.r:y<0?.025+.003*(-y-.05)/.19:.021+.004*(1-smooth(y,.13,.18));
        f.copy(up).applyQuaternion(handle.quaternion);
        n.set(Math.sin(a),0,-Math.cos(a)).applyQuaternion(handle.quaternion);
        p.set(0,y,spool?.102:0).applyQuaternion(handle.quaternion).add(handle.position).addScaledVector(n,r);
      }
      const size=s.size*amount*(.53+.47*smooth(age,0,.56))*(1-smooth(age,.86,1));
      if(size>.00016){
        const stretch=hard?1+.59*Math.sin(Math.PI*run):1.02;
        bead(size,size*stretch,size*(hard?.73:.44));
      }
      // A near-field streak ends exactly where a new bead is seeded.
      if(incoming&&n.y>.12){
        fall.set(-crosswind*2.1,8.6,0);
        p.addScaledVector(fall,remaining);
        f.copy(fall).normalize();n.set(0,0,1);
        const width=.00057*rain;
        bead(width,Math.min(.018,remaining*8.6+.0006),width);
      }
    }
    beads.instanceMatrix.needsUpdate=true;
  };
}
