import * as T from 'three';
import {world} from '../src/scene.js';
import {Environment,phaseName,timeText,weatherPresets} from '../src/environment.js';
import {createMountains} from '../src/mountains.js';
import {castDuration} from '../src/game.js';
import {makeFly,makeFloat} from '../src/tackle.js';

const $=s=>document.querySelector(s);
let shot='rod',slow=false,paused=false,condition='rain',drag=0;
const macro=()=>shot==='fly'||shot==='float';

// Render the same tackle from close range. Only the landscape is
// defocused, using its live mip chain. No second camera in gameplay.
function studio({scene,camera,renderer,equipment,environment}){
  const fly=makeFly(),bob=makeFloat();
  const mono=new T.LineBasicMaterial({color:0xf6efe4,opacity:.58,transparent:true});
  function line(model,a,b){
    const path=new T.BufferGeometry().setFromPoints([new T.Vector3(0,a,0),new T.Vector3(0,b,0)]);
    model.add(new T.Line(path,mono));
  }
  line(fly,0,.22);line(bob,.149,.46);line(bob,-.108,-.42);
  scene.add(fly,bob);
  for(const model of [fly,bob])model.traverse(o=>o.layers.set(1));
  for(const light of scene.children)if(light.isLight)light.layers.enable(1);
  const target=new T.WebGLRenderTarget(1,1,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const screen=new T.Vector2();
  const bokeh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{land:{value:target.texture},size:{value:screen}},
    depthTest:false,depthWrite:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader:`
      uniform sampler2D land;uniform vec2 size;
      void main(){
        vec2 uv=gl_FragCoord.xy/size;
        float level=max(1.,log2(size.y*.012));
        vec3 c=vec3(0.);
        for(int i=0;i<12;i++){
          float a=float(i)*2.39996;
          vec2 ofs=vec2(cos(a),sin(a))*sqrt(float(i))*.007*size.y/size;
          c+=textureLod(land,uv+ofs,level).rgb;
        }
        gl_FragColor=vec4(c/12.*(.86-.75*dot(uv-.5,uv-.5)),1.);
        #include <colorspace_fragment>
      }`
  }));
  bokeh.frustumCulled=false;bokeh.layers.set(1);bokeh.renderOrder=-30;scene.add(bokeh);
  return ()=>{
    equipment.visible=!macro();
    fly.visible=shot==='fly';bob.visible=shot==='float';
    if(equipment.visible){renderer.render(scene,camera);return}
    const t=environment.elapsed;
    renderer.getDrawingBufferSize(screen);target.setSize(screen.x,screen.y);
    renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.setRenderTarget(null);
    const z=.161*Math.max(1,.54/camera.aspect);
    fly.position.set(.002+.003*Math.sin(1.1*t),1.38+.09*z+.040,-z);
    fly.rotation.set(.10*Math.cos(t),drag+.42*Math.sin(t*.67),.09+.06*Math.sin(t*1.46));
    const dist=.414*Math.max(1,.46/camera.aspect);
    bob.position.set(.003*Math.sin(t),1.38+.09*dist-.019,-dist);
    bob.rotation.set(.073*Math.cos(t),drag+.42*Math.sin(t*.67),.063*Math.sin(t*1.23));
    camera.layers.set(1);renderer.render(scene,camera);camera.layers.set(0);
  };
}

async function start(){
  const environment=new Environment({clock:()=>12,seed:37});
  const draw=world($('#lake'),{environment,peak:await createMountains(),studio});
  const clock=$('input');
  function setHour(h){
    environment.setTime('manual',h,0);
    clock.value=Math.floor(h*60);
    $('time').textContent=timeText(h);
    $('small').textContent=phaseName(h);
    clock.setAttribute('aria-valuetext',timeText(h));
  }
  let t=0;
  function select(next){
    shot=next;t=0;drag=0;
    for(const b of document.querySelectorAll('[data-shot]'))b.setAttribute('aria-pressed',String(b.dataset.shot===shot));
    paused=false;pauseLabel();
  }
  for(const b of document.querySelectorAll('[data-shot]'))b.onclick=()=>select(b.dataset.shot);
  clock.oninput=()=>setHour(+clock.value/60);
  function pauseLabel(){
    $('#pause').textContent=paused?'继续':'暂停';
    $('#pause').setAttribute('aria-pressed',String(paused));
  }
  $('#pause').onclick=()=>{paused=!paused;pauseLabel()};
  $('#slow').onclick=()=>{slow=!slow;$('#slow').setAttribute('aria-pressed',String(slow))};
  const windModes=[['自动风向',null],['风向左',-1],['无风',0],['风向右',1]];
  let windMode=0;
  function weather(next){
    condition=next;
    $('#cloud').setAttribute('aria-pressed',String(next==='overcast'));
    $('#rain').setAttribute('aria-pressed',String(next==='rain'));
    const [label,direction]=windModes[windMode];
    $('#wind').textContent=label;
    const preset={...weatherPresets[next]};
    if(direction===0)preset.wind=0;
    environment.setWeather({...preset,direction});
    // Instant comparison also works on a paused frame.
    Object.assign(environment,preset,{wetness:preset.rain});
    if(direction!==null)environment.direction=direction;
  }
  $('#wind').onclick=()=>{windMode=(windMode+1)%windModes.length;weather(condition)};
  $('#cloud').onclick=()=>weather(condition==='overcast'?'breeze':'overcast');
  $('#rain').onclick=()=>weather(condition==='rain'?'overcast':'rain');
  $('#hide').onclick=()=>document.body.classList.toggle('clean');
  const canvas=$('#lake');
  canvas.style.touchAction='none';
  canvas.onpointerdown=e=>{document.body.classList.remove('clean');canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(macro()&&canvas.hasPointerCapture(e.pointerId))drag+=e.movementX*.011};
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.altKey||e.metaKey||e.ctrlKey)return;
    if(e.code==='Space'){e.preventDefault();$('#pause').click()}
    if(e.code==='KeyH')$('#hide').click();
  });
  const noop=()=>{};
  let prev=performance.now();
  function frame(now){
    const dt=paused?0:Math.min(.05,(now-prev)/1000)*(slow?.31:1);
    prev=now;t+=dt;
    if(macro()||shot==='rod')draw(dt,'home',0,0,0,noop);
    if(shot==='jump')draw(dt,'fight',1.89+t,.76,.55,noop);
    if(shot==='cast'){
      const s=t%(castDuration+2.24)-.46;
      if(s<0)draw(dt,'home',0,0,0,noop);
      else if(s<castDuration)draw(dt,'cast',s,0,0,noop);
      else draw(dt,'wait',s-castDuration,0,0,noop);
    }
    $('#loading').hidden=true;
    requestAnimationFrame(frame);
  }
  setHour(12);weather(condition);select(shot);requestAnimationFrame(frame);
}
start().catch(e=>{$('#loading').textContent='加载失败，请检查 WebGL 2 与硬件加速';console.error(e)});