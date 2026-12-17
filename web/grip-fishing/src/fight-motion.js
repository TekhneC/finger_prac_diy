// A single path spans the last part of the pull, the rest and the next pull.
// Zero is the release cue. The next rep picks up the same orbit at restSeconds.
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const lateral=s=>-.077*(1-smooth(s/1.4))+smooth(s/.9)*(.217*Math.sin(s*1.36)+.054*Math.sin(s*2.9));
const period=5.3,flight=.84,firstJump=2.4;

export function fightMotion(state,time,progress,range,wide,
  {rep=1,reps=1,workSeconds=10,restSeconds=6}={}){
  const rest=state==='rest';
  const resuming=!rest&&rep>1&&time<firstJump;
  const easingOut=!rest&&rep<reps&&time>workSeconds-1.15;
  const cycle=Math.floor(time/period),takeoff=cycle*period+firstJump;
  const jump=rest?0:Math.max(0,Math.min(1,(time-takeoff)/flight));
  const airborne=jump>0&&jump<1;
  const start=lateral(takeoff),end=lateral(takeoff+flight);
  const offset=airborne?start+(end-start)*jump:lateral(time);
  const direction=rep%2?1:-1;
  const side=direction*offset*(1-progress*.64)*smooth((1-progress)*10);
  const sign=resuming?-direction:direction;
  const u=rest?time:resuming?time+restSeconds:time-workSeconds;
  const coast=rest?1:resuming?1-smooth(time/firstJump):easingOut?smooth(1+u/1.15):0;
  const angle=u*1.48+.45;
  const sin=Math.sin(angle),cos=Math.cos(angle);
  const hold=sign*(.105*(1-progress*.64)+.077*sin);
  const depth=range+.43*cos*coast;
  return {
    side:side+(hold-side)*coast,depth,coast,cycle,jump,airborne,flight,
    rightward:(end-start)*direction>0,
    // The mesh faces local -X. Follow the tangent as the fish turns
    // back into the lake. Keep the back visible until the dive, even
    // for the smaller, slender fish at the far end of the line.
    yaw:Math.atan2(.43*sin,-sign*.077*range*wide*cos),
    roll:.20*Math.sin(angle*2),
    submerge:.009+.023*Math.sin(2*angle+.54)+.24*(1-coast)**3,
    strike:!rest&&rep===1
  };
}
