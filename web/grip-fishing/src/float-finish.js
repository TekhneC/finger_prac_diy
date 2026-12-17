import * as T from 'three';

// Turned cedar and hand-painted bands share one continuous cylindrical UV.
export function floatFinish(){
  const canvas=document.createElement('canvas'),w=canvas.width=1024,h=canvas.height=640;
  const g=canvas.getContext('2d');
  let seed=832;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const band=(top,height,color)=>{g.fillStyle=color;g.fillRect(0,top,w,height)};
  band(0,h,'#ac5e30');
  for(let i=0;i<520;i++){
    const x=rand()*w,y=rand()*300+235,bend=rand()*35-17;
    g.strokeStyle=i%3?'#44210d44':'#ffce7a65';
    g.lineWidth=.6+rand()*3;
    g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x+bend,y+79,x-bend,y+121,x+4,y+300);g.stroke();
  }
  for(let i=0;i<8500;i++){
    g.fillStyle=i%4?'#431f113c':'#ffdda355';
    g.fillRect(rand()*w,315+rand()*310,.6+rand()*2,rand()*13+.5);
  }
  band(0,169,'#df3716');
  band(155,3,'#f7bc6d');band(164,51,'#15282b');band(172,5,'#c39751');
  band(185,114,'#eddfbb');band(299,48,'#102728');
  band(308,5,'#eac481');band(330,3,'#ae8953');band(341,3,'#fbdd8e');
  band(360,5,'#492812');band(369,2,'#e8bd73');
  band(518,4,'#773514');band(530,110,'#162629');band(538,5,'#ffce7d');
  // A small paired-peak maker's mark on each side of the ivory band.
  for(const x of [256,768]){
    g.save();g.translate(x,241);g.strokeStyle='#1a383b';g.lineJoin='round';g.lineWidth=7;
    for(const path of [[-56,12,-25,-26,-7,-6,9,-33,53,12,20,0,-6,13,-26,2,-56,12],
      [-45,22,-23,16,-3,25,19,15,45,23],[-88,0,-66,0],[66,0,88,0]]){
      g.beginPath();
      for(let i=0;i<path.length;i+=2)g.lineTo(path[i],path[i+1]);
      g.stroke();
    }
    g.restore();
  }
  // Varnish grain and occasional nicks, with a little exposed wood at edges.
  const surface=document.createElement('canvas');surface.width=w;surface.height=h;
  const r=surface.getContext('2d');
  r.fillStyle='#565656';r.fillRect(0,0,w,h);
  for(let i=0;i<14000;i++){
    const x=rand()*w,y=rand()*h,scuff=i%58===0;
    const dx=scuff?rand()*15:rand()*2+.4,dy=rand()*2+.8;
    g.fillStyle=scuff?'#f5c2807a':i%3?'#37281720':'#fff4d92c';
    g.fillRect(x,y,dx,dy);
    r.fillStyle=scuff?'#d6d6d6':'#98989880';r.fillRect(x,y,dx,dy);
  }
  const color=new T.CanvasTexture(canvas),finish=new T.CanvasTexture(surface);
  color.colorSpace=T.SRGBColorSpace;
  for(const tex of [color,finish]){tex.anisotropy=8;tex.wrapS=T.RepeatWrapping}
  return new T.MeshPhysicalMaterial({map:color,roughness:1,roughnessMap:finish,
    clearcoat:.78,clearcoatRoughness:.44,clearcoatRoughnessMap:finish,
    bumpMap:finish,bumpScale:.000035});
}