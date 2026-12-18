import * as T from 'three';

const vertexShader=`
  varying vec2 st;
  void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const blur=`
  varying vec2 st;
  uniform sampler2D source;
  uniform vec2 stepUv;
  void main(){
    // Two Gaussian widths in one pass. R keeps the narrow edge, G spreads
    // diffuse light beyond the fins. The input mask is the opacity channel.
    vec2 sum=vec2(0.),weight=vec2(0.);
    for(int i=-9;i<=9;i++){
      float k=float(i);
      vec2 w=exp(-k*k*vec2(.36,.035));
      vec4 s=texture2D(source,st+stepUv*k);
      #ifdef HORIZONTAL
        sum+=s.aa*w;
      #else
        sum+=s.rg*w;
      #endif
      weight+=w;
    }
    gl_FragColor=vec4(sum/weight,0.,1.);
  }
`;
export function catchGlow(scene,camera,renderer,fish){
  const mask=new T.WebGLRenderTarget(1,1,{samples:4});
  const mid=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  const blurred=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  const quad=new T.PlaneGeometry(2,2);
  const bufferSize=new T.Vector2();
  const pass=new T.Scene();
  const filter=new T.Mesh(quad,new T.ShaderMaterial({
    uniforms:{source:{value:mask.texture},stepUv:{value:new T.Vector2()}},
    vertexShader,fragmentShader:blur,defines:{HORIZONTAL:1},depthTest:false,depthWrite:false
  }));
  const horizontal=filter.material;
  const vertical=new T.ShaderMaterial({
    uniforms:{source:{value:mid.texture},stepUv:{value:new T.Vector2()}},
    vertexShader,fragmentShader:blur,depthTest:false,depthWrite:false
  });
  filter.frustumCulled=false;pass.add(filter);
  const {strength,tint}=fish.glow;
  const bloom=new T.Mesh(quad,new T.ShaderMaterial({
    uniforms:{strength,tint,blurred:{value:blurred.texture},mask:{value:mask.texture}},
    vertexShader,depthTest:false,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    fragmentShader:`
      varying vec2 st;
      uniform sampler2D blurred,mask;
      uniform vec3 tint;
      uniform float strength;
      void main(){
        vec2 halo=texture2D(blurred,st).rg;
        // The broad halo can wash out against bright mountain ridges.
        // Keep a narrow band on the fish side of the same moving outline.
        float inside=smoothstep(.08,.88,texture2D(mask,st).a);
        float outer=dot(halo,vec2(.46,.43));
        float inner=.52*(1.-halo.r);
        float amount=mix(outer,inner,inside)*strength;
        gl_FragColor=vec4(tint,amount);
        #include <colorspace_fragment>
      }
    `
  }));
  bloom.frustumCulled=false;bloom.renderOrder=-1;bloom.visible=false;scene.add(bloom);
  renderer.compileAsync(fish.silhouette,camera);
  renderer.compileAsync(pass,camera);
  filter.material=vertical;renderer.compileAsync(pass,camera);

  let gain=1;
  function set({color=tint.value,intensity=gain}={}){
    tint.value.set(color);
    gain=T.MathUtils.clamp(intensity,0,2);
  }
  function render(reveal,day){
    const lifted=T.MathUtils.smoothstep(reveal,.56,.98);
    strength.value=gain*lifted*(.64+.36*day);
    fish.glow.fill.value=lifted*.30*(1-day);
    bloom.visible=strength.value>.001;
    if(!bloom.visible)return;
    renderer.getDrawingBufferSize(bufferSize);
    const h=Math.min(420,Math.ceil(bufferSize.y/3)),w=Math.ceil(h*camera.aspect);
    for(const target of [mask,mid,blurred])target.setSize(w,h);
    const step=.008*Math.min(1,camera.aspect);
    horizontal.uniforms.stepUv.value.set(step/camera.aspect,0);
    vertical.uniforms.stepUv.value.set(0,step);
    const oldTarget=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
    fish.root.updateWorldMatrix(true,true);
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(mask);renderer.render(fish.silhouette,camera);
    renderer.setClearAlpha(alpha);
    filter.material=horizontal;renderer.setRenderTarget(mid);renderer.render(pass,camera);
    filter.material=vertical;renderer.setRenderTarget(blurred);renderer.render(pass,camera);
    renderer.setRenderTarget(oldTarget);
  }
  return {set,render};
}
