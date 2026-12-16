// Fixed lake camera. One texel represents two pixels in the landscape.
export const summit=[1000,76,416,304];
export const panorama=[0,76,1672,376];
export const slices=49;
export const clamp=x=>Math.min(1,Math.max(0,x));
export function solarRay(hour) {
  const t=clamp((hour-6)/12)*Math.PI;
  // x right, y up, z towards viewer. Sun travels behind the range.
  const y=Math.sin(t);
  const v=[-Math.cos(t),.98*y+.072,-.27-.17*y];
  const l=Math.hypot(...v);
  return v.map(x=>x/l);
}
