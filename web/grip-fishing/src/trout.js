import * as T from 'three';
import {markings,pigment,scaleRelief} from './markings.js';
import skin from '../assets/trout.png';

// Atlas coordinates describe length and depth. Width, cross-section roundness
// and the geometry of the mouth are independently modelled in 3D.
// See docs/trout.md for the anatomy references and artistic assumptions.
const L=2140, zero=1087, mid=370;
const vec=(x,y,z)=>[(x-zero)/L,(mid-y)/L,z/L];
const main=[
  // snout → gill cover → dorsal origin → caudal peduncle
  // x, upper contour, lower contour, half-width
  [18,363,371,2],[24,350,383,18],[42,332,390,36],
  [79,313,401,57],[107,300,414,67],[132,291,438,74],
  [162,281,460,82],[194,270,482,89],[246,254,507,94],
  [318,235,535,102],[407,214,558,113],[473,201,573,119],
  [590,180,587,127],[751,165,594,131],[841,161,594,130],
  [925,159,590,126],[1038,161,581,121],[1176,173,571,114],
  [1286,191,566,104],[1398,204,558,94],[1470,216,537,85],
  [1570,232,488,70],[1650,248,465,56],[1733,261,461,44],
  [1790,267,466,40],[1850,266,477,36],[1910,280,464,25],
  [1942,307,436,12],[1960,344,415,2],[1965,376,380,.1]
];
const jaw=[[16,427,431,1],[23,418,442,15],[41,416,455,31],
 [100,422,487,57],[182,447,511,76],[267,471,530,84],
 [328,473,533,78],[382,472,517,42],[404,479,488,1]];
