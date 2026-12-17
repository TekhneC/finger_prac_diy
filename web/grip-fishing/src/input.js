// Adapter contract: samples are always in kg and microseconds from the device.
export function packet(view){
  if(view.byteLength < 2 || view.getUint8(0)!==1)return [];
  const len=view.getUint8(1);
  if(!len || len%8 || view.byteLength!==len+2)throw Error('测量包长度异常');
  const rows=[];
  for(let i=2;i<len+2;i+=8){
    const kg=view.getFloat32(i,true), us=view.getUint32(i+4,true);
    if(!Number.isFinite(kg))throw Error('设备读数异常');
    rows.push({us,kg});
  }
  return rows;
}

export function csv(rows){
  return 't_us,force_kg\n'+rows.map(r=>r.us+','+r.kg).join('\n');
}
export function parse(text){
  const [head,...lines]=text.trim().split(/\r?\n/);
  if(head.trim()!=='t_us,force_kg'||lines.length<2)throw Error('CSV 需包含 t_us,force_kg 表头和至少两条记录');
  let last=-1;
  return lines.map((line,i)=>{
    const fields=line.split(','),us=Number(fields[0]),kg=Number(fields[1]);
    if(fields.length!==2||fields.some(v=>!v.trim())||!Number.isSafeInteger(us)||us<=last||!Number.isFinite(kg))
      throw Error('请检查第 '+(i+2)+' 行的数值与时间顺序');
    last=us;
    return {us,kg};
  });
}
export const gapUs=250000;
export function diagPacket(view){
  if(view.byteLength!==20||view.getUint8(0)!==0x7f||view.getUint8(1)!==18)return null;
  return {
    pktSeq:view.getUint32(2,true),
    samplesTotal:view.getUint32(6,true),
    txConfOk:view.getUint32(10,true),
    txErr:view.getUint16(14,true),
    congest:view.getUint16(16,true),
    connIntMs:view.getUint16(18,true)*1.25
  };
}
export class Replay {
  constructor(rows){
    this.rows=rows;
    this.start=rows[0].us;
    this.end=rows.at(-1).us;
    this.peak=rows.reduce((p,r)=>p.kg>=r.kg?p:r);
    this.index=0; this.time=this.start; this.gaps=0;
  }
  advance(seconds){
    const {rows}=this;
    this.time=Math.min(this.end,this.time+seconds*1e6);
    while(this.index<rows.length-1){
      const next=rows[this.index+1], cur=rows[this.index];
      if(next.us-cur.us>gapUs && this.time>cur.us){
        this.gaps++;
        this.time=next.us;
        this.index++;
        return {gap:[cur.us,next.us]};
      }
      if(next.us>this.time)break;
      this.index++;
    }
    return {row:rows[this.index],done:this.index===rows.length-1};
  }
}

const uuid=n=>'7e4e170'+n+'-1ea6-40c9-9dcc-13d34ffead57';
export class MVP {
  constructor(samples,lost,hooks={}){
    this.lost=lost;
    this.receive=e=>{
      try{
        const view=e.target.value;
        const diag=diagPacket(view);
        if(diag){hooks.onDiag?.(diag);return}
        const rows=packet(view);
        if(!rows.length)return;
        // A repeated notification must neither advance the round nor refresh the timeout.
        const prev=this.previousPacket;
        if(prev?.length===rows.length&&rows.every((r,i)=>r.us===prev[i].us&&r.kg===prev[i].kg)){
          hooks.onDuplicate?.(rows);
          return;
        }
        this.previousPacket=rows;
        samples(rows);
      }catch(err){lost(err.message)}
    };
    this.disconnect=()=>{this.detach();lost('设备已断开')};
  }
  get ready(){return !!this.control?.service.device.gatt.connected}
  async connect(){
    if(!navigator.bluetooth)throw Error('请使用支持 Web Bluetooth 的桌面 Chrome 或 Edge，通过 localhost 打开。');
    this.close();
    let stage="选择设备";
    try{
      this.device=await navigator.bluetooth.requestDevice({filters:[{services:[uuid(1)]},{name:'Progressor_DIY'}],optionalServices:[uuid(1)]});
      const device=this.device;
      for(let attempt=0; ;attempt++){
        try{
          stage="建立蓝牙连接";
          const server=await device.gatt.connect();
          stage="查找 MVP 服务";
          const service=await server.getPrimaryService(uuid(1));
          stage="查找测力数据特征";
          const data=await service.getCharacteristic(uuid(2));
          stage="查找控制特征";
          const control=await service.getCharacteristic(uuid(3));
          if(!server.connected)throw new DOMException('设备已断开','NetworkError');
          this.data=data;
          this.control=control;
          break;
        }catch(err){
          if(err.name!=='NetworkError'||attempt>=2||this.device!==device)throw err;
          if(device.gatt.connected)device.gatt.disconnect();
          await new Promise(resolve=>setTimeout(resolve,600*(attempt+1)));
          if(this.device!==device)throw Error('连接已取消');
        }
      }
      device.addEventListener('gattserverdisconnected',this.disconnect);
      this.data.addEventListener('characteristicvaluechanged',this.receive);
      stage="订阅测力数据";
      await this.data.startNotifications();
      stage="启动测量";
      await this.command(0x65);
    }catch(e){
      this.close();
      if(stage==="选择设备" && e.name==='NotFoundError')
        throw Error('未选中设备。请选择 Progressor_DIY 并点击配对。若列表为空，请断开其他 App 后重启 MVP。');
      throw Error(stage+'失败（'+e.name+'）'+e.message);
    }
  }
  command(code){
    if(!this.ready)throw Error('请先连接 MVP');
    return this.control.writeValueWithResponse(Uint8Array.of(code));
  }
  tare(){return this.command(0x64)}
  detach(){
    this.device?.removeEventListener('gattserverdisconnected',this.disconnect);
    this.data?.removeEventListener('characteristicvaluechanged',this.receive);
    this.previousPacket=null;
    this.data=this.control=null;
  }
  close(){
    this.detach();
    if(this.device?.gatt.connected)this.device.gatt.disconnect();
    this.device=null;
  }
  async stop(){
    try{if(this.ready)await this.command(0x66)}finally{this.close()}
  }
}
