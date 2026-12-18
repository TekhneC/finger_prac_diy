// Diffuse stereo rain with individual short impacts. Bake a looping bed
// once so heavy rain never schedules hundreds of live audio nodes.
export function rainBuffer(c,random=Math.random){
  const rate=c.sampleRate,n=rate*7,buffer=c.createBuffer(2,n,rate);
  for(let channel=0;channel<2;channel++){
    const a=buffer.getChannelData(channel);
    let slow=0,fast=0;
    for(let i=0;i<n;i++){
      const sample=random()*2-1;
      slow+=.12*(sample-slow);fast+=.55*(sample-fast);
      a[i]=.28*(fast-slow);
    }
    for(let i=0;i<630;i++){
      const start=Math.floor(random()*n),hz=650+random()*3100;
      const amp=.09+.33*random()**4,decay=.005+.009*random();
      for(let j=0;j<rate*decay*5;j++){
        const t=j/rate;
        const drop=.48*Math.sin(2*Math.PI*hz*t*(1+4*t))+random()-.5;
        a[(start+j)%n]+=amp*drop*Math.min(1,t*1200)*Math.exp(-t/decay);
      }
    }
  }
  return buffer;
}

export class Sound {
  muted=false;
  lastBand='';
  unlock(){
    if(!window.AudioContext)return;
    if(this.ctx){this.ctx.resume();return}
    const c=this.ctx=new AudioContext();
    this.out=c.createGain();this.out.gain.value=this.muted?0:.66;this.out.connect(c.destination);
    this.stopFeedback();
    this.noise=c.createBuffer(1,c.sampleRate*3,c.sampleRate);
    const samples=this.noise.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    for(const [hz,level,rate] of [[410,.105,.13],[1300,.024,.27],[210,.085,.053]]){
      const n=c.createBufferSource(),f=c.createBiquadFilter(),gain=c.createGain();
      n.buffer=this.noise;n.loop=true;f.type='bandpass';f.frequency.value=hz;f.Q.value=.65;
      gain.gain.value=level;
      n.connect(f).connect(gain).connect(this.out);
      const osc=c.createOscillator(),depth=c.createGain();
      osc.frequency.value=rate;depth.gain.value=level*.52;
      osc.connect(depth).connect(gain.gain);osc.start();n.start(0,Math.random()*2);
    }
    this.bird=c.currentTime+3;this.lap=0;this.click=0;
  }
  toggle(){
    this.muted=!this.muted;
    this.unlock();
    if(this.ctx)this.out.gain.setTargetAtTime(this.muted?0:.66,this.ctx.currentTime,.03);
  }
  tone(hz,end,vol,dur,delay=0,noise=false,pan=0,bus=this.out){
    const c=this.ctx;
    if(!c||this.muted)return;
    const t=c.currentTime+delay,v=c.createGain(),s=c.createStereoPanner();
    const src=noise?c.createBufferSource():c.createOscillator();
    let pitch;
    if(noise){
      const f=c.createBiquadFilter();src.buffer=this.noise;f.type='bandpass';f.Q.value=1.2;
      pitch=f.frequency;src.connect(f).connect(v);
    }else{pitch=src.frequency;src.connect(v)}
    pitch.setValueAtTime(hz,t);pitch.exponentialRampToValueAtTime(end,t+dur);
    s.pan.value=pan;v.connect(s).connect(bus);
    v.gain.setValueAtTime(0,t);v.gain.linearRampToValueAtTime(vol,t+Math.min(.024,dur*.18));
    v.gain.exponentialRampToValueAtTime(.00001,t+dur);
    src.start(t);src.stop(t+dur+.02);
  }
  cue(name,power=1,pan=0){
    if(name==='cast')this.tone(380,5300,.42,.67,.24,true,.42);
    if(name==='splash'){
      this.tone(870/power,140,.45*power,.57*power,0,true,pan);
      this.tone(3700,740,.24*power,.84*power,.04,true,pan);
      for(let i=0;i<12*power;i++)this.tone(320+Math.random()*800,1420,.023,.07,.03+i*.043,false,pan);
    }
    if(name==='lost')for(const i of [0,1,2])this.tone(247,140,.14,.29,.19*i);
  }
  // A replaceable bus also mutes already scheduled notes on release.
  stopFeedback(){
    if(!this.ctx)return;
    this.feedback?.disconnect();
    this.feedback=this.ctx.createGain();this.feedback.connect(this.out);
    this.lastBand='';this.stage='';this.count=null;this.relaxBeat=null;
    this.click=0;this.preview=false;
  }
  signal(hz,end,vol,dur,delay=0,noise=false,pan=0){
    this.tone(hz,end,vol,dur,delay,noise,pan,this.feedback);
  }
  award({voice,splash}){
    const small=voice==='small',deep=voice==='deep';
    this.cue('splash',splash*(small?.75:.86));
    const notes=small?[523,659]:[392,494,587,784];
    notes.forEach((f,i)=>this.tone(f,f,small?.064:.082,small?.7:1.23,.17+i*.115));
    if(deep){
      this.tone(220,65,.41,1.42,0,true);
      this.tone(1568,1568,.046,2.6,.56);
      this.tone(1175,1175,.041,2.8,.72);
    }
  }
  instruct(s,band){
    if(!this.ctx)return;
    const stage=s.phase+'-'+s.start;
    if(stage!==this.stage){
      this.stopFeedback();this.stage=stage;
      if(s.phase==='fight'){
        this.signal(680,680,.105,.26);this.signal(1020,1020,.09,.29,.14);
        this.signal(210,890,.11,1.45,.15,true);
      }else{
        this.signal(880,440,.14,.14);
        this.signal(440,220,.145,.23,.085);
      }
    }
    if(s.phase!=='fight'){
      if(!s.done&&s.remaining<=2000){
        const sec=Math.ceil(s.remaining/1000);
        if(sec!==this.count){
          this.count=sec;this.signal(sec===2?524:660,380,.094,.21);
        }
      }
      return;
    }
    if(s.elapsed<s.plan.graceMs)return;
    if(s.plan.curve==='wave'&&s.elapsed>=4500&&!this.preview){
      this.preview=true;
      this.signal(350,1650,.19,.83,0,true,-.45);
    }
    const now=this.ctx.currentTime;
    const b=s.warning?'warning':band;
    if(b!==this.lastBand||now>=this.remind){
      if(b==='warning'){
        for(const delay of [0,.24])this.signal(164,164,.16,.32,delay);
      }
      if(b==='low'){this.signal(294,294,.086,.26);this.signal(494,494,.09,.33,.15)}
      if(b==='high')[1160,770,530].forEach((f,i)=>this.signal(f,f,.085,.27,.125*i));
      this.lastBand=b;this.remind=now+2.1;
    }
    if(s.releaseSince!==null){
      const beat=Math.floor((s.now-s.releaseSince)/1000);
      if(beat!==this.relaxBeat&&beat<2){
        this.relaxBeat=beat;
        this.signal(beat?440:554,330,.076,.26,beat?0:.46);
      }
    }else this.relaxBeat=null;
    if((b==='good'||b==='high')&&now>=this.click){
      const ok=b==='good';
      this.signal(ok?2450:4650,ok?1050:3300,.19,.054,0,true,.55);
      this.signal(ok?840:1830,ok?580:1320,.027,.044,0,false,.55);
      this.click=now+(ok?.104:.049);
    }
  }
  rainfall(amount){
    if(!this.ctx||(!amount&&!this.rainGain)||amount===this.rainLevel)return;
    const c=this.ctx;
    if(!this.rainGain){
      const src=c.createBufferSource();
      src.buffer=rainBuffer(c);src.loop=true;
      this.rainGain=c.createGain();this.rainGain.gain.value=0;
      src.connect(this.rainGain).connect(this.out);
      src.start();
    }
    this.rainLevel=amount;
    this.rainGain.gain.setTargetAtTime(.38*amount,c.currentTime,.12);
  }
  tick(rain=0){
    this.rainfall(rain);
    if(!this.ctx||this.muted)return;
    const t=this.ctx.currentTime;
    if(t>=this.lap){
      this.tone(710,250,.064,.98,0,true,Math.random()-.5);this.lap=t+.8+Math.random()*1.8;
    }
    if(t>=this.bird&&rain<.15){
      const pan=Math.random()*1.6-.8;
      for(let i=0;i<3;i++)this.tone(2450+i*300,3900-i*480,.022,.18,i*.19,false,pan);
      this.bird=t+7+Math.random()*12;
    }
  }
}
