import * as T from 'three';

// Two instanced draws share a particle schedule. Cycle n ends at a new
// landing point. Cycle n+1 draws its predecessor's ring at that exact point.
const vertexShader=`
  attribute vec4 sampleKey;
  uniform vec4 weather; // seconds, signed crosswind, rain amount, day
  uniform float windDistance;
  #ifdef RINGS
    uniform float windHistory[9];
  #endif
  uniform vec2 screen;
  uniform vec3 focus;
  varying vec2 local;
  varying float opacity,age;
  void main(){
    local=position.xy;
    float d=2.45+22.*sampleKey.y;
    float speed=7.4+sampleKey.w*2.9;
    float height=1.48+.74*d;
    float phase=weather.x*speed/height+sampleKey.z;
    float cycle=floor(phase);
    age=fract(phase)*height/speed;
    float gate=smoothstep(0.,.12,weather.z-.875*fract(sampleKey.w*17.));
    #ifdef RINGS
      cycle-=1.;
      if(age>.43||d>16.||gate<=0.){
        gl_Position=vec4(2.,2.,2.,1.);opacity=0.;return;
      }
    #else
      if(gate<=0.){gl_Position=vec4(2.,2.,2.,1.);opacity=0.;return;}
    #endif
    float z=d*(.96+.08*fract(sampleKey.x*63.31+cycle*.414));
    float span=screen.x/screen.y*z+.88;
    // Advect drops instead of pivoting the entire streak field about the lake.
    // Once a ring is born, sample wind displacement at contact, never after it.
    float distanceX=windDistance;
    #ifdef RINGS
      float sub=fract(weather.x*16.);
      float delay=age*16.-sub;
      int k=int(max(delay,0.));
      distanceX=delay<0.?mix(windHistory[0],windDistance,-delay/max(sub,.00001))
        :mix(windHistory[k],windHistory[k+1],fract(delay));
    #endif
    float drag=1.84+.63*sampleKey.z;
    float landing=(fract(sampleKey.x+cycle*.618034+drag*distanceX/span)-.5)*span;
    vec3 hit=vec3(landing,.004,-z);
    vec4 foot=projectionMatrix*viewMatrix*vec4(hit,1.);
    vec4 bob=projectionMatrix*viewMatrix*vec4(focus,1.);
    float nearFloat=length((foot.xy/foot.w-bob.xy/bob.w)*vec2(screen.x/screen.y,1.));
    #ifdef RINGS
      float radius=.016+.31*age;
      vec3 world=hit+vec3(local.x,0.,local.y)*radius;
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      opacity=gate*(1.-smoothstep(.055,.43,age))*(1.-smoothstep(6.,16.,z))
        *mix(.16,1.,smoothstep(.04,.22,nearFloat));
    #else
      // The streak is the distance travelled during a short shutter interval.
      float remaining=(height/speed-age);
      float drift=drag*weather.y;
      float streak=min(.022,z*.0023)*(.74+.53*sampleKey.x);
      float dt=remaining+local.y*streak*.5;
      vec3 world=hit+vec3(-drift*(dt-remaining),speed*dt,0.);
      vec4 clip=projectionMatrix*viewMatrix*vec4(world,1.);
      clip.x+=local.x*(1.25+4.8/z)*clip.w/screen.x;
      gl_Position=clip;
      float radial=length((clip.xy/clip.w-bob.xy/bob.w)*vec2(screen.x/screen.y,1.));
      opacity=gate*(.12+.13*sampleKey.x)*(1.-smoothstep(12.,28.,z)*.7)
        *smoothstep(.0,.012,remaining)*mix(.22,1.,smoothstep(.045,.19,radial));
    #endif
  }`;
const fragmentShader=`
  uniform vec4 weather;
  varying vec2 local;
  varying float opacity,age;
  void main(){
    vec3 tint=mix(vec3(.078,.131,.222),vec3(.61,.73,.84),weather.w);
    #ifdef RINGS
      float r=length(local)+.025*sin(local.x*11.+age*7.)*sin(9.*local.y);
      float width=clamp(fwidth(r)*.73,.055,.29);
      float wave=1.-smoothstep(.0,width,abs(r-.7));
      float trough=1.-smoothstep(.0,width,abs(r-.45));
      float drop=(1.-smoothstep(.08,.35,r))*(1.-smoothstep(.0,.09,age));
      float a=opacity*((.26+.13*local.y)*wave+.13*trough+.6*drop);
      tint*=1.-.91*trough;
    #else
      float a=opacity*(1.-smoothstep(.02,1.,abs(local.x)))*(1.-local.y*local.y);
    #endif
    gl_FragColor=vec4(tint,a);
    #include <colorspace_fragment>
  }`;

// Parameters are calculated from elapsed time, with no JS particle objects
// and no calls to the scarce impact slots used by the float and fish.
export function rainfall(scene,screen){
  const count=3100;
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2));
  let seed=9701;
  const samples=new Float32Array(4*count);
  for(let i=0;i<samples.length;i++)samples[i]=(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  geo.setAttribute('sampleKey',new T.InstancedBufferAttribute(samples,4));
  geo.instanceCount=count;
  const weather=new T.Vector4(),focus=new T.Vector3(0,0,-14);
  const history=new Float32Array(9);
  const uniforms={screen,weather:{value:weather},focus:{value:focus},
    windDistance:{value:0},windHistory:{value:history}};
  let lastTime=-1,lastDistance=0;
  function make(defines){
    const layer=new T.Mesh(geo,new T.ShaderMaterial({defines,uniforms,vertexShader,fragmentShader,
      side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true}));
    layer.frustumCulled=false;layer.visible=false;layer.renderOrder=1;
    scene.add(layer);return layer;
  }
  const streaks=make({}),rings=make({RINGS:1});
  return (env,point,enabled)=>{
    streaks.visible=enabled&&env.rain>.001;
    rings.visible=streaks.visible&&env.rings!==false;
    if(!streaks.visible)return;
    focus.copy(point);
    const now=env.elapsed,distance=env.windDistance;
    if(lastTime<0||now-lastTime>.5)history.fill(distance);
    else for(let i=Math.floor(lastTime*16)+1;i<=Math.floor(now*16);i++){
      history.copyWithin(1,0,8);
      history[0]=lastDistance+(distance-lastDistance)*(i/16-lastTime)/(now-lastTime);
    }
    lastTime=now;lastDistance=distance;
    uniforms.windDistance.value=distance;
    weather.set(now,env.crosswind,env.rain,env.light.day);
  };
}
