import {signals,power,routes} from './routing.js'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {drawDimensions,margins} from './dimensions.js'
import {lock,rail,gateLength,gateAngle,sleeve,fullLength} from './lock.js'

// Review geometry. Fastener seats and internal threads are represented by envelopes.
export function create(canvas,overlay,onPick){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-100,100,100,-100,.1,1400)
  const env=new T.PMREMGenerator(renderer)
  scene.environment=env.fromScene(new RoomEnvironment(),.035).texture
  scene.environmentIntensity=.86
  const key=new T.DirectionalLight(0xfff6ed,1.8)
  key.position.set(-80,150,105)
  scene.add(key,new T.HemisphereLight(0xffffff,0xbfcfd8,.67))
  const ctl=new OrbitControls(camera,canvas)
  ctl.enablePan=false;ctl.minZoom=.5;ctl.maxZoom=3
  const layers=Array.from({length:6},()=>new T.Group())
  const [front,electronics,mid,insulator,pack,back]=layers
  function subgroup(parent){
    const g=new T.Group()
    parent.add(g)
    return g
  }
  const board=subgroup(electronics),xiao=subgroup(electronics),adc=subgroup(electronics)
  const frame=subgroup(mid),sensor=subgroup(mid),connector=subgroup(mid)
  const nuts=subgroup(mid),eyes=subgroup(mid),retainer=subgroup(mid)
  // Per-part Z translation and resize from the 38 mm reference.
  const adjustable=[]
  function fit(o,translation,span=0,axis='z'){
    adjustable.push(dz=>{
      o.position.z=base+translation*dz
      if(span)o.scale[axis]=1+dz/span
    })
    const base=o.position.z
  }
  const axis=new T.Group(),links=new T.Group(),wires=new T.Group(),limit=new T.Group()
  scene.add(...layers,axis,links,wires,limit)
  const groups={front,board,xiao,adc,frame,sensor,connector,wires,insulator,pack,limit,back,nuts,eyes,retainer,links}
  for(const [id,g] of Object.entries(groups))g.name=id
  // Measure only the reference solid, excluding labels, pads, screws and plug overhang.
  const solids={}
  const ink=0x202d33,rim=0x34454d,black=0x121c21,alu=0xc4cdd0,orange=0xf8612b,brass=0xe3aa46
  const mats=new Map()
  function part(group,geo,x,y,z,color,metal=0,rough=.5){
    const k=[color,metal,rough].join()
    if(!mats.has(k))mats.set(k,new T.MeshStandardMaterial({color,metalness:metal,roughness:rough}))
    const o=new T.Mesh(geo,mats.get(k));o.position.set(x,y,z);group.add(o);return o
  }
  function box(g,x,y,z,w,h,d,col,r=.12,m=0){
    return part(g,r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),x,y,z,col,m)
  }
  function pin(g,x,y,z,r,h,c,dir='z',n=40,m=.66){
    const o=part(g,new T.CylinderGeometry(r,r,h,n),x,y,z,c,m,.34)
    if(dir==='z')o.rotation.x=Math.PI/2
    if(dir==='x')o.rotation.z=Math.PI/2
    return o
  }
  function plate(g,shape,x,y,z,d,c,m=0){
    return part(g,new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false,curveSegments:24}),x,y,z,c,m,.39)
  }
  function hole(q,x,y,r){const h=new T.Path();h.absarc(x,y,r,0,Math.PI*2,true);q.holes.push(h)}
  function rect(w,h,r=0){
    const a=w/2,b=h/2,q=new T.Shape()
    q.moveTo(-a+r,-b);q.lineTo(a-r,-b);q.quadraticCurveTo(a,-b,a,-b+r);q.lineTo(a,b-r);q.quadraticCurveTo(a,b,a-r,b)
    q.lineTo(-a+r,b);q.quadraticCurveTo(-a,b,-a,b-r);q.lineTo(-a,-b+r);q.quadraticCurveTo(-a,-b,-a+r,-b)
    return q
  }
  function tube(g,arr,r,c,closed=false,metal=0){
    const curve=new T.CatmullRomCurve3(arr.map(p=>new T.Vector3(...p)),closed)
    return part(g,new T.TubeGeometry(curve,Math.max(60,arr.length*5),r,16,closed),0,0,0,c,metal)
  }
  function mark(g,t,x,y,z,w,h,c='#ffffff',reverse=false){
    const el=document.createElement('canvas');el.width=1024;el.height=164
    const a=el.getContext('2d');a.textAlign='center';a.fillStyle=c;a.font='bold 125px Arial';a.fillText(t,512,126,1010)
    const map=new T.CanvasTexture(el);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
    const o=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}))
    o.position.set(x,y,z);if(reverse)o.rotation.y=Math.PI;g.add(o)
  }

  // Two service covers and four corner pillars. No window above the cell.
  for(const s of [-1,1]){
    const g=s>0?front:back
    const cover=rect(76,52,5)
    for(const x of [-32,32])for(const y of [-21,21]){
      hole(cover,x,y,1.2)
      pin(g,x,y,19.7*s,2,1.4,0x778487)
      pin(g,x,y,20.42*s,.95,.08,black,'z',6,0)
      if(s>0)fit(pin(frame,x,y,16.9*s,1.75,.25,brass),1)
      else pin(frame,x,y,16.9*s,1.75,.25,brass)
    }
    solids[g.name]=plate(g,cover,0,0,s>0?17:-19,2,ink)
    if(s>0)fit(box(frame,37,0,s*13.25,2,43,7.5,rim),.5,7.5)
    else box(frame,37,0,s*13.25,2,43,7.5,rim)
    for(const q of [-1,1]){
      if(s>0)fit(box(frame,0,q*25,s*13.25,68,2,7.5,rim),.5,7.5)
      else box(frame,0,q*25,s*13.25,68,2,7.5,rim)
      if(s>0)fit(box(frame,q*34.5,22,s*13.25,3,4,7.5,rim),.5,7.5)
      else box(frame,q*34.5,22,s*13.25,3,4,7.5,rim)
      if(s>0)fit(box(frame,q*34.5,-22,s*13.25,3,4,7.5,rim),.5,7.5)
      else box(frame,q*34.5,-22,s*13.25,3,4,7.5,rim)
    }
  }
  // One-piece frame has axial ports and a separate USB-C cutout on the left.
  for(const s of [-1,1]){
    const end=rect(68,19);hole(end,0,0,9)
    plate(frame,end,0,25*s+1,0,2,rim).rotation.x=Math.PI/2
    for(const q of [-1,1]){
      fit(pin(frame,32*q,21*s,0,3,34,rim,'z',36,0),.5,34,'y')
      fit(pin(frame,q*34,s*22,0,4,34,rim,'z',48,0),.5,34,'y')
      fit(box(frame,q*35,s*21,0,3,3,34,rim),.5,34)
    }
  }
  box(frame,37,0,0,2,44,19,rim)
  fit(box(frame,-37,0,-3.25,2,44,27.5,rim),.5,27.5)
  for(const s of [-1,1])fit(box(frame,-37,s*14.25,13.75,2,15.5,6.5,rim),1)
  mark(front,'CrimpQuest',0,2,19.04,46,8)
  mark(front,'F O R C E    /    R 0 2',0,-5,19.04,33,2.7,'#ff925e')
  for(const s of [-1,1]){
    box(front,0,s*20,19.04,1.3,12,.08,orange,.02)
    for(let i=0;i<3;i++)box(front,s*(24+i*2.5),-13,19.04,1,6,.08,rim,.02).rotation.z=-.34
  }
  mark(back,'CrimpQuest   /   R02',0,1,-19.04,44,5,'#bdcace',true)
  // S-beam silhouette. Sensor and the two interface centers share X=Z=0.
  const shape=new T.Shape()
  shape.moveTo(-12.5,-17.5);shape.lineTo(12.5,-17.5);shape.lineTo(12.5,-10);shape.lineTo(-5,-10)
  shape.bezierCurveTo(-7.4,-10,-7.4,-6.4,-5,-6.4);shape.lineTo(12.5,-6.4);shape.lineTo(12.5,17.5)
  shape.lineTo(-12.5,17.5);shape.lineTo(-12.5,10);shape.lineTo(5,10)
  shape.bezierCurveTo(7.4,10,7.4,6.4,5,6.4);shape.lineTo(-12.5,6.4);shape.closePath()
  solids.sensor=plate(sensor,shape,0,0,-6,12,alu,.78)
  box(sensor,0,0,6.1,18,9,.2,ink)
  mark(sensor,'DYLY-107',0,0,6.24,15,3)
  pin(connector,19,0,0,4.2,13,alu,'x');pin(connector,21,0,0,4.6,3,0x8d9ca1,'x',6)
  pin(connector,26.5,0,0,2.6,2,black,'x')
  for(const s of [-1,1]){
    pin(nuts,0,s*21,0,7.5,6.5,0x98a1a5,'y',6)
    pin(eyes,0,s*28.5,0,4,9,0x8d989b,'y')
    // Conceptual eye envelopes, no thread or strength specification.
    part(eyes,new T.TorusGeometry(10.5,3.5,24,72),0,s*43,0,alu,.76,.32)
    pin(eyes,0,s*31,0,6,4,0x849397,'y')
    // Orange pads identify a proposed upper-end retainer only.
    box(retainer,s*8.25,21,0,3,6,6,orange,.45)
    box(retainer,s*12,23,0,6,2,6,rim)
  }
  // One continuous, variable-section forged body with a recessed spine.
  // The gate is a separate straight assembly between the two open ends.
  function makeLock(){
    const g=subgroup(links),steel=0x546872,bright=0xbcc8cc
    const positions=[],triangles=[],steps=48
    rail.forEach(({u,v,r,nu,nv,relief},i)=>{
      for(let j=0;j<steps;j++){
        const theta=2*Math.PI*j/steps,s=Math.sin(theta),c=Math.cos(theta)
        const inset=relief*Math.exp(-Math.pow(s/.51,4))
        positions.push(r*c*(1-inset),v+nv*r*s,u+nu*r*s)
        if(!i)continue
        const a=(i-1)*steps+j,b=(i-1)*steps+(j+1)%steps
        triangles.push(a,a+steps,b,b,a+steps,b+steps)
      }
    })
    const body=new T.BufferGeometry()
    body.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    body.setIndex(triangles);body.computeVertexNormals()
    part(g,body,0,0,0,steel,.76,.31)
    for(const [z,y] of [lock.hinge,lock.nose]){
      part(g,new T.SphereGeometry(4.95,32,20),0,y,z,steel,.76,.31)
    }
    const gate=subgroup(g)
    gate.position.set(0,lock.hinge[1],lock.hinge[0])
    gate.rotation.x=-gateAngle
    function turned(profile,color,rough=.31){
      const geom=new T.LatheGeometry(profile.map(([v,r])=>new T.Vector2(r,v)),64)
      part(gate,geom,0,0,0,color,.75,rough)
    }
    turned([[0,5],[4.8,5],[6.7,4.3],[gateLength,4.3]],bright)
    turned([[15.8,4.2],[15.8,5.3],...sleeve,[41,4.2]],0xe77229,.36)
    for(const d of [20.7,36.7])pin(gate,0,d,0,7.53,.68,0x522d1e,'y',64)
    for(const d of [12,13.3,14.6])pin(gate,0,d,0,4.45,.48,steel,'y')
    // Shallow machined flutes in the orange sleeve.
    for(let i=0;i<32;i++){
      const a=2*Math.PI*i/32
      const flute=box(gate,7.77*Math.sin(a),28.7,7.77*Math.cos(a),.75,13.5,.38,0xe88739,.14,.7)
      flute.rotation.y=a
    }
    // Flat cheeks sit proud of the round transition at the hinge. Keep the
    // two pivot heads and their sockets visible from either side.
    pin(gate,0,0,0,5.08,10.1,steel,'x',48)
    pin(gate,0,0,0,2.65,10.25,black,'x',40)
    pin(gate,0,0,0,2.3,10.55,bright,'x',40)
    pin(gate,0,0,0,1.1,10.64,black,'x',6)
    g.position.y=lock.seat
    return g
  }
  const topLock=makeLock(),bottomLock=topLock.clone()
  bottomLock.scale.y=-1;bottomLock.position.y=-lock.seat
  links.add(bottomLock)
  // The front carrier rests on four short ledges. Keep the antenna area clear in PCB review.
  for(const y of [-18.6,18.6])for(const x of [-21,14]){
    fit(box(frame,x,y,9.8,7,4,1.4,rim),1)
    fit(box(frame,x,y+Math.sign(y)*3,9.3,7,5,2.4,rim),1)
  }
  solids.board=plate(board,rect(55,36,6),-6.5,0,10.5,1,0x125d51)
  for(let i=0;i<8;i++){
    const y=10+i*.86
    box(board,-3,y,11.54,18,.24,.08,0x348875,0)
    pin(board,6,y,11.57,.31,.1,brass)
  }
  for(const {y} of [...signals,...power]){
    pin(board,18,y,11.57,1,.14,brass)
    pin(board,18,y,11.69,.62,.18,alu)
  }
  mark(board,'BAT',13,-11.2,11.56,5,1.8)
  mark(board,'BR',18,6.8,11.56,4,1.6)
  solids.xiao=box(xiao,-24,0,12.1,21,17.8,1.2,0x173439)
  box(xiao,-22,0,13.7,11,10,2,alu,.38,.62)
  mark(xiao,'XIAO',-22,0,14.74,9,2.6,'#21363c')
  box(xiao,-34.2,0,14.35,7.6,9.2,3.3,alu,.75,.74)
  box(xiao,-38.03,0,14.35,.1,8.1,2.5,black)
  box(xiao,-15,0,13.4,1.8,7,1.4,0xefe8cf)
  solids.adc=box(adc,3,0,12.1,24,16,1.2,0x153e66)
  box(adc,3,0,13.7,5,5.7,2,black)
  mark(adc,'1237',3,0,14.74,4.5,1.5)
  for(const s of [-1,1]){
    for(let i=-3;i<=3;i++)pin(xiao,-24+i*2.54,s*7.9,12.75,.84,.1,brass)
    for(let i=0;i<4;i++){
      const y=(i-1.5)*2.54
      pin(adc,3+s*10.6,y,12.75,.9,.1,brass)
      box(adc,3+s*6,y,13,1.8,.9,.6,i%2?0xd5b580:black)
    }
  }
  mark(board,'CQ    /    R02',-20,-13,11.56,16,2.6)
  mark(adc,'CS1237',3,-5.5,12.78,11,2)
  // Separate insulator and a soft-stop battery cradle. Pack translation is set at assembly.
  solids.insulator=plate(insulator,rect(56,37,3),-2,0,-8.8,.8,0xe3a646)
  mark(insulator,'3240    /    0.8',-2,0,-7.95,34,4.5,'#653b16')
  solids.pack=box(pack,0,0,-13,52.5,35,6.3,0xbfcbd0,1.15,.54)
  box(pack,24,0,-13,4.4,35,6.36,0xeba62e,.45)
  box(pack,0,0,-9.81,35,21,.08,0xf3f3ee)
  mark(pack,'FLY 603450',0,2,-9.74,29,4.8,'#1a3439')
  mark(pack,'3.7 V    1200 mAh',0,-4,-9.74,24,3.3,'#1a3439')
  for(const s of [-1,1]){
    box(pack,27.25*s,0,-13,1.4,14,6,0x414f55)
    for(const x of [-16,13]){
      box(frame,x,19.5*s,-12.9,9,3,8.2,rim)
      box(frame,x,21.5*s,-8.3,9,5,1.4,rim)
      box(back,x,0,-16.825,5,31,.35,black)
    }
  }
  let cable
  function loom(){
    for(const g of [wires,limit])for(const o of [...g.children]){o.geometry.dispose();g.remove(o)}
    cable=routes(shift,depth,electronics.position.z-(depth-38),pack.position.z)
    const {jacket,cores,leads}=cable
    tube(wires,jacket,1.5,0x146f7b)
    for(const c of cores)tube(wires,c.path,.36,c.color)
    for(const c of leads)tube(limit,c.path,.55,c.color)
  }
  const guide=new T.LineDashedMaterial({color:0x09887d,dashSize:2,gapSize:1,depthTest:false,transparent:true,opacity:.94})
  const line=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0,-63,0),new T.Vector3(0,63,0)]),guide)
  line.computeLineDistances();line.renderOrder=8;axis.add(line)
  for(const s of [-1,1]){
    const cone=new T.Mesh(new T.ConeGeometry(1.3,3,16),new T.MeshBasicMaterial({color:0x09887d}))
    cone.position.y=64*s;cone.rotation.z=s<0?Math.PI:0;axis.add(cone)
  }
  let spread=0,shift=-2,depth=38,visible=[],focus='',dims=false,savedCamera
  let measurements={},span=0,stacked=false
  function measure(){
    scene.updateMatrixWorld()
    const specs={}
    for(const [id,solid] of Object.entries(solids)){
      const box=new T.Box3().setFromObject(solid)
      const size=box.getSize(new T.Vector3()).toArray().map(v=>+v.toFixed(2))
      specs[id]={center:box.getCenter(new T.Vector3()).toArray(),size}
    }
    specs.frame={center:[0,0,frame.position.z+(depth-38)/2],size:[76,52,depth-4],
      samples:[[37,12],[-37,12],[20,25],[20,-25],[37,0],[-37,0]].map(p=>[...p,frame.position.z])}
    // Anchor to each actual layer, including the moving battery and exploded wire paths.
    function at(id,x,y,z){
      specs[id].samples=[groups[id].localToWorld(new T.Vector3(x,y,z)).toArray()]
    }
    at('board',-7,14,11.5)
    at('xiao',-22,0,14.7)
    at('adc',3,0,14.7)
    at('sensor',0,13,6)
    at('insulator',15,15,-8)
    const middle=path=>new T.Vector3(...path[0]).lerp(new T.Vector3(...path.at(-1)),.5)
    const midCable=middle(cable.jacket),midLead=middle(cable.leads[0].path)
    // The midpoint of the straight run (or the apex of the U-bend).
    midCable.x=27.5+cable.radius
    midLead.x=cable.lane
    const seated=routes(shift,depth)
    return {...specs,
      wires:{samples:[midCable.toArray(),cable.jacket[6],cable.jacket.at(-6)],text:'Ø3 · R'+cable.radius},
      limit:{samples:[midLead.toArray(),cable.leads[0].path[6],cable.leads[0].path.at(-6)],text:'合壳 ≈'+seated.length.toFixed(1)},
      connector:{samples:[[19,0,0],[24,0,0],[14,0,0]],text:'金属段 13'},
      nuts:{samples:[[4,21,0],[0,-21,4],[-5,21,0]],text:'外接圆 Ø15'},
      eyes:{samples:[[0,53.5,0],[10.5,43,0],[10.5,-43,0]],text:'外径 Ø28'},
      retainer:{samples:[[8.25,21,0],[-8.25,21,0]],text:'单垫 3×6×6'},
      links:{samples:[[0,95,16],[0,-95,16],[0,91,-23]],text:lock.length+'×'+lock.width+' · 参考'}
    }
  }
  // Reuse the picking ray so that a label never points through an opaque cover.
  const ray=new T.Raycaster()
  function pick(ndc){
    ray.setFromCamera(ndc,camera)
    let object=ray.intersectObjects(visible.map(id=>groups[id]),true)[0]?.object
    while(object&&!groups[object.name])object=object.parent
    return object?.name
  }
  function anchor(id){
    const {samples=[],center,size}=measurements[id]
    const points=[...samples]
    if(center&&id!=='frame'){
      points.push(center)
      for(const u of [-.38,.38])for(const v of [-.35,.35]){
        points.push([center[0]+u*size[0],center[1]+v*size[1],center[2]])
      }
    }
    return points.find(point=>{
      const ndc=new T.Vector3(...point).project(camera)
      return Math.abs(ndc.x)<1&&Math.abs(ndc.y)<1&&(focus||pick(ndc)===id)
    })
  }
  function draw(){
    renderer.render(scene,camera)
    if(!dims||focus)return
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const project=point=>{
      const p=new T.Vector3(...point).project(camera)
      return [(1+p.x)*w/2,(1-p.y)*h/2]
    }
    drawDimensions(overlay,w,h,measurements,visible,project,anchor,stacked)
  }
  function layout(){
    const dz=depth-38
    adjustable.forEach(f=>f(dz))
    // Keep the core and end fittings on the nominal axis. Pull the frame
    // behind the core and lift the modules slightly away from the carrier.
    const t=focus?0:spread
    const offsets=[142,61,0,-82,-115,-154]
    layers.forEach((g,i)=>{
      g.position.z=offsets[i]*t+(i<2?dz:0)
    })
    frame.position.z=-44*t
    xiao.position.z=adc.position.z=16*t
    pack.position.x=shift
    loom()
    measurements=measure()
  }
  function orient(){
    camera.zoom=1
    camera.position.set(...(focus==='links'?[-1,.1,.25]:focus?[.68,.46,1]:[.88,.32,.56])).normalize().multiplyScalar(440).add(ctl.target)
    ctl.update()
  }
  function centerPart(){
    const box=new T.Box3().setFromObject(focus==='links'?topLock:groups[focus])
    span=box.getSize(new T.Vector3()).length()
    camera.position.sub(ctl.target)
    box.getCenter(ctl.target)
    camera.position.add(ctl.target)
  }
  function display({ids,part,annotate,guide}){
    const previous=focus
    focus=part
    visible=focus?[focus]:ids
    for(const [key,g] of Object.entries(groups))g.visible=visible.includes(key)
    bottomLock.visible=focus!=='links'
    axis.visible=guide&&!focus&&visible.length>0
    axis.scale.y=links.visible?(fullLength/2+8)/64:1
    dims=annotate
    if(focus||!dims)overlay.replaceChildren()
    if(!!previous!==!!focus)layout()
    if(focus!==previous){
      if(focus){
        if(!previous)savedCamera={position:camera.position.clone(),zoom:camera.zoom}
        centerPart()
        orient()
      }else{
        ctl.target.set(0,0,0)
        camera.position.copy(savedCamera.position)
        camera.zoom=savedCamera.zoom
        ctl.update()
      }
    }
    resize()
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const current=renderer.getSize(new T.Vector2())
    if(current.x!==w||current.y!==h)renderer.setSize(w,h,false)
    const margin=dims&&!focus?margins(w,h,links.visible,visible.length):{x:0,y:0}
    stacked=margin.y>0
    const width=100+265*spread,height=links.visible?fullLength+42:146+24*spread
    const k=focus?span*1.06/Math.min(w,h)/2:
      Math.max(width/(w-margin.x*2),height/(h-margin.y*2))/2
    camera.left=-w*k;camera.right=w*k;camera.top=h*k;camera.bottom=-h*k
    camera.updateProjectionMatrix();draw()
  }
  // Orbit drags, pinch gestures and clicks on hidden meshes must never toggle a part.
  let tap
  canvas.addEventListener('pointerdown',e=>{
    tap=e.isPrimary&&e.button===0?{x:e.clientX,y:e.clientY,id:e.pointerId}:null
  })
  canvas.addEventListener('pointermove',e=>{
    if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>5)tap=null
  })
  canvas.addEventListener('pointercancel',()=>{tap=null})
  canvas.addEventListener('pointerup',e=>{
    if(!tap||tap.id!==e.pointerId||focus)return
    tap=null
    const r=canvas.getBoundingClientRect()
    const id=pick({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height})
    if(id)onPick(id)
  })
  ctl.addEventListener('change',draw)
  layout();orient()
  return {display,resize,resetCamera(){orient();resize()},get specs(){return measurements},place(x,d,t){
    if(x===shift&&d===depth&&spread===t)return
    shift=x;depth=d;spread=t;layout()
    if(focus)centerPart()
    resize()
  }}
}
