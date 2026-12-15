// Same fixed projection for sky, reflected rays and scene lighting.
// Heights are in plate pixels measured down from the top.
// Visible crest, sampled every four pixels from x=212 to x=1536.
// The two outer banks are behind the moving spruce meshes.
const crest=[
  385,382,382,382,377,378,378,376,374,370,367,369,371,373,373,373,370,367,363,361,358,356,
  358,360,357,359,358,356,355,352,346,344,343,344,348,350,350,348,348,346,348,349,350,350,
  347,341,338,336,335,326,318,313,314,312,312,314,311,309,309,307,305,304,303,301,300,302,
  301,304,306,309,311,312,312,309,306,305,305,306,306,305,300,297,296,296,299,302,303,302,
  305,305,305,308,304,305,306,312,315,316,316,314,313,314,315,315,311,303,297,295,293,291,
  282,278,276,275,276,278,278,274,269,267,268,268,268,265,262,261,259,253,252,248,246,241,
  235,230,228,227,228,231,232,231,233,232,235,236,234,232,235,239,244,246,246,245,247,245,
  247,249,249,249,247,246,242,238,233,230,231,230,226,223,220,220,223,223,224,225,227,226,
  227,224,217,212,210,212,211,213,212,208,199,191,188,183,180,181,182,183,188,188,187,187,
  189,194,195,196,195,196,199,198,196,195,196,196,194,192,189,183,179,180,180,181,177,178,
  178,178,176,175,165,159,159,160,154,149,146,143,136,126,116,112,106,104,104,103,100,95,
  91,90,89,89,89,87,88,90,92,94,93,93,96,100,104,108,109,107,108,112,116,123,
  126,127,128,130,131,135,135,135,138,141,145,144,143,141,140,142,143,144,142,140,140,141,
  141,145,148,154,165,166,169,172,174,177,174,176,179,181,187,188,189,191,192,191,186,183,
  177,170,167,165,167,170,172,174,177,179,179,181,183,186,185,186,188,187,189,190,192,196,
  197,198
];
const outline=[[0,373],[24,356],[53,385],[95,391],[131,394],[157,402],
  [184,397],[202,390],...crest.map((y,i)=>[212+4*i,y]),[1584,223],[1672,238]];

export const profile=new Uint16Array(1672);
for(let x=0,n=1;x<profile.length;x++){
  while(x>outline[n][0])n++;
  const [x0,y0]=outline[n-1],[x1,y1]=outline[n];
  profile[x]=Math.round(y0+(y1-y0)*(x-x0)/(x1-x0));
}
function horizon(u){
  // Match the half-texel offset and linear filtering of the ridge texture.
  const x=Math.max(0,Math.min(profile.length-1,u*profile.length-.5)),i=Math.floor(x);
  return 1-(profile[i]+(profile[Math.ceil(x)]-profile[i])*(x-i))/941;
}
// Integrate vertical slices of a disk over the irregular silhouette.
// All samples depend only on the light position, never on the water pixel.
export function diskVisibility([x,y]){
  let area=0,total=0;
  for(let i=-6;i<=6;i++){
    const r=i/6.5,halfHeight=.021*Math.sqrt(1-r*r);
    const height=y-horizon(x+.0118*r);
    area+=Math.min(2*halfHeight,Math.max(0,height+halfHeight));
    total+=2*halfHeight;
  }
  return area/total;
}
