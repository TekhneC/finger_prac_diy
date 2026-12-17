import * as T from 'three';
const PI=Math.PI;
function seeded(){
  let x=140167;
  return ()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296);
}
// A compact light probe for the clearcoat on the blank, reel and wet skin.
// The cool overhead sky, dark treeline and bright band of water are separate.
export function probe(){
  const w=256,h=128,pixels=new Uint8Array(w*h*4);
  const c=new T.Color();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const a=2*PI*x/w,v=y/h-.5;
    const ridge=.045+.024*Math.sin(a*5)+.011*Math.cos(a*13)+.004*Math.sin(67*a);
    if(v<0)c.setRGB(.078,.22,.27).multiplyScalar(.75+.26*Math.sin(80*v+a*4));
    else if(v<ridge)c.setRGB(.012,.035,.04);
    else c.setRGB(.55,.78,1).multiplyScalar(1.13-v);
    const hot=Math.exp(-((v-.095)**2)*490)*Math.max(0,Math.cos(a-1.12))**32;
    c.r+=hot*2;c.g+=hot*.84;c.b+=hot*.24;
    const k=(y*w+x)*4;
    pixels[k]=255*Math.min(1,c.r);pixels[k+1]=255*Math.min(1,c.g);pixels[k+2]=255*Math.min(1,c.b);pixels[k+3]=255;
  }
  const tex=new T.DataTexture(pixels,w,h);
  tex.mapping=T.EquirectangularReflectionMapping;tex.magFilter=tex.minFilter=T.LinearFilter;
  tex.needsUpdate=true;return tex;
}
function tile(w,h,paint){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  paint(c.getContext('2d'),seeded());
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  map.wrapS=map.wrapT=T.RepeatWrapping;return map;
}
// Small maps in the fly's own UV space. Coating wear exposes a smoother
// metal layer, while pits collect a muted brown tarnish. Repeat at the seam.
export function wornMetal(brass=false){
  const w=256,h=128,r=seeded();
  const colours=new Uint8Array(w*h*4),surface=new Uint8Array(w*h*4);
  const lattice=Array.from({length:64*64},r);
  const sample=(x,y)=>lattice[(x&63)+64*(y&63)];
  function noise(u,v,n,m){
    const x=u*n,y=v*m,i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j;
    return (1-b)*((1-a)*sample(i,j)+a*sample(i+1,j))
      +b*((1-a)*sample(i,j+1)+a*sample(i+1,j+1));
  }
  const base=brass?[170,119,57]:[75,80,78];
  const polish=brass?[241,200,119]:[195,193,175];
  const stain=brass?[77,58,36]:[96,62,40];
  const smooth=T.MathUtils.smoothstep;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/h,k=(y*w+x)*4;
    const grain=noise(u,v,32,32),fine=r();
    const field=.52*noise(u,v,8,4)+.28*noise(u,v,16,16)+.20*grain;
    const contact=brass?.11*Math.sin(Math.PI*v):.23*Math.exp(-((u-.52)**2)/.025);
    const wear=smooth(field+contact+.13*(fine-.5),.49,.84);
    const oxide=smooth(.67-field+.23*(grain-.5),.24,.56);
    for(let c=0;c<3;c++){
      const metal=base[c]+(polish[c]-base[c])*wear;
      colours[k+c]=metal+(stain[c]-metal)*oxide+15*(fine-.5);
    }
    // Three.js packs roughness in green, metalness in blue.
    surface[k+1]=128-67*wear+57*oxide+18*(fine-.5);
    surface[k+2]=231-127*oxide;
    colours[k+3]=surface[k+3]=255;
  }
  // Short abrasion lines run along the wire, with crossing scuffs on the bead.
  for(let i=0;i<135;i++){
    const x=r()*w,y=r()*h,slope=(r()-.5)*(brass?1.6:.42),length=3+r()**2*29;
    for(let j=0;j<length;j++){
      const k=4*((Math.floor(x+j)%w)+w*((Math.floor(y+j*slope)+h)%h));
      for(let c=0;c<3;c++)colours[k+c]=.55*colours[k+c]+.45*polish[c];
      surface[k+1]=64;surface[k+2]=238;
    }
  }
  const map=new T.DataTexture(colours,w,h),finish=new T.DataTexture(surface,w,h);
  map.colorSpace=T.SRGBColorSpace;
  for(const tex of [map,finish]){
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
    tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true;
  }
  return new T.MeshStandardMaterial({map,roughness:1,metalness:1,roughnessMap:finish,metalnessMap:finish});
}
export function cork(){
  const map=tile(640,512,(g,r)=>{
    const rings=9;
    for(let i=0;i<rings;i++){
      const y=i*512/rings;
      g.fillStyle='hsl('+(30+r()*5)+' 44% '+(56+8*r())+'%)';g.fillRect(0,y,640,59);
      g.fillStyle='#41230670';g.fillRect(0,y,640,1.5);
      g.fillStyle='#ffeabca0';g.fillRect(0,y+2,640,1);
    }
    for(let i=0;i<52000;i++){
      g.fillStyle=i%3?'#59331225':'#ffedbd55';g.fillRect(r()*640,r()*512,1+r()*7,1+r()*2);
    }
    for(let i=0;i<1700;i++){
      const x=r()*640,y=r()*512,w=.4+13*r()**4,h=.3+2.3*r()**3;
      g.fillStyle='#fee4b59b';g.fillRect(x-w,y+h,2*w,1);
      g.fillStyle=i%3?'#6235168b':'#44240dcb';
      g.beginPath();g.ellipse(x,y,w,h,.17*(r()-.5),0,2*PI);g.fill();
    }
  });
  const material=new T.MeshStandardMaterial({map,color:0xd0bba3,bumpMap:map,bumpScale:.00047,roughness:.84,envMapIntensity:.27});
  material.defines.CORK_GRIP=1;
  return material;
}
export function graphite(){
  const map=tile(256,256,(g,r)=>{
    const pixels=g.createImageData(256,256);
    for(let i=0;i<65536;i++){
      let x=i%256,y=i>>8;
      // Diagonal bundles alternate over and under the neighboring fibre.
      let u=(x+y+512)/32,v=(x-y+512)/32;
      const across=(Math.floor(u)+Math.floor(v))%2;
      if(across)[u,v]=[v,u];
      const height=Math.sin(PI*(u%1))**.48;
      const shine=height*(.65+.35*Math.sin(PI*(v%1)));
      const s=17+shine*(across?27:52)+Math.sin(u*47)*3+4*r();
      pixels.data.set([s*.79,s*.98,s*1.1,255],i*4);
    }
    g.putImageData(pixels,0,0);
  });
  return new T.MeshPhysicalMaterial({map,metalness:.45,roughness:.38,clearcoat:1,
    clearcoatRoughness:.27,envMapIntensity:.65,bumpMap:map,bumpScale:.000043});
}
export function winding(){
  const map=tile(64,256,(g,r)=>{
    for(let i=0;i<64;i++){
      const c=30+13*r();
      g.fillStyle='hsl(191 44% '+c+'%)';g.fillRect(0,i*4,64,4);
      g.fillStyle='#061214ce';g.fillRect(0,i*4,64,1.2);
    }
  });
  return new T.MeshPhysicalMaterial({map,bumpMap:map,bumpScale:.000087,roughness:.42,clearcoat:1,clearcoatRoughness:.2});
}
// One tapered tube. Each ring follows the moving centreline. Its normals and
// longitudinal UVs are continuous across segments, including near the grip.
export function blank(scene,points,radius){
  const m=24,n=points.length-1,geo=new T.BufferGeometry(),idx=[],uv=[];
  const pos=new T.BufferAttribute(new Float32Array((m+1)*(n+1)*3),3);
  const normals=new T.BufferAttribute(new Float32Array(pos.array.length),3);
  for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
    const k=i*(m+1)+j;
    uv.push(j/m*1.0,i/n*31);
    if(i&&j)idx.push(k-m-2,k-m-1,k,k-m-2,k,k-1);
  }
  geo.setIndex(idx);geo.setAttribute('position',pos);geo.setAttribute('normal',normals);
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const mesh=new T.Mesh(geo,graphite());mesh.frustumCulled=false;scene.add(mesh);
  const f=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),dir=new T.Vector3(),up=new T.Vector3(0,1,0);
  return ()=>{
    points.forEach((p,i)=>{
      const r=radius(i/n);
      f.subVectors(points[Math.min(i+1,n)],points[Math.max(0,i-1)]).normalize();
      b.crossVectors(up,f).normalize();c.crossVectors(f,b);
      for(let j=0;j<=m;j++){
        const k=i*(m+1)+j,a=j*2*PI/m;
        dir.copy(b).multiplyScalar(Math.cos(a)).addScaledVector(c,Math.sin(a));
        normals.setXYZ(k,dir.x,dir.y,dir.z);
        pos.setXYZ(k,p.x+dir.x*r,p.y+dir.y*r,p.z+dir.z*r);
      }
    });
    pos.needsUpdate=normals.needsUpdate=true;
  };
}
