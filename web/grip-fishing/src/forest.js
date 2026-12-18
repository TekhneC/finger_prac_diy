import * as T from 'three';

// A spruce is one tapered trunk plus whorls of textured lateral branches.
// Each branch is a 3D bent ribbon. A generated needle mask breaks its edges.
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
function needles(){
  const canvas=document.createElement('canvas');
  canvas.width=384;canvas.height=192;
  const g=canvas.getContext('2d'),rand=random(1108);
  function twig(x,y,endX,endY,w,c){
    g.lineWidth=w;g.strokeStyle='rgb('+c+','+c+','+c+')';
    g.beginPath();g.moveTo(x,y);g.lineTo(endX,endY);g.stroke();
  }
  twig(0,97,377,96,4,82);
  for(let i=0;i<115;i++){
    const x=rand()*335,side=i%2?1:-1,l=(.42+.55*rand())*(1-x/455);
    const dx=62*l,dy=side*82*l,c=Math.floor(64+rand()*166);
    twig(x,96,x+dx,96+dy,3.2,c);
    for(let j=0;j<14;j++){
      const a=j/14,sx=x+a*dx,sy=96+a*dy;
      const ex=sx+(16+rand()*27)*l,ey=sy+(12+rand()*22)*side*l;
      twig(sx,sy,ex,ey,3.5,c);
      for(let k=0;k<6;k++)twig(ex,ey,ex+10*rand(),ey+rand()*14-7,1.5,Math.min(255,c+k*6));
    }
  }
  const map=new T.CanvasTexture(canvas);map.anisotropy=2;return map;
}
function spruce(){
  const pos=[],uv=[],idx=[],sun=[],tier=[],rand=random(517);
  // Tapered bole behind the green sprays.
  for(let i=0;i<=10;i++){
    const h=i/10,r=.0075*(1-h)+.0014;
    for(let j=0;j<=5;j++){
      const a=j*Math.PI*2/5,k=pos.length/3;
      pos.push(r*Math.cos(a),h,r*Math.sin(a));uv.push(-1,h);sun.push(.4);tier.push(0);
      if(i&&j)idx.push(k-7,k-1,k,k-7,k,k-6);
    }
  }
  for(let i=0;i<34;i++){
    const h=i<26?.072+.907*i/26:.875+.115*(i-26)/7;
    const count=7+Math.floor(rand()*4);
    const spread=(.005+.135*(1-h)**.75)*(.78+rand()*.35);
    for(let j=0;j<count;j++){
      const a=i*2.39996+(j+rand()*.36)/count*Math.PI*2;
      const y=h+Math.min(.04,(1-h)*.54)*rand(),len=spread*(.43+.74*rand());
      const dx=Math.cos(a),dz=Math.sin(a),up=-.27+.68*h-.49*rand();
      const tint=.47+rand()*.47;
      for(let s=0;s<=2;s++){
        const u=s*.5,fall=len*(.62*(u*u-u)+up*u);
        for(const side of [-1,1]){
          const k=pos.length/3;
          const w=side*len*(.28-.07*u);
          pos.push(dx*len*u-dz*w*.66,y+fall+w*.84,dz*len*u+dx*w*.66);
          uv.push(u,(side+1)*.5);sun.push(tint*(.44+u*.72));
          tier.push(i+1);
          if(s&&side>0)idx.push(k-3,k-1,k,k-3,k,k-2);
        }
      }
    }
  }
  const geo=new T.BufferGeometry();geo.setIndex(idx);
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('exposure',new T.Float32BufferAttribute(sun,1));
  geo.setAttribute('tier',new T.Float32BufferAttribute(tier,1));
  return geo;
}
const vertexShader=`
  uniform float time;
  uniform float swayScale;
  uniform float crosswind;
  uniform float seed;
  uniform vec4 skyLight;
  uniform vec3 terrainLight;
  uniform vec2 sunPos;
  uniform float cloudiness;
  float randomWave(float x){
    float a=floor(x),f=fract(x);
    vec2 n=fract(sin(vec2(a,a+1.)*73.163+seed)*4281.74);
    return mix(n.x,n.y,f*f*(3.-2.*f));
  }
  attribute float exposure;
  attribute float tier;
  varying vec2 st;
  varying vec3 tint;
  varying float mist;
  void main(){
    vec3 origin=instanceMatrix[3].xyz;
    vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
    float height=length(instanceMatrix[1].xyz);
    float h=clamp(position.y,0.,1.);
    float phase=origin.x*.34+origin.z*.1;
    // Offset each crown's branch tiers and vary their reach. All trunk
    // vertices stay on the same axis before applying wind.
    float reach=1.+.22*sin(phase*9.3+tier*3.1);
    float angle=phase*tier;
    mat2 turn=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
    p.xz=origin.xz+turn*(p.xz-origin.xz)*reach;
    p.y+=height*max(uv.x,0.)*(1.-h)*.05*sin(tier*4.27+phase*3.7);
    // A travelling gust, a shorter rebound and phase lag along each bough.
    // Keep the crown readable against the still distant ridge, even at t=0.
    float local=randomWave(.58*time+phase*19.);
    float front=randomWave(.33*time-origin.x*.068+origin.z*.025);
    float wave=1.95*time-origin.x*.045-origin.z*.02+.31*(local-.5);
    float strength=.46+.50*front+.37*local;
    float gust=min(1.72,swayScale*strength);
    // All crowns bend downwind. Stagger the oscillation of each trunk and
    // its spring-back without reversing the overall direction of the grove.
    float lean=clamp(crosswind*strength,-1.85,1.85);
    float sway=.040*lean+gust*(.019*sin(wave)+.009*sin(wave*1.75+phase*.22));
    float tip=max(0.,uv.x);
    float flutter=.010*tip*gust*sin(4.4*time+phase+h*29.-tip*1.2);
    float lag=.009*tip*gust*sin(wave-.7+phase*.23);
    float limb=(p.x-origin.x)/height;
    p.x+=height*(h*h*sway+h*(flutter+lag));
    p.y+=height*h*(flutter*.89-h*h*sway*sway*.67-2.*limb*sway);
    p.z+=height*h*h*gust*.012*sin(wave*.83+phase*.41);
    vec2 coord=vec2(.5,.411)+p.xy/(-mix(origin.z,p.z,.54)*vec2(1.775,1.));
    float x=coord.x<.5?coord.x:coord.x-.44;
    gl_Position=vec4(x/.56*2.-1.,(coord.y-.41)/.59*2.-1.,(-p.z-100.)/110.,1.);
    st=uv;
    mist=clamp((-origin.z-44.)/147.,0.,.76);
    float dusk=terrainLight.z;
    float direct=mix(1.,terrainLight.x,dusk);
    float facing=clamp(.45+limb*22.*(sunPos.x-.5)*skyLight.z*direct+.07*sway,0.,1.);
    float light=exposure*(.05+1.22*facing)*(.65+h*.8)*(1.-.36*smoothstep(.69,1.,h));
    tint=mix(vec3(.002,.009,.009),vec3(.39,.31,.029),light*light);
    if(uv.x<0.)tint=vec3(.016,.017,.012);
    float grey=dot(tint,vec3(.26,.64,.1));
    tint=mix(tint,grey*vec3(.46,.60,.83),dusk*(1.-.32*terrainLight.x));
    float glow=skyLight.y*exp(-abs(coord.x-sunPos.x)*9.)*mix(1.,.31*terrainLight.x,dusk);
    tint+=glow*vec3(.49,.153,.011)*(.22+light);
    tint=mix(tint,vec3(.043,.117,.147)+glow*vec3(.62,.24,.065),mist);
    tint=mix(tint,tint*vec3(.34,.35,.49)+vec3(.005,.009,.017),dusk);
    vec3 night=vec3(.001,.003,.007)+vec3(.018,.043,.091)*dot(tint,vec3(.26,.64,.1));
    tint=mix(tint,grey*vec3(.71,.84,.98),.48*smoothstep(.54,.93,cloudiness));
    tint=mix(night,tint,skyLight.x)*(1.-.49*smoothstep(.46,1.,cloudiness));
  }`;