const profile=rows=>new T.CatmullRomCurve3(rows.map(r=>new T.Vector3(...r.slice(1))),false,'catmullrom',.44);
const hull=profile(main),chin=profile(jaw);
function section(rows,curve,x){
  let j=1;
  while(j<rows.length-1&&x>rows[j][0])j++;
  return curve.getPoint((j-1+(x-rows[j-1][0])/(rows[j][0]-rows[j-1][0]))/(rows.length-1));
}
function relief(x,y){
  const {x:top,y:bottom,z:width}=section(main,hull,x);
  return width*Math.sqrt(Math.max(0,1-((top+bottom-2*y)/(bottom-top))**2));
}
function grid(mx,my,point){
  const pos=[],uv=[],indices=[];
  for(let i=0;i<=mx;i++)for(let j=0;j<=my;j++){
    const [p,u,v]=point(i/mx,j/my);
    pos.push(...p);uv.push(u/2172,1-v/724);
    const n=i*(my+1)+j;
    if(i&&j)indices.push(n-my-2,n-my-1,n,n-my-2,n,n-1);
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(indices);geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
  return geo;
}
function volume(rows,curve,rings){
  return grid(rings,64,(u,v)=>{
    const x=rows[0][0]+u*(rows.at(-1)[0]-rows[0][0]);
    const {x:top,y:bottom,z:w}=section(rows,curve,x),a=v*2*Math.PI;
    const y=(top+bottom-(bottom-top)*Math.cos(a))*.5;
    // Give each bony operculum a small raised rim.
    const rim=rows===main?7*Math.exp(-(((x-456+.003*(y-410)**2)/14)**2)):0;
    const z=Math.sin(a)*(w+rim);
    let ty=T.MathUtils.lerp(top,bottom,.018+.964*(.5-.5*Math.cos(a)));
    // The adjoining paired fins have their own surfaces; sample the
    // silver belly along their insertion instead of repeating the fin.
    if(rows===main&&x>426&&x<635)ty=Math.min(ty,490+.264*(x-426));
    if(rows===main&&x>1010&&x<1207)ty=Math.min(ty,559);
    return [vec(x,y,z),x,ty];
  });
}
function path(points){return new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)),false,'catmullrom',.47)}
export function trout(scene,onTextureReady){
  const root=new T.Group();scene.add(root);
  const map=new T.TextureLoader().load(skin,onTextureReady);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const spots={value:markings()},variety={value:new T.Vector2()};
  const muscle={value:0},clock={value:0};
  const glow={tint:{value:new T.Color(0xffebb7)},strength:{value:0},fill:{value:0}};
  // Both the textured model and its silhouette share the exact same bend.
  const bend=`
    float d=max(0.,position.x+.185);
    float phase=clock-6.7*d;
    float bend=beat*d*d*sin(phase);
    float slope=beat*d*(2.*sin(phase)-6.7*d*cos(phase));
  `;
  function flexible(mat,mask=false){
    mat.onBeforeCompile=s=>{
      Object.assign(s.uniforms,{spots,variety});s.uniforms.beat=muscle;s.uniforms.clock=clock;
      s.vertexShader='uniform float beat,clock; uniform vec2 variety;\n#ifdef MEMBRANE\nattribute vec2 finUv; varying vec2 finCoord;\n#endif\n'+s.vertexShader
        .replace('#include <beginnormal_vertex>',mask?'#include <beginnormal_vertex>':`
          #include <beginnormal_vertex>
          ${bend}
          objectNormal.x-=objectNormal.z*slope;
          objectNormal=normalize(objectNormal);
        `).replace('#include <begin_vertex>',`
          #include <begin_vertex>
          ${mask?bend:''}
          #ifdef MEMBRANE
            finCoord=finUv;
          #endif
          // Sculpt the shoulder, belly and tail stock together with their
          // attached fins and silhouette. Leave the mouth and sockets fixed.
          float brook=step(.5,variety.x)*(1.-step(1.5,variety.x));
          float lake=step(1.5,variety.x);
          float shoulder=smoothstep(.225,.34,uv.x)*(1.-smoothstep(.34,.67,uv.x));
          float stock=smoothstep(.09,.28,position.x)*(1.-smoothstep(.28,.39,position.x));
          transformed.y+=shoulder*(brook*.015-lake*.006);
          transformed.y*=1.+shoulder*(.08*brook-.065*lake)+stock*(.12*brook-.16*lake);
          transformed.z*=1.+shoulder*(.14*brook-.09*lake)-.11*stock*lake;
          #ifdef MEMBRANE
            float dorsal=step(.38,uv.x)*(1.-step(.60,uv.x))*step(.70,uv.y);
            transformed.x+=(.034*lake-.023*brook)*finCoord.y*dorsal;
            transformed.y+=(.015*lake-.012*brook)*finCoord.y*dorsal;
            float paired=step(uv.y,.40)*(1.-step(.80,uv.x));
            transformed.x+=paired*finCoord.y*(.023*lake-.013*brook);
          #endif
          float tail=smoothstep(.363,.497,position.x);
          float fork=1.-smoothstep(.0,.115,abs(position.y));
          if(variety.x>.5){
            transformed.x+=tail*(variety.x>1.5?-.092*fork:.031*fork);
            transformed.y*=1.+tail*(variety.x>1.5?.31:-.09);
          }
          transformed.z+=bend;
          transformed.x-=position.z*slope*.65+d*abs(bend)*.24;
        `);
      if(mask)return;
      s.uniforms.awardTint=glow.tint;s.uniforms.awardStrength=glow.strength;s.uniforms.awardFill=glow.fill;
      s.fragmentShader='uniform vec3 awardTint; uniform float awardStrength,awardFill;\n'+
        pigment+s.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          diffuseColor.rgb=scales(diffuseColor.rgb,vMapUv);
          #ifdef USE_BUMPMAP
            float relief=texture2D(bumpMap,vBumpMapUv).r-.467;
            diffuseColor.rgb*=1.+.41*relief;
          #endif
        `).replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          #ifdef USE_BUMPMAP
            roughnessFactor=clamp(roughnessFactor-.21*relief,.26,.60);
          #endif
        `).replace('#include <opaque_fragment>',`
          float edge=1.-clamp(abs(dot(normalize(vViewPosition),normal)),0.,1.);
          float facing=clamp(dot(normal,vec3(-.3,.42,.85)),0.,1.);
          outgoingLight+=diffuseColor.rgb*awardFill*(.48+.52*facing);
          outgoingLight+=awardTint*awardStrength*(.006+.16*edge*edge*edge);
          vec3 hot=max(outgoingLight-.58,0.);
          outgoingLight+=hot/(1.+2.65*hot)-hot;
          #include <opaque_fragment>
        `);
    };
    return mat;
  }
  const wet=flexible(new T.MeshPhysicalMaterial({map,color:0xe3ebef,metalness:.26,roughness:.42,
    clearcoat:.45,clearcoatRoughness:.24,bumpMap:scaleRelief(),bumpScale:.13,envMapIntensity:.75}));
  const membrane=flexible(new T.MeshPhysicalMaterial({map,side:T.DoubleSide,roughness:.5,metalness:.12,
    clearcoat:.22,alphaTest:.55,color:0xd6dddf,transparent:true,opacity:.94,forceSinglePass:true}));
  membrane.defines.MEMBRANE=1;
  // The glow mask shares geometry and transforms, with no lighting pass.
  const silhouette=new T.Scene();
  const skinMask=flexible(new T.MeshBasicMaterial(),true);
  const finMask=flexible(new T.MeshBasicMaterial({map,alphaTest:.55,side:T.DoubleSide}),true);
  const rigidMask=new T.MeshBasicMaterial();
  function add(geo,material){
    const mesh=new T.Mesh(geo,material);root.add(mesh);
    const mask=new T.Mesh(geo,material===wet?skinMask:material===membrane?finMask:rigidMask);
    mask.matrixAutoUpdate=false;mask.matrix=mesh.matrixWorld;
    silhouette.add(mask);
    return mesh;
  }
  add(volume(main,hull,212),wet);
  const mandible=add(volume(jaw,chin,50),wet);
  const hinge=new T.Vector3(...vec(297,478,0));
  mandible.geometry.translate(-hinge.x,-hinge.y,0);mandible.position.copy(hinge);
  // Dark oral cavity recessed between the lips.
  const throat=add(new T.SphereGeometry(1,32,16),new T.MeshStandardMaterial({color:0x6a342f,roughness:.55}));
  throat.position.set(...vec(151,419,0));throat.scale.set(78/L,31/L,51/L);
  for(const side of [-1,1]){
    // Convex cornea with independent socket, iris and pupil.
    const center=new T.Vector3(...vec(176,357,side*relief(176,357)));
    for(const [r,offset,color,polish] of [[36,0,0x252a24,.36],[30,4,0xad8742,.33],[24,8,0xc8a761,.3],[17,11,0x080f12,.1]]){
      const orb=add(new T.SphereGeometry(1,36,20),new T.MeshPhysicalMaterial({
        color,metalness:.22,roughness:polish,clearcoat:.8,clearcoatRoughness:.12}));
      orb.position.copy(center);orb.position.z+=side*offset/L;
      orb.scale.set(r/L,r*.96/L,r*.34/L);
    }
    const flash=add(new T.SphereGeometry(3.8/L,12,8),new T.MeshBasicMaterial({color:0xfff5df}));
    flash.position.copy(center).add(new T.Vector3(-8/L,10/L,16/L*side));
    // Branchiostegal margin curving under the operculum.
    const seam=[[395,305],[437,365],[452,414],[437,457],[393,491],[305,511]];
    const line=seam.map(([x,y])=>new T.Vector3(...vec(x,y,side*(relief(x,y)+5))));
    add(new T.TubeGeometry(new T.CatmullRomCurve3(line),42,2/L,6,false),new T.MeshStandardMaterial({color:0x674036}));
  }
  // Loft each membrane between its insertion and its outer edge.
  function fin(base,edge,bow,side=1){
    const a=path(base),b=path(edge);
    const geo=grid(42,14,(u,v)=>{
      const p=a.getPoint(u).lerp(b.getPoint(u),v);
      const z=side*(p.z+Math.sin(Math.PI*v)*(bow+1.25*Math.sin(u*2*Math.PI*12)));
      return [vec(p.x,p.y,z),p.x,p.y];
    });
    const finUv=[];
    for(let i=0;i<=42;i++)for(let j=0;j<=14;j++)finUv.push(i/42,j/14);
    geo.setAttribute('finUv',new T.Float32BufferAttribute(finUv,2));
    return add(geo,membrane);
  }
  fin([[905,168,0],[1060,178,0],[1255,196,0]],
    [[910,156,1],[998,77,5],[1080,17,9],[1140,9,11],[1201,78,8],[1274,164,2],[1261,190,0]],9);
  fin([[1540,236,0],[1605,245,0],[1670,263,0]],
    [[1543,227,0],[1605,202,3],[1648,203,6],[1681,229,3],[1663,254,0]],4);
  fin([[1392,542,0],[1513,493,0],[1610,454,0]],
    [[1410,553,0],[1508,621,14],[1603,658,22],[1638,598,18],[1672,496,9],[1615,466,0]],-6);
  fin([[1790,276,0],[1885,310,0],[1936,382,0],[1880,441,0],[1795,458,0]],
    [[1788,266,0],[1923,221,8],[2054,160,14],[2151,145,21],[2151,246,15],
     [2112,370,0],[2147,487,-10],[2151,610,-23],[2045,595,-10],[1913,520,1],[1797,465,0]],10);
  for(const side of [-1,1]){
    fin([[419,503,relief(419,503)-3],[451,518,relief(451,518)],[478,523,relief(478,523)]],
      [[421,505,82],[479,629,117],[589,706,157],[622,645,141],[618,569,125],[482,521,95]],18,side);
    fin([[1009,565,39],[1053,555,56],[1100,564,42]],
      [[1010,571,53],[1082,671,87],[1180,707,110],[1207,594,89],[1117,566,61]],9,side);
  }
  return {root,silhouette,glow,flex(t,power,fish){
    variety.value.set(fish?.id==='brook'?1:fish?.id==='lake'?2:0,fish?.rare?1:0);
    muscle.value=power*.44;clock.value=t*(fish?.beat??15);
    mandible.rotation.z=-.053*(.5+.5*Math.sin(t*4.7));
  }};
}
