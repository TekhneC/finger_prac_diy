import * as T from 'three';
import {summit,panorama,slices,solarRay,clamp} from './relief.js';

// The same material runs in the sky and lake reflection shaders. A texture
// array avoids the much lower maximum width of 3D textures on mobile.
const shader=`
  #define RELIEF_MAP
  uniform vec4 peakRect,peakRay,moonRay;
  uniform float boundary;
  uniform sampler2D peakNormals;
  uniform highp sampler2DArray peakLight;
  float transmission(vec2 tc,float layer){
    float lo=floor(layer),hi=min(lo+1.,48.);
    return mix(textureLod(peakLight,vec3(tc,lo),0.).r,
               textureLod(peakLight,vec3(tc,hi),0.).r,fract(layer));
  }
  vec2 platePixel(vec2 uv){return vec2(uv.x,1.-uv.y)*vec2(1672.,941.);}
  float peakMask(vec2 uv){
    vec2 p=platePixel(uv);
    if(gl_FragCoord.x<boundary*dim.x)return 0.;
    #ifdef PANORAMA
    if(p.y>440.||p.y<76.)return 0.;
    return textureLod(peakNormals,(p-peakRect.xy)/peakRect.zw,0.).b;
    #else
    if(p.x<1008.||p.x>1404.||p.y>372.)return 0.;
    // Follow the forest edge below the apron and feather both saddles.
    float foot=292.+50.*smoothstep(1095.,1148.,p.x)-34.*smoothstep(1155.,1245.,p.x)
      +18.*smoothstep(1260.,1328.,p.x);
    float sides=smoothstep(1008.,1080.,p.x)*(1.-smoothstep(1345.,1404.,p.x));
    return sides*(1.-smoothstep(foot-10.,foot+26.,p.y));
    #endif
  }
  vec3 peakColour(vec2 uv,vec3 base){
    vec2 px=platePixel(uv);
    vec2 tc=(px-peakRect.xy)/peakRect.zw;
    vec4 relief=textureLod(peakNormals,tc,0.);
    vec2 slope=relief.rg*2.-1.;
    vec3 n=vec3(slope,sqrt(max(.001,1.-dot(slope,slope))));
    float vis=transmission(tc,peakRay.w);
    // Recover pale rock beneath orange light. Snow is bright in the blue
    // channel as well and remains identifiable even inside cool shadow.
    vec3 rgb=sqrt(max(vec3(0.),base));
    float value=luma(rgb);
    float dawn=smoothstep(-.10,.15,rgb.r-rgb.b)*smoothstep(.32,.85,rgb.r);
    float snow=smoothstep(.42,.83,min(rgb.r,rgb.b));
    float stone=clamp(value-.31*dawn*(1.-snow),.16,.92);
    float reflectance=stone*stone*.88+.095*snow+.018;
    vec3 mean=sqrt(textureLod(plate,uv,2.4).rgb);
    float fissure=clamp(luma(rgb-mean)-.54*(rgb.r-mean.r-rgb.b+mean.b),-.18,.18);
    // Strong ochre pixels identify small east-facing ledges that the
    // coarse mesh misses. Preserve the plate's cracks and snow grooves.
    n=normalize(mix(n,vec3(-.80,.42,.45),.76*dawn*(1.-snow)));
    float facing=max(0.,dot(n,peakRay.xyz));
    float sun=skyLight.z*(1.-storm());
    float west=smoothstep(.52,.88,sunPos.x);
    float setting=west*smoothstep(.56,.96,skyLight.y);
    float high=1.-smoothstep(110.,240.,px.y);
    #ifdef PANORAMA
    float farSide=1.-smoothstep(230.,1170.,px.x);
    float distanceFog=clamp(.84*farSide+.29*smoothstep(1360.,1540.,px.x),0.,.93);
    // Low saddles get grazing light earlier than the valley below them.
    high=mix(high,smoothstep(.5,1.,relief.a),.42*distanceFog);
    #endif
    float east=1.-smoothstep(.22,.49,sunPos.x);
    float skylight=clamp(.73+.34*n.y,.52,1.);
    float occlusion=mix(.57,1.,smoothstep(-.05,.36,n.y));
    // Low light reaches the exposed shoulders after the valley falls into
    // the shadow of the surrounding range beyond this finite patch.
    float skyline=smoothstep(.08,.35,peakRay.y+.25*high);
    float local=vis*facing;
    // Preserve fine, east-facing buttresses in the morning. The plate
    // resolves ledges smaller than a triangle of the broad shadow proxy.
    float fine=east*dawn*(1.-snow)*(.45+.55*vis);
    local=max(local,fine*max(0.,dot(peakRay.xyz,vec3(-.85,.44,.28))));
    float ledge=clamp(.86+fissure*5.4,.18,1.26);
    float direct=sun*skyline*local*ledge;
    vec3 light=mix(vec3(1.,.97,.9),vec3(1.,.40,.125),skyLight.y);
    vec3 shade=vec3(.32,.67,1.04)*skylight;
    vec3 diffuse=shade*reflectance;
    diffuse+=vec3(.021,.043,.074)*(.82+.30*occlusion);
    diffuse+=vec3(.016,.048,.057)*(1.-high)+.041*east*skyLight.y*vec3(1.,.46,.27);
    diffuse=mix(diffuse,diffuse*vec3(.68,.46,.50)+vec3(.018,.005,.008),west*.49+setting*.51);
    vec3 glow=vec3(.078,.029,.014)*skyLight.y*sun*exp(-length((uv-sunPos)*vec2(1.77,1.))*5.);
    float late=smoothstep(.782,.883,sunPos.x);
    float available=1.-smoothstep(.824,.874,sunPos.x);
    float belt=smoothstep(.12,.70,peakRay.y+.51*high);
    float exposure=mix(1.,belt*mix(.07,1.26,high),west);
    float strength=2.0+skyLight.y*(1.82+2.5*high);
    #ifdef PANORAMA
    // Limit late sun on the lower spur. Fine crevices break up the
    // remaining patch without tinting the adjoining snow shelf.
    float shoulder=smoothstep(1245.,1268.,px.x)*(1.-smoothstep(1358.,1400.,px.x))
                  *smoothstep(115.,157.,px.y);
    float rib=.36+.27*smoothstep(170.,236.,px.y);
    exposure*=1.-shoulder*west*(rib-.26*clamp(7.*fissure,-1.,1.));
    #endif
    vec3 result=diffuse*(1.-late*.40)+glow+light*reflectance*direct*strength*available*exposure;
    // Keep fine grain and morning warmth on the lit east slope.
    result+=vec3(.40,.12,.035)*fine*sun*(.34+.66*skyLight.y)*(.72+.28*high);
    result*=clamp(1.+.72*fissure,.87,1.13);
    // Soft highlight rolloff retains detail on small snow shelves at noon.
    vec3 excess=max(result-.63,0.);
    result=result-excess+excess/(1.+excess*2.7);
    #ifdef PANORAMA
    // Layered atmospheric perspective along the range, not separate
    // exposure settings per summit. Keep dawn mist local to the eastern pass.
    float haze=distanceFog*(.63+.32*(1.-relief.a));
    float dawnMist=east*skyLight.y*(1.-storm())*exp(-abs(uv.x-sunPos.x)*6.);
    vec3 air=mix(vec3(.216,.346,.475),vec3(.096,.116,.174),west);
    air*=1.-late*.32;
    air+=vec3(.34,.135,.035)*dawnMist;
    result=mix(result,air,haze);
    #endif
    if(skyLight.x<1.){
      float lunarVis=transmission(tc,moonRay.w);
      float beam=skyLight.w*lunarVis*max(0.,dot(n,moonRay.xyz))*(1.-storm());
      float halo=skyLight.w*exp(-length((uv-moonPos)*vec2(1.72,1.))*4.8);
      vec3 night=vec3(.001,.003,.009)+vec3(.046,.093,.187)*reflectance;
      night+=vec3(.015,.036,.075)*halo+vec3(.11,.19,.32)*reflectance*beam;
      #ifdef PANORAMA
      night=mix(night,vec3(.013,.025,.050)+halo*vec3(.02,.04,.063),haze*.68);
      #endif
      result=mix(night,result,skyLight.x);
    }
    return result;
  }
`;

