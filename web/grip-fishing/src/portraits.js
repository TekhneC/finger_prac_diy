import * as T from 'three';
import {bodyDepth} from './catch.js';

// Photograph each actual specimen once, using the existing WebGL context.
// Constant framing and neutral light keep the whole catch comparable at night.
export function portraits(renderer,scene,fish,catches){
  const studio=new T.Scene();
  studio.environment=scene.environment;
  studio.environmentIntensity=.75;
  const sun=new T.DirectionalLight(0xfff6e4,2.25);
  sun.position.set(-3,5,4);
  const rim=new T.DirectionalLight(0xd4efff,1.4);
  rim.position.set(1,3,-3);
  const lens=new T.OrthographicCamera(-.53,.53,.245,-.245,.1,5);
  lens.position.z=2;
  const width=848,height=392;
  const target=new T.WebGLRenderTarget(width,height,{samples:4,colorSpace:T.SRGBColorSpace});
  const previous=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
  const pixels=new Uint8Array(width*height*4);
  const root=fish.root;
  studio.add(sun,rim,new T.HemisphereLight(0xfffaff,0xd6e8f5,1.5),root);
  try{
    renderer.setClearAlpha(0);
    root.visible=true;
    root.position.set(0,0,0);root.rotation.set(.06,0,0);
    fish.glow.strength.value=fish.glow.fill.value=0;
    return catches.map(({fish:specimen})=>{
      root.scale.set(1,bodyDepth(specimen),specimen.girth);
      fish.flex(0,0,specimen);
      // Readback binds the resolved framebuffer. Rebind the multisample
      // draw buffer before every fish, even when reusing the same target.
      renderer.setRenderTarget(target);
      renderer.render(studio,lens);
      renderer.setRenderTarget(previous);
      renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      canvas.setAttribute('aria-hidden','true');
      const ctx=canvas.getContext('2d'),frame=ctx.createImageData(width,height);
      const stride=width*4;
      for(let y=0;y<height;y++){
        frame.data.set(pixels.subarray(y*stride,(y+1)*stride),(height-1-y)*stride);
      }
      ctx.putImageData(frame,0,0);
      return canvas;
    });
  }finally{
    root.visible=false;scene.add(root);
    renderer.setRenderTarget(previous);renderer.setClearAlpha(alpha);
    target.dispose();
  }
}