const fragmentShader=`
  uniform sampler2D branches;
  varying vec2 st;
  varying vec3 tint;
  varying float mist;
  void main(){
    vec4 needle=texture2D(branches,st);
    if(st.x>=0.&&needle.a<.45)discard;
    float light=st.x<0.?1.:mix(.16+needle.r*1.57,1.,mist);
    gl_FragColor=vec4(tint*light,1.);
  }`;
export function forest(renderer,lightingUniforms){
  const scene=new T.Scene(),camera=new T.Camera(),rand=random(4802);
  const uniforms={...lightingUniforms,time:{value:0},seed:{value:0},branches:{value:needles()},
    swayScale:{value:1},crosswind:{value:0}};
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,side:T.DoubleSide});
  const trees=[];
  // Layout measured against the lake plate in pixels. Vary the actual depth
  // of each sub-grove so that nearer trunks and branches occlude distant ones.
  function grove(count,x0,x1,y0,y1,h0,h1,depth){
    for(let i=0;i<count;i++){
      const u=(i+rand())/count;
      trees.push([x0+u*(x1-x0),y0+u*(y1-y0)+rand()*7,
        (h0+u*(h1-h0))*(.62+.54*rand()),depth*(.92+.12*rand())]);
    }
  }
  grove(24,0,422,538,541,176,53,134);
  grove(20,1226,1673,540,493,64,300,122);
  grove(13,-11,189,522,527,260,91,77);
  grove(14,1330,1680,539,485,94,328,76);
  trees.push([13,536,333,54],[66,538,268,59],[122,535,165,58],
    [1438,525,266,63],[1522,514,395,57],[1592,490,452,49],[1668,492,402,53],
    [1559,510,327,69],[1632,506,344,71],[1499,520,285,63],[36,535,237,75]);
  const mesh=new T.InstancedMesh(spruce(),material,trees.length);
  const dummy=new T.Object3D();
  trees.forEach(([x,y,h,d],i)=>{
    dummy.position.set((x-836)*d/941,(554-y)*d/941,-d);
    dummy.scale.set(.89+rand()*.36,1,1).multiplyScalar(h*d/941);
    dummy.rotation.y=rand()*6.28;dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
  });
  mesh.frustumCulled=false;scene.add(mesh);
  // Render only the two banks, packed left to right. Reuse them for the
  // reflection rather than drawing the trees a second time below water.
  const buffer=new T.WebGLRenderTarget(1,1,{samples:4});
  return {
    map:buffer.texture,trees:trees.length,triangles:trees.length*mesh.geometry.index.count/3,
    render(t,size,crop,scale,seed,wind){
      const w=Math.min(2432,Math.round(size.x/crop.x));
      buffer.setSize(Math.round(w*.56),Math.round(w*.59/1.775));
      uniforms.time.value=t;
      uniforms.swayScale.value=scale;
      uniforms.crosswind.value=wind;
      uniforms.seed.value=seed;
      renderer.setRenderTarget(buffer);renderer.render(scene,camera);
    }
  };
}
