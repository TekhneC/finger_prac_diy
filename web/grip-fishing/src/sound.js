// Synthesized wind, water, mechanical clicks, birds and discrete cues.
export class Sound {
  muted=false;
  lastBand='';
  unlock(){
    if(!window.AudioContext)return;
    if(this.ctx){this.ctx.resume();return}
    const c=this.ctx=new AudioContext();
    this.out=c.createGain();this.out.gain.value=this.muted?0:.66;this.out.connect(c.destination);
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
  tone(hz,end,vol,dur,delay=0,noise=false,pan=0){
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
    s.pan.value=pan;v.connect(s).connect(this.out);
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
    const cues={fight:[680,1020],low:[280,470],high:[1160,770,530],good:[784],
      land:[660,440,330],catch:[523,659,784,1046],escape:[350,260],lost:[190,190,190]};
    cues[name]?.forEach((f,i)=>this.tone(f,f,name==='good'?.045:.115,name==='catch'?.89:.33,i*.135));
    if(name==='fight'){this.lastBand='';this.next=(this.ctx?.currentTime??0)+.62}
  }
  tick(b){
    if(!this.ctx||this.muted)return;
    const t=this.ctx.currentTime;
    if(t>=this.lap){
      this.tone(710,250,.064,.98,0,true,Math.random()-.5);this.lap=t+.8+Math.random()*1.8;
    }
    if(t>=this.bird){
      const pan=Math.random()*1.6-.8;
      for(let i=0;i<3;i++)this.tone(2450+i*300,3900-i*480,.022,.18,i*.19,false,pan);
      this.bird=t+7+Math.random()*12;
    }
    if(!b){this.lastBand='';return}
    if(t>this.next&&(b!==this.lastBand||b!=='good'&&t>this.remind)){
      this.cue(b);this.lastBand=b;this.next=t+.34;this.remind=t+2.1;
    }
    if(b!=='low'&&t>=this.click){
      const ok=b==='good';
      this.tone(ok?2450:4650,ok?1050:3300,.19,.054,0,true,.55);
      this.tone(ok?840:1830,ok?580:1320,.027,.044,0,false,.55);
      this.click=t+(ok?.104:.049);
    }
  }
}
