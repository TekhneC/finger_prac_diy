import * as T from 'three';

// A short aerial-perspective pass on the tackle only. Use a broad mip of
// the lake plate for reflected colour, never project its detail on the rod.
export function airPerspective(group,plate,dim,crop){
  const air={value:new T.Vector4()};
  const rodLight={value:new T.Vector3()};
  const sky={value:new T.Color()},water={value:new T.Color()};
  const tint=new T.Color(0xffc58b),moon=new T.Color(0x405679);
  const seen=new Set();
  group.traverse(obj=>{
    if(!obj.isMesh&&!obj.isLine)return;
    for(const mat of [obj.material].flat()){
      if(seen.has(mat))continue;
      seen.add(mat);
      if(obj.isLine)continue;
      if(!mat.isMeshStandardMaterial)continue;
      mat.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,{air,rodLight,airSky:sky,airWater:water,airPlate:plate,airDim:dim,airCrop:crop});
        shader.fragmentShader=`
          uniform vec4 air;
          uniform vec3 rodLight; // diffuse sky, visible direct light, retained water
          uniform vec3 airSky,airWater;
          uniform vec2 airDim,airCrop;
          uniform sampler2D airPlate;
        `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          #ifdef FISHING_ROD
            float shade=rodLight.x;
            float wet=rodLight.z;
            // Under a cloud deck, broaden the light source on polished hardware.
            roughnessFactor=mix(roughnessFactor,max(roughnessFactor,.49-.045*wet),shade);
            #ifdef CORK_GRIP
              float pores=texture2D(map,vMapUv*vec2(.47,.33)).g;
              float soaked=smoothstep(.01,.93,wet*(1.24-.56*pores));
              diffuseColor.rgb*=mix(vec3(1.),vec3(.58,.48,.41),soaked);
              roughnessFactor-=.14*soaked;
            #else
              diffuseColor.rgb*=1.-.12*wet;
            #endif
          #endif
        `).replace('#include <lights_physical_fragment>',`
          #include <lights_physical_fragment>
          #if defined(FISHING_ROD) && defined(USE_CLEARCOAT)
            material.clearcoatRoughness=mix(material.clearcoatRoughness,.52-.06*wet,shade);
            material.clearcoat*=1.-.64*shade;
          #endif
        `).replace('#include <aomap_fragment>',`
          #include <aomap_fragment>
          #ifdef FISHING_ROD
            reflectedLight.directSpecular*=rodLight.y;
            reflectedLight.indirectSpecular*=1.-shade*mix(.56,.42,air.x);
            #ifdef USE_CLEARCOAT
              clearcoatSpecularDirect*=rodLight.y;
              clearcoatSpecularIndirect*=1.-.65*shade;
            #endif
          #endif
        `).replace('#include <opaque_fragment>',`
          vec2 framing=(gl_FragCoord.xy/airDim-vec2(.5,.41))*airCrop+vec2(.5,.411);
          float distanceFade=smoothstep(.50,3.20,vViewPosition.z);
          float grazing=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),2.);
          float overhead=smoothstep(-.64,.84,normal.y);
          float upper=smoothstep(.35,.81,framing.y);
          vec3 ambient=mix(airWater,airSky,.54*overhead+.46*upper);
          vec3 backdrop=textureLod(airPlate,framing,5.5).rgb;
          ambient=mix(ambient,backdrop,.32*air.x);
          float towardSun=exp(-length((framing-air.zw)*vec2(1.77,1.))*5.);
          vec3 wrap=ambient+vec3(.54,.29,.085)*towardSun*air.x;
          #ifdef FISHING_ROD
            wrap=mix(wrap,ambient*.41,shade);
            // A wide diffuse skylight keeps the reel curved in silhouette.
            float strip=smoothstep(.24,1.,dot(normal,normalize(vec3(-.47,.64,.61))));
            outgoingLight+=ambient*shade*metalnessFactor*(.009+.093*strip*strip);
          #endif
          float haze=(.012+.139*distanceFade)*(1.+air.y*.68);
          // Roll off hard white highlights without flattening the cork grain.
          vec3 over=max(outgoingLight-.42,vec3(0.));
          outgoingLight=outgoingLight-over+over/(1.+1.26*over);
          outgoingLight=mix(outgoingLight,ambient,haze);
          outgoingLight+=wrap*grazing*(.09+.19*distanceFade);
          #include <opaque_fragment>
        `);
      };
    }
  });
  return function(env){
    const {light:{day,gold,sun,sunView,sunPower,moonView,moonPower},cover}=env;
    const clouds=T.MathUtils.smoothstep(cover,.42,.89);
    const beam=(1-clouds)*(sunView*sunPower+.21*moonView*moonPower);
    rodLight.value.set(1-beam,T.MathUtils.lerp(.115+.075*day,1,beam),env.wetness);
    air.value.set(day,Math.max(0,(cover-.4)/.6),sun[0],sun[1]);
    sky.value.setHex(0xb5d5ee).lerp(tint,gold*.53).lerp(moon,1-day);
    water.value.setHex(0x498391).lerp(tint,gold*.22).lerp(moon,1-day);
  };
}
