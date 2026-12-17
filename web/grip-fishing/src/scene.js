import * as T from 'three';
import {lake} from './lake.js';
import {rod} from './gear.js';
import {trout} from './trout.js';
import {probe} from './finish.js';
import {spraySystem} from './splash.js';
import {rainfall} from './rain.js';
import {castMotion} from './cast.js';
import {tackle} from './tackle.js';
import {Environment} from './environment.js';
import {airPerspective} from './air.js';
import {catchGlow} from './glow.js';
import {clamp,band} from './game.js';
import {fightMotion} from './fight-motion.js';
import {displayLength,bodyDepth} from './catch.js';
import {portraits} from './portraits.js';
const V=T.Vector3,pi=Math.PI;
const smooth=x=>T.MathUtils.smoothstep(x,0,1);
export function world(canvas,{fixedResolution=false,initialWeather='layers',environment=new Environment(),peak=null,studio}={}){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(53,1,.045,850);
  camera.position.set(0,1.38,0);
  scene.environment=probe();
  scene.environmentIntensity=.8;
  const equipment=new T.Group();scene.add(equipment);
  const water=lake(scene,camera,renderer,peak),gear=rod(equipment,camera),fish=trout(scene,map=>renderer.initTexture(map));
  water.setWeather(initialWeather,true);
  const hemi=new T.HemisphereLight(0xfff4e4,0xaeccda,1.49);
  const key=new T.DirectionalLight(),fill=new T.DirectionalLight(0xe8f4ff);
  const rim=new T.DirectionalLight(0xffefd2);
  fill.position.set(3,4,4);rim.position.set(-4,1,2);
  scene.add(hemi,key,fill,rim);
  const warm=new T.Color(0xffc482),cool=new T.Color(0x97bbff);
  function illuminate({light,cover}){
    const {day,gold,sun,moon}=light;
    const clear=1-.79*smooth((cover-.4)/.6);
    const exposure=1-light.dusk*(1-light.sunView);
    const daylight=day*(.62+.38*clear)*(1-light.dusk*.19)*(.83+.17*exposure);
    scene.environmentIntensity=.15+.68*daylight;
    hemi.color.setHex(0xeef6ff).lerp(warm,.38*gold*exposure).lerp(cool,1-day);
    hemi.intensity=.52+1.06*daylight;
    key.color.setHex(0xfff8ec).lerp(warm,gold).lerp(cool,1-day);
    key.position.set(((sun[0]-.5)*light.sunPower+(moon[0]-.5)*light.moonPower)*17,4+5*(day-gold*.55),-4);
    key.intensity=.50+clear*(3.4*day*exposure+.68*light.moonPower);
    fill.intensity=.46+1.38*daylight;
    rim.intensity=.18+1.05*daylight;
  }
  let quality=1,slowFrames=0;
  function resize(){
    const [width,height]=peak?.viewport?.()??[innerWidth,innerHeight];
    camera.aspect=width/height;
    camera.updateProjectionMatrix();camera.projectionMatrix.elements[9]=.18;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    renderer.setPixelRatio(quality*Math.min(devicePixelRatio,1.65,Math.sqrt(2700000/(width*height))));
    renderer.setSize(width,height,false);water.resize();
  }
  resize();addEventListener('resize',resize);
  const setRig=tackle(equipment,camera);
  const {plate,dim,crop}=water.backdrop;
  const tintGear=airPerspective(equipment,plate,dim,crop);
  const spray=spraySystem(scene,water);
  const rain=rainfall(scene,dim);
  const glow=catchGlow(scene,camera,renderer,fish);
  const composite=studio?.({scene,camera,renderer,equipment,environment});
  // Compile the trout and splash materials during startup, before the first
  // airborne frame. The trout atlas uploads as soon as it finishes decoding.
  renderer.compileAsync(scene,camera);
  let t=0,ripple=-1,lastState='',lastJump=-1,load=0,stow=0,foam=0;
  const target=new V(),surface=new V(),mouth=new V(),lastPoint=new V(),velocity=new V();
  const wake=new V();
  let stillSide=0,anchor=0,award=null;
  function draw(dt,state,time,progress,force,sound,view={}){
    equipment.visible=state!=='complete';
    const specimen=view.fish;
    const resting=state==='rest';
    if(dt>.043)slowFrames++;else slowFrames=Math.max(0,slowFrames-1);
    if(!fixedResolution&&slowFrames>20&&quality>.7){quality*=.83;slowFrames=0;resize()}
    t+=dt;environment.update(dt);illuminate(environment);water.tick(t,environment);tintGear(environment);
    const fight=state==='fight',land=state==='land',caught=state==='catch';
    const cast=state==='cast',active=fight||state==='replay'||state==='blePreview';
    const s=fight?time:0,wide=Math.min(1,camera.aspect/1.6);
    const near=innerHeight<675?9.5:7.9;
    const reveal=land?smooth(time/2.25):caught?1:0;
    const hooked=fight||resting;
    const range=active||resting||land||state==='wait'?14-(14-near)*progress:12;
    const path=hooked?fightMotion(state,time,progress,range,wide,view):null;
    const waterDistance=path?.depth??range;
    const {cycle,jump,airborne:jumping,coast=0}=path??{};
    if(land&&lastState!==state)anchor=stillSide;
    const side=hooked?path.side:land?anchor*(1-reveal):caught?0:-.077;
    stillSide=side;
    surface.set(waterDistance*side*wide,.01,-waterDistance);
    if(cast)surface.set(-1.078*wide,.01,-14);
    const continuing=hooked&&(lastState==='fight'||lastState==='rest');
    if(state!==lastState&&!continuing)lastPoint.copy(surface);
    velocity.subVectors(surface,lastPoint).divideScalar(Math.max(dt,.001)).clampLength(0,6);
    lastPoint.copy(surface);
    target.copy(surface);
    let lift=0,shake=0;
    const motion=cast?castMotion(time):null;
    if(cast)lift=motion.lift;
    function impact(power){
      spray.burst(surface,t,power,velocity);
      // Reserve the first beat of the landing for the release cue.
      if(!land)sound('splash',power,clamp(side*2,-1,1));
    }
    if(state!==lastState){
      if(state==='wait'){velocity.set(-.35,0,-3.4);impact(.63);ripple=t+.4}
      if(fight&&path.strike)impact(1.2);
      if(land){velocity.set(0,0,2.4);impact(specimen?.splash??.94)}
      lastState=state;lastJump=-1;
    }
    if(fight)shake=(1-coast)*(.32*Math.sin(s*18)+.22*Math.sin(s*25)+(path.strike?Math.exp(-s*3)*Math.sin(s*37):0));
    shake+=coast*(.105*Math.sin(t*6)+.055*Math.sin(t*11));
    if(state==='wait')shake=Math.sin(time*33)*smooth(time-1);
    const strength=specimen?.splash??1;
    if(jumping&&cycle>lastJump){lastJump=cycle;impact(.98*strength)}
    if(fight&&jump===1&&lastJump===cycle){impact(1.42*strength);lastJump+=.5}
    const circling=coast>0&&path.submerge<.21;
    if(fight&&!jumping&&!circling&&t>foam){
      const stroke=clamp(Math.abs(force-load)*2.8);
      const strength=.21+.052*velocity.length()+.12*force+.19*stroke;
      spray.burst(surface,t,Math.min(.62,strength),velocity,false);
      foam=t+.054;
    }

    if((state==='wait'||active&&!fight)&&t>ripple){
      if(active&&Math.abs(force-load)>.055){
        spray.burst(surface,t,.34+Math.min(.26,Math.abs(force-load)),velocity,false);
        ripple=t+.15;
      }else{
        water.splash(surface,t,.31);ripple=t+(active?.7:time<.83?.56:.44);
      }
    }
    if(specimen&&award!==specimen&&(land||caught)){
      draw.setCatchGlow(specimen.glow);award=specimen;
    }
    fish.root.visible=jumping||circling||land||caught;
    if(fish.root.visible){
      const f=fish.root;
      const length=specimen?.cm??50;
      const body=specimen?.girth??1;
      const depth=bodyDepth(specimen);
      const scale=specimen?.cm?clamp(.12+.016*length,.47,1.35):.84;
      const display=displayLength(length,camera.aspect);
      const size=T.MathUtils.lerp(scale,display,reveal);
      f.scale.set(size,size*depth,size*body);
      if(circling){
        // Keep the mouth under the line and the wake behind the tail.
        // The lake depth buffer naturally hides the submerged portion.
        f.rotation.set(path.roll,path.yaw,0,'YXZ');
        f.position.set(.497*size,0,0).applyQuaternion(f.quaternion).add(surface);
        f.position.y=-path.submerge*size*depth;
        if(t>foam){
          wake.set(.38*size,0,0).applyQuaternion(f.quaternion).add(f.position);
          wake.y=.006;
          const wakePower=smooth((.21-path.submerge)/.16);
          spray.burst(wake,t,.30+wakePower*(.14+.09*strength),velocity,false);
          water.splash(surface,t,.43*wakePower);
          foam=t+.11;
        }
      }else if(jumping){
        f.position.copy(surface);f.position.y+=.5*9.81*path.flight**2*jump*(1-jump);
        f.rotation.set(.26*Math.sin(9*s),(path.rightward?pi:0)+.18*Math.sin(5*s),1.93*(jump-.5),'YXZ');
      }else{
        const z=1.76;
        f.position.set(surface.x,.13+reveal*(1.52+.012*Math.sin(t*1.9))+.45*Math.sin(reveal*pi),-range+reveal*(range-z));
        f.rotation.set(.09,Math.sin(t*1.08)*.28,-.74*(1-reveal)+.05*Math.sin(t*2),'YXZ');
      }
      fish.flex(t,circling?.35:.74-.68*reveal,specimen);
      if(!circling){
        const lip=f.localToWorld(mouth.set(-.497,-.008,.002));
        target.lerp(lip,jumping?smooth(Math.min(jump,1-jump)*7):1);
      }
    }
    const zone=view.zone??band(force);
    const tension=fight?(zone==='high'?1.15:zone==='low'?.36:zone==='drop'?force*.39:force*.87):force;
    // A hooked fish keeps a slight bend even while the player is still
    // taking up slack. This is visual only, never a force sample.
    const pull=hooked?T.MathUtils.lerp(Math.max(.19,tension),.29+.043*Math.sin(t*4.5),coast):
      active?tension:land?.45*(1-reveal):.065;
    load=T.MathUtils.damp(load,pull,9-4*coast,dt);
    stow=T.MathUtils.damp(stow,reveal,6,dt);
    const ready=setRig(t,state,time,load,surface,target,water,environment.light.day,motion);
    if(setRig.touch)spray.burst(setRig.touch,t,.31,velocity.set(-.8,0,-3));
    gear(t,dt,target,load,lift,shake,land?1:fight?(zone==='good'?1:zone==='low'?.48:0):0,stow,ready,jumping?setRig.tow:null,environment,motion,water.live);
    spray.step(t);
    rain(environment,target,water.live);
    glow.render(reveal,environment.light.day);
    if(composite)composite();else renderer.render(scene,camera);
  }
  draw.setCatchGlow=glow.set;
  draw.portraits=catches=>portraits(renderer,scene,fish,catches);
  draw.setWeather=water.setWeather;
  draw.environment=environment;
  draw.setSway=water.setSway;
  return draw;
}
