import * as T from 'three';

// Fixed view. Cache the changing part of the sky once for the direct view
// and water reflections. The mountains remain at the main render resolution.
const vertexShader=`
varying vec2 st;
void main(){ st=uv; gl_Position=vec4(position.xy,1.,1.); }
`;
const lighting=`
varying vec2 st;
uniform sampler2D wind;
uniform float time,cloudiness;
uniform vec2 sunPos,moonPos;
uniform vec4 skyLight;
float noise2(vec2 p){return texture2D(wind,(p+.5)/256.).r;}
float fBm(vec2 p){
  mat2 r=mat2(1.62,1.26,-1.26,1.62);
  float f=0., w=.49;
  for(int i=0;i<6;i++){
    f+=noise2(p)*w;
    w*=.52;p=r*p;
  }
  return f;
}
// Sun and moon are composited before the cloud layers. The ridge is
// applied later, at full resolution, for both the sky and its reflection.
vec3 clearSky(vec2 uv){
  float day=skyLight.x,gold=skyLight.y;
  float h=clamp((uv.y-.55)/.49,0.,1.);
  vec2 a=vec2(1.775,1.);
  vec2 s=(uv-sunPos)*a,m=(uv-moonPos)*a;
  float ds=length(s),dm=length(m);
  float nearSun=exp(-ds*2.75);
  vec3 horizon=mix(vec3(.76,.858,.94),vec3(1.,.508,.22),gold);
  vec3 blue=mix(horizon,vec3(.057,.268,.639),pow(h,.63));
  blue=mix(blue,vec3(.97,.305,.192),gold*nearSun*.8);
  blue+=vec3(.41,.31,.22)*gold*nearSun;
  vec3 night=mix(vec3(.046,.086,.179),vec3(.0016,.004,.020),pow(h,.63));
  vec3 base=mix(night,blue,day);
  base=mix(base,mix(vec3(.039,.070,.119),vec3(.33,.456,.555),day),
           smoothstep(.52,1.,cloudiness)*.83);
  if(day<.85){
    float rock=fBm(m*127.+24.);
    vec3 disk=vec3(.96,.988,1.)*(.67+.33*smoothstep(.36,.64,rock));
    base+=vec3(.23,.356,.56)*skyLight.w*(.46*exp(-dm*9.)+.55*exp(-dm*51.));
    base=mix(base,disk,skyLight.w*(1.-smoothstep(.019,.021,dm)));
  }
  float sun=skyLight.z*(1.0-smoothstep(.48,1.,cloudiness)*.92);
  base+=mix(vec3(.78,.76,.70),vec3(1.,.62,.16),gold)*sun*
    (.25*exp(-ds*5.)+.7*exp(-ds*26.)+1.1*exp(-ds*72.));
  base=mix(base,vec3(1.,1.,.984),sun*(1.-smoothstep(.019,.022,ds)));
  return base;
}
void main(){
  vec2 uv=vec2(st.x,.56+.44*st.y);
  vec3 sky=clearSky(uv);
  float day=skyLight.x;
  float gold=skyLight.y*exp(-length((uv-sunPos)*vec2(1.6,.88))*1.65);
  float lunar=skyLight.w*exp(-length((uv-moonPos)*vec2(1.7,1.))*6.);
  float storm=smoothstep(.54,1.,cloudiness);
  float lightX=(sunPos.x-.5)*skyLight.z+(moonPos.x-.5)*skyLight.w;
  float litGold=gold*(1.-.82*storm);
  vec3 light=mix(vec3(.86,.93,.99),vec3(1.,.465,.167),min(1.,litGold*1.65));
  vec3 dark=mix(vec3(.242,.331,.49),vec3(.787,.30,.235),litGold);
  light=mix(vec3(.054,.085,.168)+lunar*.34,light,day)*(1.-.44*storm);
  dark=mix(vec3(.005,.010,.029),dark,day)*(1.-.49*storm);
  // Sheared high-altitude streaks, flowing independently of the lower deck.
  vec2 q=vec2((uv.x-.52)*1.78,uv.y-.54);
  vec2 cirrus=vec2(q.x*8.-time*.033,44.*q.y-2.4*q.x+1.5*sin(q.x*2.2-time*.015));
  cirrus.y+=2.2*fBm(cirrus*.32);
  float veil=smoothstep(.435,.715,fBm(cirrus));
  sky=mix(sky,light,veil*(.18+.55*cloudiness));
  // Alpha carries transmittance for the full-resolution star pass only.
  float clearView=(1.-veil)*(1.-storm);
  vec3 colour=sky;
`;
const layers=`
  // A continuous low deck replaces the broken summer clouds in overcast
  // weather. Large billows drift independently of the thinner, lower wisps.
  float deck=smoothstep(.53,.89,cloudiness);
  if(deck<1.){
    vec2 p=vec2(q.x,1.)*vec2(11.,20.)/(q.y+.67);
    p-=vec2(.132,.026)*time;
    p+=vec2(fBm(p*.68),fBm(p*.92+time*.023))*1.34;
    float density=fBm(p);
    float lit=fBm(p+vec2(lightX*.55,.16));
    float edge=clamp((density-lit)*3.2+.43,0.,1.);
    float cover=smoothstep(.46,.688,density+.41*(cloudiness-.4));
    vec3 cumulus=mix(dark,light,clamp(edge+.29-.4*(density-.5),0.,1.));
    colour=mix(sky,cumulus,cover*(.67+.30*storm));
    clearView*=1.-cover;
  }
  if(deck>0.){
    vec2 plane=vec2(q.x,1.)/(q.y+.69);
    vec2 windward=plane*vec2(3.4,6.7)-time*vec2(.037,.012);
    vec2 warp=texture2D(wind,windward*.0043+vec2(.35,.7)).gb-.5;
    vec2 p=windward+warp*.73;
    float mass=fBm(p);
    float facing=fBm(p+vec2(.41*lightX,.21));
    float folds=fBm(plane*vec2(7.8,19.)+warp*1.63+mass*.71-time*vec2(.125,.018));
    float altitude=smoothstep(.58,1.05,uv.y);
    float depth=clamp(.55+(mass-.5)*1.53+(folds-.5)*.68+(mass-facing)*.56,.02,1.);
    vec3 grey=mix(vec3(.46,.55,.63),vec3(.073,.105,.154),depth);
    grey*=1.-.39*altitude;
    grey=mix(grey,vec3(.37,.43,.50),.53*(1.-altitude));
    // Filter low sunlight through the deck, with no blue holes or bright
    // baked-in orange rims at either end of the day.
    float lightPath=exp(-abs(uv.x-sunPos.x)*3.9-abs(uv.y-sunPos.y)*4.1);
    grey*=1.-.42*skyLight.y;
    grey+=skyLight.y*lightPath*(.38+.92*(1.-depth))*vec3(.305,.125,.046);
    vec3 blueHour=vec3(.004,.009,.022)+grey*vec3(.036,.065,.128)
      +lunar*vec3(.018,.032,.055);
    colour=mix(colour,mix(blueHour,grey,day),deck);
    clearView*=1.-deck;
  }
`;
const disk=`
  // Forward scattering through thin cloud. Storm clouds hide the disk.
  float d=length((uv-sunPos)*vec2(1.775,1.));
  float glow=skyLight.z*(1.-storm)*(1.-smoothstep(.63,.89,cloudiness));
  colour+=glow*mix(vec3(.92,.91,.82),vec3(1.,.48,.098),skyLight.y)
    *(.30*exp(-d*14.)+.53*exp(-d*35.));
  colour=mix(colour,vec3(1.,.994,.947),glow*(1.-smoothstep(.018,.021,d))*.96);
  gl_FragColor=vec4(colour,clearView);
}`;
const volume=`
  // Integrate front to back in a 3D density field. Two extra samples towards
  // the low sun approximate local self-shadowing in occupied portions.
  vec3 ray=normalize(vec3(q.x,q.y+.25,-1.));
  vec3 travel=vec3(time*.054,-time*.001,time*.009);
  vec3 sun=normalize(vec3(lightX*2.,.22,-.7));
  float transmit=1.;
  vec3 total=vec3(0.);
  for(int i=0;i<18;i++){
    float y=(float(i)+.5)/18.;
    vec3 s=ray*((2.1+y*.98)/ray.y)-travel;
    float mass=field(s, y);
    if(mass>.001){
      float occ=field(s+sun*.16,y+.035)+field(s+sun*.43,y+.09)*.7;
      vec3 tint=mix(dark,light,exp(-occ*3.8));
      float a=1.-exp(-mass*1.55);
      total+=transmit*a*tint;
      transmit*=1.-a;
    }
    if(transmit<.025)break;
  }
  colour=total+sky*transmit;
  clearView*=transmit;
`;
const field=`
  precision highp sampler3D;
  uniform sampler3D turbulence;
  uniform float massOffset;
  float field(vec3 p,float h){
    vec3 q=mat3(.80,.0,.60,-.36,.80,.48,-.48,-.60,.64)*p/64.;
    float n=texture(turbulence,q*2.15).r*.47
           +texture(turbulence,q*4.9).r*.25
           +texture(turbulence,q*10.48).r*.15
           +texture(turbulence,q*22.28).r*.083
           +texture(turbulence,q*45.88).r*.047;
    return max(0.,n+massOffset-.508-.63*(h-.48)*(h-.48))*3.55;
  }
`;
function texture3D(){
  let s=1081;
  const bytes=new Uint8Array(64**3);
  for(let i=0;i<bytes.length;i++){s=(Math.imul(s,1664525)+1013904223)>>>0;bytes[i]=s>>>24}
  const map=new T.Data3DTexture(bytes,64,64,64);
  map.format=T.RedFormat;map.wrapS=map.wrapT=map.wrapR=T.RepeatWrapping;
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}
export function clouds(renderer,wind,lightingUniforms){
  const scene=new T.Scene(),cam=new T.Camera();
  const buffer=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  const uniforms={...lightingUniforms,massOffset:{value:0},time:{value:0},wind:{value:wind},turbulence:{value:null}};
  const mats=[layers,volume].map((body,i)=>new T.ShaderMaterial({
    uniforms,vertexShader,depthTest:false,depthWrite:false,
    fragmentShader:(i?field:'')+lighting+body+disk
  }));
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),mats[0]);
  quad.frustumCulled=false;scene.add(quad);
  return {
    map:buffer.texture,
    render(t,size,crop,volumetric){
      if(volumetric&&!uniforms.turbulence.value)uniforms.turbulence.value=texture3D();
      const scale=volumetric?.5:.75;
      const width=Math.min(1536,Math.round(size.x/crop.x*scale));
      buffer.setSize(width,Math.round(width*.44/1.775));
      quad.material=mats[volumetric?1:0];
      uniforms.time.value=t;
      uniforms.massOffset.value=.29*(uniforms.cloudiness.value-.4);
      renderer.setRenderTarget(buffer);renderer.render(scene,cam);
    }
  };
}
