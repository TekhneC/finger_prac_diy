// Demo mechanics only. Rendering never decides the catch or training metrics.
export const low=.38,high=.68,goal=10;
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const band=f=>f<low?'low':f>high?'high':'good';
export class Round {
  constructor(){
    this.phase='cast'; this.t=0; this.progress=0; this.fightTime=0;
  }
  enter(phase){this.t=0;this.phase=phase}
  tick(dt,force){
    this.t+=dt;
    if(this.phase==='cast'&&this.t>=1.35)this.enter('wait');
    else if(this.phase==='wait'&&this.t>=1.95)this.enter('fight');
    else if(this.phase==='fight'){
      this.fightTime+=dt;
      if(band(force)==='good')this.progress+=dt/goal;
      if(this.progress>=1-1e-8){this.progress=1;this.enter('land')}
      else if(this.fightTime>=45)this.enter('escape');
    }else if(this.phase==='land'&&this.t>=2.5)this.enter('catch');
  }
}
