import * as T from 'three';

// Staggered, overlapping scale rims. Mipmaps smooth out the microrelief
// when the trout is far away. The head, gills and fins stay smooth.
export function scaleRelief(){
  const atlas=document.createElement('canvas');
  atlas.width=2172;atlas.height=724;
  const ctx=atlas.getContext('2d');
  ctx.fillStyle='#777';ctx.fillRect(0,0,2172,724);
  for(let col=110;col>=24;col--){
    const x=col*18;
    const fade=T.MathUtils.smoothstep(x,460,600)*(1-T.MathUtils.smoothstep(x,1700,1920));
    ctx.globalAlpha=fade;
    for(let row=0;row<38;row++){
      const y=row*20+10*(col%2)+9*Math.sin(x*.003+row*.09);
      ctx.beginPath();ctx.ellipse(x,y,15,11,0,0,Math.PI*2);
      const ridge=ctx.createLinearGradient(x-7,y-8,x+12,y+5);
      ridge.addColorStop(0,'#444');ridge.addColorStop(.75,'#909090');
      ridge.addColorStop(1,'#d8d8d8');
      ctx.fillStyle=ridge;ctx.fill();ctx.strokeStyle='#303030';ctx.lineWidth=1.5;ctx.stroke();
    }
  }
  const tex=new T.CanvasTexture(atlas);
  tex.anisotropy=4;
  return tex;
}

// One small linear mask atlas shared by all six appearances. G holds the
// blue halos, R their red centres, B the cream spots of lake trout.
export function markings(){
  const c=document.createElement('canvas');
  c.width=1086;c.height=362;
  const g=c.getContext('2d');
  let seed=327;
  const rnd=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  g.scale(.5,.5);
  g.fillStyle='black';g.fillRect(0,0,2172,724);
  g.globalCompositeOperation='lighter';
  function spot(x,y,w,h,color){
    g.beginPath();g.ellipse(x,y,w,h,rnd()-.5,0,Math.PI*2);
    g.fillStyle=color;g.fill();
  }
  for(let j=0;j<15;j++)for(let i=0;i<49;i++){
    const x=45*i+43*rnd(),y=46*j+42*rnd();
    const r=(4+10*rnd())*(x<415||x>1800?.65:1);
    spot(x,y,r*1.16,r*.83,'#0000cf');
    spot(x,y,r*.85,r*.65,'#000030');
  }
  for(let j=0;j<4;j++)for(let i=0;i<17;i++){
    const x=464+i*77+43*rnd(),y=282+j*47+28*rnd();
    const r=5+rnd()*6;
    if(rnd()<.36)continue;
    spot(x,y,r*1.88,r*1.82,'#008000');
    spot(x,y,r*1.48,r*1.41,'#007f00');
    spot(x,y,r,r*.93,'#ff0000');
  }
  const tex=new T.CanvasTexture(c);
  tex.anisotropy=4;
  return tex;
}

export const pigment=`
  uniform sampler2D spots;
  uniform vec2 variety;
  #ifdef MEMBRANE
    varying vec2 finCoord;
  #endif
  vec3 scales(vec3 base,vec2 uv){
    float kind=variety.x,rare=variety.y;
    vec2 p=vec2(uv.x,1.-uv.y);
    float tone=dot(base,vec3(.26,.64,.10));
    // Retain the atlas' scales, fin rays and operculum under the pigments.
    float grain=.38+1.04*sqrt(tone);
    float fleck=sin(uv.x*763.+2.3*sin(uv.y*479.))*sin(uv.y*475.);
    grain*=1.+.105*fleck;
    float head=1.-smoothstep(.14,.24,p.x);
    if(kind<.5){
      if(rare<.5)return base*mix(vec3(.59,1.05,1.15),vec3(1.),smoothstep(.28,.46,p.y));
      vec3 amber=mix(vec3(.45,.185,.023),vec3(.97,.54,.105),smoothstep(.24,.58,p.y));
      amber=mix(amber,vec3(.99,.83,.5),smoothstep(.54,.84,p.y));
      return amber*(.21+1.25*sqrt(tone))*(1.+.06*fleck);
    }
    vec3 mask=texture2D(spots,uv).rgb*(1.-.68*head);
    #ifdef MEMBRANE
    if(p.x<.82&&p.y>.62&&kind<1.5){
      vec3 red=mix(vec3(.54,.129,.028),vec3(.9,.097,.015),rare)*(.45+tone);
      float border=(1.-finCoord.y)*.72+smoothstep(.38,.55,finCoord.x);
      red=mix(vec3(.014,.012,.011),red,smoothstep(.18,.23,border));
      return mix(vec3(.96,.95,.88),red,smoothstep(.08,.12,border));
    }
    #endif
    if(kind<1.5){
      vec3 body=mix(vec3(.039,.062,.018),vec3(.24,.276,.09),smoothstep(.29,.63,p.y));
      vec2 w=p*vec2(226.,69.);
      w+=.58*vec2(sin(w.y*.28),cos(w.x*.23))+1.22*vec2(sin(w.y*.84+w.x*.46),cos(w.x*.66-w.y*.17));
      float vein=sin(w.x)+cos(w.y)+.55*cos(w.x*.72+w.y)+.22*fleck;
      float pattern=1.-smoothstep(.24,.57,abs(vein));
      body=mix(body,vec3(.35,.31,.102),pattern*(1.-smoothstep(.35,.5,p.y)));
      body=mix(body,vec3(.74,.58,.24),mask.b*.69*smoothstep(.33,.48,p.y));
      body=mix(body,vec3(.04,.15,.31),mask.g);
      body=mix(body,vec3(.72,.056,.031),mask.r);
      vec3 belly=mix(vec3(.86,.52,.205),vec3(.93,.077,.013),rare);
      return mix(grain*mix(body,belly,smoothstep(.59,.748,p.y)),base*vec3(.88,.93,.65),.48*head);
    }
    vec3 back=mix(vec3(.029,.047,.039),vec3(.091,.146,.201),rare);
    vec3 silver=mix(vec3(.139,.168,.135),vec3(.31,.384,.45),rare);
    vec3 body=mix(back,silver,smoothstep(.29,.74,p.y));
    body=mix(body,vec3(.61,.64,.59),smoothstep(.64,.84,p.y));
    body=mix(body,mix(vec3(.71,.64,.41),vec3(.8,.872,.92),rare),mask.b*.9);
    return mix(grain*body,base*vec3(.58,.71,.78),head*.52);
  }
`;
