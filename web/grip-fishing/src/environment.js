// The lake is fictional. Its art-directed orbit follows local wall-clock
// time, never a GPS location, and never supplies dt to the fishing game.
import {clamp} from './game.js';
import {diskVisibility} from './terrain.js';
const wrap=h=>((h%24)+24)%24;
const delta=(a,b)=>wrap(b-a+12)-12;
const smooth=(a,b,x)=>{const f=clamp((x-a)/(b-a));return f*f*(3-2*f)};
const mix=(a,b,f)=>a+(b-a)*f;
export const daySeconds=60;
export function localHour(date=new Date()){
  return date.getHours()+date.getMinutes()/60+date.getSeconds()/3600+date.getMilliseconds()/3600000;
}
export function timeText(hour){
  const m=Math.floor(wrap(hour)*60+1e-6)%1440;
  return [Math.floor(m/60),m%60].map(v=>String(v).padStart(2,'0')).join(':');
}
export function phaseName(hour){
  return hour<5?'深夜':hour<8?'清晨':hour<11?'上午':hour<14?'正午':hour<16?'午后':hour<18.7?'黄昏':'夜晚';
}
export function windName(wind){
  return wind<.1?'无风':wind<.56?'轻风':wind<1.14?'微风':'劲风';
}
export const weatherPresets={
  clear:{wind:.40,cover:.10,rain:0},breeze:{wind:1,cover:.40,rain:0},
  overcast:{wind:1.40,cover:.91,rain:0},rain:{wind:1.40,cover:.91,rain:1}
};
function orbit(hour,moon){
  const u=clamp((hour-6)/12);
  // The ridge at the western end of the frame is much higher than the east.
  const west=.066*smooth(.50,.82,u)*(1-smooth(.90,1,u));
  return [.085+.815*u,.567+(moon?.309:.356)*Math.sin(Math.PI*u)+.186*u**4+west];
}
export function lighting(hour){
  const h=wrap(hour),alt=Math.sin((h-6)*Math.PI/12);
  const day=smooth(-.21,.20,alt);
  const evening=smooth(12,15,h);
  const gold=smooth(-.21,.01,alt)*(1-smooth(.03+.15*evening,.60+.09*evening,alt));
  const sun=orbit(h,false),moon=orbit(wrap(h+12),true);
  const sunPower=smooth(-.025,.09,alt),moonPower=smooth(.02,.21,-alt);
  const sunView=sunPower>0?diskVisibility(sun):0,moonView=moonPower>0?diskVisibility(moon):0;
  // Low western light reverses the lighting baked into the dawn plate.
  const dusk=smooth(14.4,17.25,h)*(1-smooth(18.75,19.25,h));
  return {day,gold,sun,moon,sunPower,moonPower,sunView,moonView,dusk};
}
function noise(x,seed){
  const rand=i=>{const v=Math.sin(i*87.17+seed)*7654.321;return v-Math.floor(v)};
  const i=Math.floor(x);
  return mix(rand(i),rand(i+1),smooth(0,1,x-i));
}
export class Environment {
  constructor({clock=localHour,seed=Math.random()*512}={}){
    this.clock=clock;
    this.hour=clock();
    this.mode='local';
    this.seed=seed;
    this.target={...weatherPresets.breeze,direction:null};
    this.wind=1;this.cover=this.target.cover;this.rain=0;
    this.wetness=0;this.direction=1;this.windDistance=0;
    this.elapsed=this.travel=this.treeTime=this.waterTime=0;
    this.update(0);
  }
  setWeather({wind=this.target.wind,cover=this.target.cover,rain=this.target.rain,direction=this.target.direction}){
    if(![wind,cover,rain].every(Number.isFinite)||!(direction===null||Number.isFinite(direction)))
      throw new TypeError('Invalid weather');
    this.target={wind:clamp(wind,0,1.6),cover:clamp(cover),rain:clamp(rain),
      direction:direction===null?null:clamp(direction,-1,1)};
  }
  setAutomatic(enabled,immediate=false){
    this.automatic=enabled;
    this.weatherDue=this.elapsed+(immediate?0:45+45*noise(this.elapsed,this.seed));
  }
  changeWeather(){
    // Independent of the catch lottery. Don't repeat the current preset.
    const choices=Object.values(weatherPresets).filter(p=>
      p.wind!==this.target.wind||p.cover!==this.target.cover||p.rain!==this.target.rain);
    const index=Math.floor(noise(this.elapsed,this.seed+27)*choices.length);
    this.setWeather(choices[index]);
    this.setAutomatic(true);
  }
  setTime(mode,hour=this.hour,duration=2.25){
    if(mode==='local')hour=this.clock();
    if(mode==='cycle')duration=0;
    this.mode=mode;
    this.blend=duration>0?{start:this.hour,delta:delta(this.hour,hour),elapsed:0,duration}:null;
    if(!this.blend)this.hour=wrap(hour);
  }
  update(dt){
    if(this.automatic&&this.elapsed+dt>=this.weatherDue)this.changeWeather();
    if(this.blend){
      const b=this.blend;b.elapsed+=dt;
      this.hour=wrap(b.start+b.delta*smooth(0,b.duration,b.elapsed));
      if(b.elapsed>=b.duration)this.blend=null;
    }else if(this.mode==='local')this.hour=this.clock();
    else if(this.mode==='cycle')this.hour=wrap(this.hour+24*dt/daySeconds);
    this.light=lighting(this.hour);
    // Integrate distance instead of scaling absolute time. A wind change
    // bends the cloud trajectory continuously, even after a long session.
    this.wind=mix(this.wind,this.target.wind,-Math.expm1(-dt/1.4));
    this.cover=mix(this.cover,this.target.cover,-Math.expm1(-dt/2.6));
    // Clouds build before the first drops. Wind, lighting and rainfall can
    // reverse mid-transition without restarting the simulation clock.
    const amount=this.target.rain*smooth(.61,.83,this.cover);
    this.rain=mix(this.rain,amount,-Math.expm1(-dt/(amount>this.rain?1.12:.58)));
    if(amount===0&&this.rain<.001)this.rain=0;
    // Water remains on the tackle after the shower has passed.
    this.wetness=mix(this.wetness,this.rain,-Math.expm1(-dt/(this.rain>this.wetness?1.65:6.5)));
    if(!this.rain&&this.wetness<.005)this.wetness=0;
    this.elapsed+=dt;
    const gust=.72+.49*noise(this.elapsed*.27,this.seed)+.18*(noise(this.elapsed*.71,this.seed+13)-.5);
    this.breeze=this.wind*gust;
    // Screen-right is positive. The weather front veers as the rain builds.
    // A forced heading is for art review and deterministic comparisons only.
    const phase=this.seed*.17;
    const heading=Math.sin(.258*this.elapsed+phase+1.2)+.23*Math.sin(.54*this.elapsed+phase*.63);
    const desired=this.target.direction??mix(1,clamp(heading*1.24,-1,1),this.rain);
    this.direction=mix(this.direction,desired,-Math.expm1(-dt/.68));
    const previous=this.crosswind;
    this.crosswind=this.breeze*this.direction;
    this.windDistance+=dt*((previous??this.crosswind)+this.crosswind)*.5;
    this.travel+=dt*this.wind*(.8+.2*gust)*this.direction;
    this.treeTime+=dt*(.65+.35*this.wind);
    this.waterTime+=dt*(.58+.42*this.breeze);
    return this;
  }
}
