import * as T from 'three';
import plate from '../assets/lake.png';
import {clouds} from './clouds.js';
import {forest} from './forest.js';
import {profile} from './terrain.js';

// Screen projection of the distant skyline. Heights are measured from the
// top of the 1672 x 941 plate. Fade above the irregular snow and pine edges.
function skyline(){
  const ridge=[[0,358],[23,337],[68,370],[180,389],[260,366],[342,339],
    [386,343],[414,312],[468,298],[520,307],[542,292],[602,314],
    [631,292],[659,273],[704,259],[724,256],[747,225],[775,230],
    [812,245],[848,245],[862,230],[920,217],[930,207],[950,210],
    [973,178],[1036,200],[1060,179],[1101,169],[1113,157],[1128,155],
    [1153,110],[1186,86],[1229,88],[1248,127],[1307,147],[1344,132],
    [1368,144],[1393,178],[1425,189],[1455,164],[1502,192],
    [1542,180],[1574,87],[1594,97],[1618,30],[1645,96],[1672,15]];
  const bytes=new Uint8Array(1672*4);
  let j=1;
  for(let x=0;x<1672;x++){
    const y=profile[x];
    bytes[4*x+1]=y>>8;bytes[4*x+2]=y&255;
    while(x>ridge[j][0])j++;
    const [a,h]=ridge[j-1],[b,k]=ridge[j];
    bytes[x*4]=Math.ceil(255*(1-(h+(k-h)*(x-a)/(b-a))/941));
  }
  const tex=new T.DataTexture(bytes,1672,1);
  tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
}
const common=peak=>`
  uniform sampler2D plate,wind,ridge;
  uniform vec2 dim,crop;
  uniform float time;
  vec2 frame(vec2 uv){return (uv-vec2(.5,.41))*crop+vec2(.5,.411);}
  #ifdef ENVIRONMENT
  uniform sampler2D atmosphere,canopy;
  uniform bool showTrees;
  uniform vec4 skyLight;
  uniform vec3 terrainLight; // visible sun, visible moon, evening shade
  uniform vec2 sunPos,moonPos;
  uniform float cloudiness,windSpeed,waveTime,cloudDrift;
  float luma(vec3 c){return dot(c,vec3(.24,.66,.10));}
  float ridgeAt(float x){
    vec2 y=texture2D(ridge,vec2(x,.5)).gb;
    return 1.-dot(y,vec2(256.,1.))*255./941.;
  }
  float storm(){return smoothstep(.42,1.,cloudiness);}
  ${peak?.shader??''}
  // The plate has strong east-facing highlights. Recover rock detail in
  // cool skylight, then expose only west-facing ridges to the setting sun.
  vec3 eveningSlope(vec2 uv,float depth,vec3 stone,float bright,float fog){
    float west=terrainLight.x*skyLight.z*(1.-storm());
    float peak=smoothstep(.56,.76,uv.y);
    float toward=exp(-length((uv-sunPos)*vec2(1.72,1.))*5.);
    float distanceFog=fog*(.48+.52*(1.-smoothstep(.36,.82,uv.x)));
    vec3 shade=mix(stone*vec3(.41,.39,.47),vec3(.14,.185,.31)*bright,.37+.46*peak);
    // Compress baked glints on bare rock while retaining snow detail.
    shade*=1.-.40*smoothstep(.16,.72,bright)*peak;
    shade+=vec3(.012,.019,.033)+vec3(.056,.055,.068)*distanceFog;
    shade+=vec3(.064,.026,.021)*toward*(.47+.53*west);
    if(peak>0. && west>0.){
      // Approximate aspect at the width of each spur. The valley loses
      // direct light before the summits as the shadow line rises.
      float dx=.010+.19*depth;
      float spur=uv.x+.13*depth;
      float slope=(ridgeAt(spur-dx)-ridgeAt(spur+dx))/(3.55*dx);
      float facing=smoothstep(-.24,.74,slope);
      float line=.55+1.85*max(.0,.955-sunPos.y);
      float summit=smoothstep(line-.049,line+.066,uv.y-depth*.40);
      float rim=exp(-depth*102.)*(.21+.79*facing);
      float light=peak*west*(.82*summit*facing+rim*.38);
      shade+=mix(vec3(1.,.54,.235),vec3(1.,.30,.092),skyLight.y)
             *light*(.034+.64*bright+.11*toward);
    }
    return shade*(.72+.28*west);
  }
  vec3 foothills(vec3 c,vec2 uv,float depth,float fog){
    float day=skyLight.x,gold=skyLight.y;
    // Remove the fixed orange cast of the original dawn plate in the
    // valley. Recover cool stone and forest values before relighting.
    float left=1.-smoothstep(.10,.41,uv.x);
    float fixedSun=exp(-length((uv-vec2(.11,.594))*vec2(1.65,1.))*8.1);
    float warmth=smoothstep(-.035,.085,c.r-c.b);
    float grey=luma(c);
    vec3 neutral=grey*vec3(.57,.91,1.15);
    c=mix(c,neutral,min(.98,left*(.55+.54*warmth)+warmth*.55));
    c*=1.-fixedSun*.86;
    c=mix(c,vec3(.095,.169,.226),.48*fixedSun);
    float bright=luma(c);
    vec3 rock=c*vec3(.95,1.04,1.02);
    float east=1.-smoothstep(.36,.65,sunPos.x);
    rock+=gold*east*vec3(.54,.107,.008)*smoothstep(.12,.77,bright);
    float r=length((uv-sunPos)*vec2(1.7,1.));
    vec3 warm=vec3(1.,.375,.041)*gold*exp(-r*6.5)*(1.-storm());
    rock+=warm*east*(.78+bright*.47);
    rock+=.038*fog*vec3(.75,.87,1.);
    if(terrainLight.z>0.)rock=mix(rock,eveningSlope(uv,depth,c,bright,fog),terrainLight.z);
    vec3 night=vec3(.0011,.0032,.009)+vec3(.060,.122,.241)*bright;
    night+=vec3(.015,.036,.075)*skyLight.w*exp(-length((uv-moonPos)*vec2(1.72,1.))*4.8);
    return mix(night,rock,day);
  }
  vec3 landscape(vec3 c,vec2 uv,float depth){
    float day=skyLight.x,mist=smoothstep(.48,.8,uv.y);
    float fog=exp(-abs(uv.y-.5)*8.)*(.29+.71*sin(3.14*uv.x));
    #ifdef RELIEF_MAP
    float mask=peakMask(uv);
    vec3 shade=mask<1.?foothills(c,uv,depth,fog):vec3(0.);
    if(mask>0.)shade=mix(shade,peakColour(uv,c),mask);
    #else
    vec3 shade=foothills(c,uv,depth,fog);
    #endif
    vec3 haze=mix(vec3(.011,.020,.05),vec3(.29,.36,.43)*(1.-.32*skyLight.y),day);
    return mix(shade*(1.-storm()*.38),haze,storm()*(.08*mist+.24*fog));
  }
  // Sample the same fixed cells even when the cloud map changes resolution.
  // Subpixel stars are unresolved in the rippled lake.
  float stars(vec2 uv,float transmission){
    vec2 g=uv*vec2(1.775,1.)*140.;
    vec3 id=texelFetch(wind,ivec2(floor(g)),0).rgb;
    float d=length(fract(g)-(.18+.64*id.xy));
    float point=smoothstep(.97,1.,id.z)*(1.-smoothstep(.0,.168,d));
    float moon=length((uv-moonPos)*vec2(1.775,1.));
    return point*.50*transmission*transmission*smoothstep(.62,.89,uv.y)
      *smoothstep(.036,.17,moon)*(1.-smoothstep(.01,.49,skyLight.x));
  }
  // Reuse one silhouette in the sky and in the reflected ray. A wider
  // penumbra in the reflection represents unresolved ripples.
  vec3 scenery(vec2 uv,vec3 base,bool directView,out float skyFraction){
    float height=uv.y-ridgeAt(uv.x);
    float cover=smoothstep(-.0026,.0016,height);
    skyFraction=smoothstep(-.009,.014,height);
    vec4 air=texture2D(atmosphere,vec2(uv.x,(uv.y-.56)/.44));
    vec3 sky=air.rgb;
    if(directView && cover>0. && skyLight.x<.49)
      sky+=stars(uv,air.a)*vec3(.76,.87,1.);
    vec3 colour=cover>=1.?sky:mix(landscape(base,uv,max(-height,0.)),sky,cover);
    // Low cloud drifts in front of the passes. Use the same atmospheric
    // field on either side of the crest and in the distorted reflected ray.
    float deck=smoothstep(.53,.89,cloudiness);
    if(deck>0.&&uv.y>.42){
      vec2 p=uv*vec2(1.,2.1);
      vec2 drift=vec2(cloudDrift*.00026,0.);
      float roll=texture2D(wind,p*.027-drift+vec2(.41,.24)).b;
      vec2 curl=texture2D(wind,p*.065-drift*2.6).rg-.5;
      float wisps=texture2D(wind,p*vec2(.063,.112)-drift*4.+roll*.014+.008*curl).g;
      wisps=.74*wisps+.26*texture2D(wind,p*vec2(.14,.205)-drift*7.+.014*curl).r;
      float pass=.572+.15*uv.x+.127*roll+.044*curl.y;
      float thickness=1.-smoothstep(.015,.156,abs(uv.y-pass+.038*(wisps-.5)));
      float bank=smoothstep(.05,.94,roll*.7+.42*wisps)*thickness;
      float farRange=1.-smoothstep(.24,.81,uv.x);
      float depthFade=smoothstep(.43,.62,uv.y)*(1.-smoothstep(.87,1.,uv.y));
      float scatter=exp(-abs(uv.x-sunPos.x)*4.3-abs(uv.y-sunPos.y)*3.7);
      vec3 fogDay=vec3(.29,.357,.433)*(1.-.36*skyLight.y)
        +skyLight.y*scatter*vec3(.209,.081,.023);
      vec3 mist=mix(vec3(.013,.024,.05),fogDay,skyLight.x);
      float amount=.045+.115*farRange+.34*bank;
      colour=mix(colour,vec3(.87,.98,1.06)*luma(colour),.33*deck*skyLight.x*(1.-cover));
      colour=mix(colour,mist,deck*depthFade*amount);
    }
    if(showTrees&&(uv.x<.28||uv.x>.72)&&uv.y>.41){
      vec2 coord=vec2((uv.x<.5?uv.x:uv.x-.44)/.56,(uv.y-.41)/.59);
      vec4 pine=texture2D(canopy,coord);
      float bank=.423+.083*smoothstep(.73,.96,uv.x);
      float fade=smoothstep(bank,bank+.095,uv.y)*mix(.90,.998,smoothstep(.65,.83,uv.y));
      colour=colour*(1.-pine.a*fade)+pine.rgb*fade;
      skyFraction*=1.-pine.a*fade;
    }
    return colour;
  }
  vec3 clouds(vec2 uv,vec3 base){
    float unused;
    return scenery(uv,base,true,unused);
  }
  #else
  float density(vec2 p){
    mat2 rot=mat2(1.65,1.2,-1.2,1.65);
    vec2 bend=texture2D(wind,p*1.65+.28).rg-.5;
    p+=bend*.0022;
    float a=texture2D(wind,p).r;
    p=rot*p+vec2(.1,time*.00021);
    float b=texture2D(wind,p).b;
    p=rot*p;
    float c=texture2D(wind,p).r;
    p=rot*p;
    float d=texture2D(wind,p).a;
    p=rot*p;
    float e=texture2D(wind,p).g;
    return .4*a+.254*b+.158*c+.093*d+.058*e+.037*texture2D(wind,rot*p).r;
  }
  // Two independent moving strata, lit from below left. No pixel of the
  // terrain or sun is displaced. Shared by direct and reflected rays.
  vec3 clouds(vec2 uv,vec3 base){
    float top=texture2D(ridge,vec2(uv.x,.5)).r;
    float mask=smoothstep(.004,.045,uv.y-top)*smoothstep(.005,.10,distance(uv,vec2(.11,.6)));
    if(mask<.001)return base;
    vec2 p=vec2(uv.x*1.78,uv.y-.59);
    vec2 q=vec2(p.x-.58,p.y)/(p.y+.27);
    vec2 high=q*vec2(.017,.092)-vec2(.000085,.000026)*time;
    float veil=smoothstep(.46,.72,density(high+vec2(.22,.6)));
    vec2 low=q*vec2(.020,.067)-vec2(.00014,.000054)*time;
    float n=density(low);
    float shade=density(low+vec2(-.0012,-.0014));
    float shape=smoothstep(.504,.733,n);
    float rim=smoothstep(-.06,.17,n-shade);
    float warmth=1.-smoothstep(.12,.94,p.x);
    vec3 lit=mix(vec3(1.,.852,.74),vec3(1.,.65,.41),warmth);
    vec3 shadow=mix(vec3(.414,.525,.708),vec3(.94,.56,.426),warmth);
    vec3 cloud=mix(shadow,lit,clamp(rim+.2,0.,1.));
    vec3 sky=mix(base,lit,.18*veil);
    sky=mix(sky,cloud,.61*shape);
    return mix(base,sky,mask);
  }
  #endif
`;
export function lake(scene,camera,renderer,peak=null){
  const texture=new T.TextureLoader().load(plate);
  texture.colorSpace=T.SRGBColorSpace;
  const noise=new Uint8Array(256*256*4);
  let seed=291;
  for(let i=0;i<noise.length;i++){seed=Math.imul(seed,1664525)+1013904223|0;noise[i]=seed>>>24}
  const wind=new T.DataTexture(noise,256,256);
  wind.wrapS=wind.wrapT=T.RepeatWrapping;
  wind.magFilter=T.LinearFilter;wind.minFilter=T.LinearMipmapLinearFilter;
  wind.generateMipmaps=true;wind.needsUpdate=true;
  // Preserve major impacts independently from the more frequent wake samples.
  const rings=Array.from({length:12},()=>new T.Vector4(0,0,-100,0));
  let large=0,small=0;
  const light={skyLight:{value:new T.Vector4()},sunPos:{value:new T.Vector2()},
    moonPos:{value:new T.Vector2()},terrainLight:{value:new T.Vector3()},cloudiness:{value:.4}};
  const uniforms={
    ...peak?.uniforms,
    ...light,windSpeed:{value:1},waveTime:{value:0},cloudDrift:{value:0},
    floatBase:{value:new T.Vector4()},floatTip:{value:new T.Vector3()},
    sprayLight:{value:new T.Vector4(1,0,0,1)},
    atmosphere:{value:null},canopy:{value:null},showTrees:{value:true},
    plate:{value:texture},wind:{value:wind},ridge:{value:skyline()},time:{value:0},
    dim:{value:new T.Vector2()},rings:{value:rings},crop:{value:new T.Vector2(1,1)}
  };
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader:common(peak)+`
    void main(){
      vec2 uv=frame(gl_FragCoord.xy/dim);
      gl_FragColor=vec4(clouds(uv,texture2D(plate,uv).rgb),1.);
      #include <colorspace_fragment>
    }`
  }));
  sky.frustumCulled=false;sky.renderOrder=-20;scene.add(sky);
  const lake=new T.Mesh(new T.PlaneGeometry(3000,650),new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      varying vec3 wp;
      void main(){wp=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}
    `,
    fragmentShader:common(peak)+`
    varying vec3 wp;
    uniform vec4 rings[12];
    uniform vec4 floatBase;
    uniform vec4 sprayLight;
    uniform vec3 floatTip;
    void main(){
      vec2 uv=gl_FragCoord.xy/dim;
      float depth=clamp((.41-uv.y)/.41,0.,1.);
      vec2 puv=frame(uv);
      vec2 p=wp.xz;
      #ifdef ENVIRONMENT
        vec2 flow=vec2(.014,-.032)*waveTime;
      #else
        vec2 flow=vec2(.014,-.032)*time;
      #endif
      vec2 n1=texture2D(wind,p*vec2(.029,.095)+flow*.21).rg-.5;
      vec2 n2=texture2D(wind,p*vec2(.011,.042)-flow*.13+n1*.002).ba-.5;
      vec2 n3=texture2D(wind,p*vec2(.006,.017)+flow*.05+n2*.001).rg-.5;
      vec2 n=n1*.33+n2*.58+n3;
      #ifdef ENVIRONMENT
        n*=.64+.36*windSpeed;
      #endif
      float front=smoothstep(.0,.24,depth);
      vec2 slope=vec2(0.);
      float crest=0.,froth=0.,shadow=0.;
      if(depth>.09 && abs(p.x)<9.){
        vec2 bubbles=texture2D(wind,p*.082+flow*.21).rg;
        for(int i=0;i<12;i++){
          vec4 ring=rings[i];
          float age=time-ring.z;
          if(age<0.||age>3.25)continue;
          vec2 dif=p-ring.xy;
          float r=length(dif);
          float power=ring.w;
          float spread=age*(.64+.48*power);
          if(r>spread+.6)continue;
          float d=r-spread+.045*n.x;
          float amp=power*exp(-age*(1.6-.42*power));
          float wave=sin(27.*d)*exp(-abs(d)*6.)+.36*sin(49.*(d+.24))*exp(-abs(d+.24)*8.);
          vec2 radial=dif/(r+.001);
          slope+=radial*wave*amp;
          crest+=max(0.,wave-.26)*amp*(.68+.55*radial.y);
          float pool=1.-smoothstep(.0,.24+.5*power+.18*age,r+.15*n.x);
          shadow+=amp*pool;
          froth+=pool*amp*power*(.35+smoothstep(.42,.67,bubbles.r*.7+bubbles.g*.3));
        }
      }
      vec2 offset=(n*vec2(.004,.014)*(depth+.19)+slope*vec2(.036,.12))*front;
      vec3 base=texture2D(plate,puv+offset).rgb;
      vec2 reflected=vec2(puv.x,.824-puv.y)+offset*2.8;
      vec3 refl=texture2D(plate,reflected).rgb;
      #ifdef ENVIRONMENT
        float skyFraction;
        refl=scenery(reflected,refl,false,skyFraction);
      #else
        if(reflected.y>.59)refl=clouds(reflected,refl);
      #endif
      #ifdef ENVIRONMENT
      // Suppress baked highlights on the left, then reconstruct the broad
      // reflection and narrow specular path at the current light's azimuth.
      float day=skyLight.x;
      float fixedGlow=1.-smoothstep(.025,.23,abs(puv.x-.11));
      float hot=smoothstep(-.04,.20,base.r-base.b);
      float grey=luma(base)*(1.-.77*fixedGlow*hot);
      base=mix(base,vec3(.24,.85,1.15)*grey,hot);
      float neutralize=max(.74+.25*hot,smoothstep(.22,.57,luma(base)));
      base=mix(base,vec3(.03,.129,.172)*(.94+.23*n.y),fixedGlow*neutralize);
      vec3 lakeDay=base*vec3(.92,1.,1.04)*(1.-storm()*.5);
      lakeDay=mix(lakeDay,lakeDay*vec3(.49,.36,.43)*(.78+.22*terrainLight.x)+vec3(.013,.013,.024),terrainLight.z);
      vec3 lakeNight=vec3(.0008,.003,.008)+vec3(.037,.088,.19)*luma(base);
      vec3 col=mix(lakeNight,lakeDay,day);
      float mountain=1.-skyFraction;
      // Preserve a continuous reflected ridge from the shore to the foreground.
      // Sample it at the same distorted location as the glint mask.
      col=mix(col,refl,front*(.25+depth*.24+.21*mountain));
      #ifdef RELIEF_MAP
      // Replace fixed dawn highlights below the relit slopes.
      col=mix(col,refl,.56*front*mountain*peakMask(reflected));
      #endif
      col=mix(col,mix(vec3(.001,.009,.018),vec3(.006,.078,.093),day),depth*depth*.36);
      vec2 source=skyLight.z>skyLight.w?sunPos:moonPos;
      float visible=(skyLight.z>skyLight.w?terrainLight.x:terrainLight.y)*skyFraction;
      float direct=visible*(skyLight.z+skyLight.w*.67)*(1.-.96*storm());
      float dx=abs(puv.x-source.x+offset.x*3.6);
      float path=exp(-dx/(.007+depth*.036));
      vec2 glitterUv=vec2(puv.x*1.48,puv.y*4.8+waveTime*.04);
      float glitter=texture2D(wind,glitterUv+offset*2.).g-.5;
      float shine=smoothstep(.20,.55,n.y+glitter*.65+slope.y*.65);
      vec3 spec=mix(vec3(.43,.68,1.),mix(vec3(.94,.965,1.),vec3(1.,.51,.075),skyLight.y),day);
      float facing=exp(-abs(reflected.y-source.y)*7.5);
      col+=direct*spec*(path*(.18+3.1*shine)*(.10+facing)+.098*exp(-dx*9.)*facing);
      col+=vec3(1.,.38,.056)*skyLight.y*skyLight.z*visible*(1.-storm())*exp(-dx*11.)*(.082+.73*path+.52*shine);
      col*=1.-.25*clamp(shadow,0.,1.);
      // The sheet, air droplets, foam and wave crests share the moon's
      // visibility. Keep diffuse skylight even in the shadow of the ridge.
      float moon=sprayLight.y;
      float glancing=moon*(.36+.64*exp(-abs(puv.x-moonPos.x)*6.));
      vec3 nightCrest=vec3(.027,.057,.104)*(.48+glancing*(.8+shine));
      float sprayDay=sprayLight.x;
      vec3 sunTint=mix(vec3(1.),vec3(1.1,.89,.72),skyLight.y*skyLight.z);
      col+=front*(shine*.024*(.25+.75*day)+crest*mix(nightCrest,vec3(.54,.74,.85)*sunTint,sprayDay));
      vec3 nightFoam=vec3(.039,.071,.115)+glancing*vec3(.064,.106,.161);
      float broken=.58+.42*smoothstep(-.2,.35,n.y+glitter);
      col=mix(col,mix(nightFoam,vec3(.84,.95,1.)*sunTint,sprayDay),clamp(froth,0.,.95)*mix(broken,1.,sprayDay));
      #else
      vec3 col=mix(base,refl,front*(.12+depth*.10));
      col=mix(col,vec3(.008,.114,.126),depth*depth*.43);
      float sunlight=exp(-abs(puv.x-.111+offset.x*4.)/(.008+depth*.044));
      float shine=smoothstep(.33,.62,n.y+slope.y*.65);
      col*=1.-.25*clamp(shadow,0.,1.);
      col+=front*(vec3(1.,.71,.31)*sunlight*shine*1.65+shine*.027+crest*vec3(.54,.74,.85));
      col=mix(col,vec3(.84,.95,1.),clamp(froth,0.,.95));
      #endif
      col*=1.+n.y*.125*front;
      if(floatBase.w>0. && distance(p,floatBase.xz)<4.5){
        // Intersect a view ray reflected by the water with the stem axis.
        vec3 stem=floatTip-floatBase.xyz;
        float fraction=(dot(floatBase.xz-p,p)-floatBase.y*dot(p,p)/1.38)
                      /(stem.y*dot(p,p)/1.38-dot(stem.xz,p));
        float h=fraction*.149;
        float spread=length(floatBase.xz+fraction*stem.xz-p*(1.+(floatBase.y+fraction*stem.y)/1.38));
        float lens=.008+.016*(1.-smoothstep(.002,.038,abs(h)));
        float dist=abs(spread+.016*n.x+.046*slope.y)/floatBase.w;
        float reflection=(1.-smoothstep(lens*.3,lens+.004,dist))*smoothstep(-.062,-.013,h)*(1.-smoothstep(.105,.146,h));
        vec3 paint=h>.103||(h>.007&&h<.033)?vec3(.91,.144,.009):vec3(.033,.044,.05);
        float contactLight=.18+.24*sprayLight.y+.82*sprayLight.x;
        col=mix(col,paint*contactLight,reflection*.54);
        float contact=length(p-floatBase.xz)/floatBase.w;
        col+=vec3(.32,.42,.40)*contactLight*exp(-abs(contact-.028)*145.)*(1.-smoothstep(.005,.069,abs(floatBase.y)));
      }
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`
  }));
  lake.position.z=-325;lake.rotation.x=-Math.PI/2;lake.renderOrder=-10;scene.add(lake);
  const original=[sky.material,lake.material];
  const enhanced=original.map(m=>{
    const variant=m.clone();
    variant.uniforms=uniforms;variant.defines={ENVIRONMENT:1};
    return variant;
  });
  let useClouds=false,useVolume=false,useTrees=false,skyMap,bankMap,swayScale=1;
  return {
    backdrop:{plate:uniforms.plate,dim:uniforms.dim,crop:uniforms.crop},
    get live(){return useClouds},
    sprayLight:uniforms.sprayLight,
    skyLight:light.skyLight,
    float(center,tip,scale){
      if(!center){uniforms.floatBase.value.w=0;return}
      uniforms.floatBase.value.set(center.x,center.y,center.z,scale);
      uniforms.floatTip.value.copy(tip);
    },
    setSway(value){swayScale=value},
    setWeather(mode,trees){
      useClouds=mode!=='original';useVolume=mode==='volume';useTrees=useClouds&&trees;
      [sky.material,lake.material]=useClouds?enhanced:original;
      if(useClouds&&!skyMap)skyMap=clouds(renderer,wind,light);
      if(useTrees&&!bankMap)bankMap=forest(renderer,light);
      uniforms.showTrees.value=useTrees;
      uniforms.atmosphere.value=skyMap?.map??null;
      uniforms.canopy.value=bankMap?.map??null;
      return {trees:useTrees?bankMap.trees:0,triangles:useTrees?bankMap.triangles:0};
    },
    resize(){
      renderer.getDrawingBufferSize(uniforms.dim.value);
      uniforms.crop.value.set(Math.min(1,camera.aspect/1.775),Math.min(1,1.775/camera.aspect));
    },
    tick(t,env){
      uniforms.time.value=t;
      if(!useClouds){
        uniforms.sprayLight.value.set(1,0,0,1);
        light.skyLight.value.set(1,0,1,0);
        return;
      }
      const size=uniforms.dim.value,crop=uniforms.crop.value;
      const {day,gold,sun,moon,sunPower,moonPower}=env.light;
      const overcast=T.MathUtils.smoothstep(env.cover,.42,1);
      const beam=moonPower*env.light.moonView*(1-.96*overcast);
      const exposure=day*(1-.54*gold)*(1-.28*overcast);
      uniforms.sprayLight.value.set(exposure,beam,(moon[0]-.5)*2.3,(moon[1]-.54)*2.5);
      light.skyLight.value.set(day,gold,sunPower,moonPower);
      light.terrainLight.value.set(env.light.sunView,env.light.moonView,env.light.dusk);
      light.sunPos.value.fromArray(sun);light.moonPos.value.fromArray(moon);
      light.cloudiness.value=env.cover;
      peak?.tick(env);
      uniforms.windSpeed.value=env.breeze;
      uniforms.cloudDrift.value=env.travel;
      uniforms.waveTime.value=env.waterTime;
      skyMap.render(env.travel,size,crop,useVolume);
      if(useTrees){
        renderer.setClearAlpha(0);
        bankMap.render(env.treeTime,size,crop,swayScale*env.breeze,env.seed,swayScale*env.crosswind);
        renderer.setClearAlpha(1);
      }
      renderer.setRenderTarget(null);
    },
    splash(p,t,power=1){
      const slot=power>=.65?(large++%4):4+(small++%8);
      rings[slot].set(p.x,p.z,t,power);
    }
  };
}
