import {F80} from './f80.js';
import {title,catchFish,roll,summarize} from './catch.js';

export const castDuration=1.35,leadMs=3300,landMs=2350,displayMs=7000;
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export function targetAt(ms,curve){
  if(curve==='fixed')return .8;
  const falling=ms<5000;
  const f=clamp((falling?ms:ms-5000)/5000);
  return (falling?.8:.78)+(falling?-.02:.03)*f*f*(3-2*f);
}
export function band(f,target=.8){
  return f<.7?'drop':f<target-.05?'low':f>target+.05+1e-12?'high':'good';
}

// Presentation observes accepted samples and closed records. Neither the
// smooth target nor the catch lottery is part of the F80 evaluator.
export class Fishing {
  constructor(options,random=Math.random){
    this.session=new F80(options);
    this.random=random;
    this.catches=[];this.reps=[];
    this.reset();
  }
  reset(){
    this.distance=0;this.previous=null;this.force=0;
    this.dice=roll(this.random);
    this.fish=catchFish(1,.5,this.dice);
    this.index=this.session.index;
  }
  get target(){return targetAt(this.session.elapsed,this.session.plan.curve)}
  get summary(){return summarize(this.catches)}
  get zone(){return band(this.force,this.target)}
  advance(ms){
    const s=this.session;
    s.advance(ms);
    this.collect();
    if(s.index!==this.index)this.reset();
  }
  sample(ms,n){
    const s=this.session;
    if(s.done||ms===s.last||!Number.isFinite(n))return;
    if(ms!==s.now)this.advance(ms);
    const {rep,elapsed,target,plan,phase}=s;
    const accepted=s.sample(ms,n);
    if(phase==='fight'&&accepted){
      this.force=n/target.pbN;
      const zone=band(this.force,targetAt(elapsed,plan.curve));
      const stat=this.reps[rep-1]??={inBand:0,severe:false};
      if(zone==='good')stat.inBand++;
      // Game-only severe overload: exceeding the hand's PB.
      if(this.force>1)stat.severe=true;
      // Integrate through contiguous intervals only. Low tension advances
      // slowly, drag advances no faster than steady reeling.
      const last=this.previous;
      const dt=last!==null&&ms-last<=plan.maxGapMs?ms-last:0;
      const speed={drop:0,low:.48,good:1,high:.65}[zone];
      this.distance=Math.min(rep/plan.reps,this.distance+speed*dt/(plan.reps*plan.workMs));
      this.previous=ms;
    }else{
      this.previous=null;this.force=0;
    }
    this.collect();
  }
  endSet(ms){
    const ok=this.session.endSet(ms);this.collect();return ok;
  }
  interrupt(reason){
    this.session.interrupt(reason);this.previous=null;
  }
  collect(){
    const s=this.session;
    while(this.catches.length<s.groups.length){
      const group=s.groups[this.catches.length];
      const rows=s.records.slice(group.firstRecord,group.firstRecord+group.records);
      const count=rows.reduce((a,r)=>a+r.count,0);
      const sum=rows.reduce((a,r)=>a+r.meanN*r.count,0);
      const stats=this.reps.slice(0,rows.length);
      const inBand=stats.reduce((a,r)=>a+r.inBand,0);
      const severe=stats.some(r=>r.severe);
      const quality=count?inBand/count:0;
      const completion=group.completed/s.plan.reps;
      const fish=catchFish(completion,quality,this.dice);
      this.catches.push({group,fish,count,inBand,quality,severe,title:title(quality,severe),
        meanN:count?sum/count:null,peakN:count?Math.max(...rows.filter(r=>r.count).map(r=>r.peakN)):null});
      this.reps=[];
    }
  }
  // The landing and label occupy recovery time. Only the final catch needs
  // a presentation clock beyond the (already closed) task.
  view(afterMs=0){
    const s=this.session,award=this.catches.at(-1);
    const base={time:s.elapsed/1000,progress:this.distance,force:0,fish:this.fish};
    if(s.status==='主动退出')return {...base,state:'complete'};
    if(s.done||s.phase==='recovery'){
      const age=s.elapsed+afterMs;
      if(age<landMs+displayMs){
        const landing=age<landMs;
        return {...base,state:landing?'land':'catch',award,fish:award.fish,
          time:(landing?age:age-landMs)/1000};
      }
      if(s.done)return {...base,state:'complete'};
      if(s.remaining<=leadMs)return opening(leadMs-s.remaining);
      return {...base,state:'recovery'};
    }
    return {...base,state:s.phase,force:this.force,zone:this.zone,rep:s.rep,
      reps:s.plan.reps,workSeconds:s.plan.workMs/1000,restSeconds:s.plan.restMs/1000};
  }
}
export function opening(ms){
  const t=ms/1000;
  return {state:t<castDuration?'cast':'wait',time:t<castDuration?t:t-castDuration,force:0,progress:0};
}
