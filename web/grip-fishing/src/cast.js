import {clamp,castDuration} from './game.js';

const loadTime=.20,releaseTime=.425,flight=castDuration-releaseTime;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};

// Meet the free-flight velocity at release. In flight, drag slows the
// horizontal motion while gravity brings the float to the actual cast mark.
function stroke(t,start,back,launch,speed){
  if(t<loadTime)return start+(back-start)*smooth(t/loadTime);
  const u=clamp((t-loadTime)/(releaseTime-loadTime));
  return back+(launch-back)*smooth(u)+speed*(releaseTime-loadTime)*u*u*(u-1);
}
export function castPosition(out,t,rest,hit){
  const wide=-hit.x/1.078;
  const x0=.355*wide,y0=2.035,z0=-2.51;
  const dx=hit.x-x0,dz=hit.z-z0;
  const speedY=(hit.y-y0)/flight+4.905*flight;
  if(t<releaseTime){
    return out.set(
      stroke(t,rest.x,.275*wide,x0,1.14*dx/flight),
      stroke(t,rest.y,1.585,y0,speedY),
      stroke(t,rest.z,-.86,z0,1.14*dz/flight));
  }
  const s=clamp(t-releaseTime,0,flight),u=s/flight,f=u*(1.14-.14*u);
  return out.set(x0+dx*f,y0+speedY*s-4.905*s*s,z0+dz*f);
}

export function castMotion(t){
  const snap=smooth((t-.205)/.25),u=clamp((t-releaseTime)/flight);
  const lift=.354*smooth(t/.225)*(1-smooth((t-.225)/.29))
    -.078*Math.sin(Math.PI*clamp((t-.515)/.28));
  const load=smooth(t/loadTime);
  // Pivot and leader respond at different times. The rig straightens as
  // the line pays out, then falls tail first before the float resurfaces.
  const swing=smooth((t-.264)/.31);
  const settle=smooth((u-.22)/.78);
  return {
    lift,ready:1-snap,
    pitch:.25*load-1.28*snap+.31*settle,
    roll:-.32*load+.86*snap-.44*settle,
    trail:.24*load-1.32*swing+.75*smooth((u-.34)/.66),
    yaw:-.6*load+1.12*swing-.37*settle,
    length:.133+.39*smooth((t-.30)/.52),
    sag:.014*load+.093*snap*(1-smooth(u))+.023*settle,
    slack:.064*Math.sin(Math.PI*u)+.009*load
  };
}