export async function createMountains(full=true){
  const bounds=full?panorama:summit;
  const width=bounds[2]/2,height=bounds[3]/2,channels=full?4:2;
  const raw=atob(__RELIEF_DATA__);
  const bin=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bin[i]=raw.charCodeAt(i);
  const stream=new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'));
  const data=new Uint8Array(await new Response(stream).arrayBuffer());
  const size=width*height;
  if(data.length!==size*(slices+channels))throw new Error('Invalid peak atlas');
  const normal=new T.DataTexture(data.subarray(0,channels*size),width,height,full?T.RGBAFormat:T.RGFormat);
  const light=new T.DataArrayTexture(data.subarray(channels*size),width,height,slices);
  light.format=T.RedFormat;
  for(const tex of [normal,light]){
    tex.generateMipmaps=false;
    tex.minFilter=tex.magFilter=T.LinearFilter;
    tex.needsUpdate=true;
  }
  const uniforms={
    peakRect:{value:new T.Vector4(...bounds)},peakRay:{value:new T.Vector4()},moonRay:{value:new T.Vector4()},
    peakNormals:{value:normal},peakLight:{value:light},boundary:{value:0}
  };
  return {shader:(full?'#define PANORAMA\n':'')+shader,uniforms,split(fraction){uniforms.boundary.value=clamp(fraction)},
    tick({hour}){
      const slice=h=>clamp((h-6)/12)*(slices-1);
      uniforms.peakRay.value.set(...solarRay(hour),slice(hour));
      // The moon follows the same azimuth twelve hours later. Reuse the
      // solar horizon field for its much weaker grazing light.
      const moon=(hour+12)%24;
      uniforms.moonRay.value.set(...solarRay(moon),slice(moon));
    }
  };
}
