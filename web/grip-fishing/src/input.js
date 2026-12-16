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
    if(fields.length!==2||!/^\d+$/.test(fields[0].trim())||!fields[1].trim()||!Number.isSafeInteger(us)||us<=last||!Number.isFinite(kg))
      throw Error('请检查第 '+(i+2)+' 行的数值与时间顺序');
    last=us;
    return {us,kg};
  });
}
export const gapUs=250000;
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
  constructor(samples,lost){
    this.lost=lost;
    this.receive=e=>{
      try{
        const rows=packet(e.target.value);
        if(rows.length)samples(rows);
      }catch(err){lost(err.message)}
    };
    this.disconnect=()=>{this.detach();lost('设备已断开')};
  }
  get ready(){return !!this.control?.service.device.gatt.connected}
  async connect(){
    if(!navigator.bluetooth)throw Error('请使用支持 Web Bluetooth 的桌面 Chrome 或 Edge，通过 localhost 打开。');
    this.close();
    try{
      this.device=await navigator.bluetooth.requestDevice({filters:[{services:[uuid(1)]}]});
      this.device.addEventListener('gattserverdisconnected',this.disconnect);
      const server=await this.device.gatt.connect();
      const service=await server.getPrimaryService(uuid(1));
      this.data=await service.getCharacteristic(uuid(2));
      this.control=await service.getCharacteristic(uuid(3));
      this.data.addEventListener('characteristicvaluechanged',this.receive);
      await this.data.startNotifications();
      await this.command(0x65);
    }catch(e){
      this.close();
      throw Error(e.name==='NotFoundError'?'未选择设备，请确认 MVP 已开机并断开其他 App。':e.message);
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
    this.data=this.control=null;
  }
  close(){
    this.detach();
    if(this.device?.gatt.connected)this.device.gatt.disconnect();
  }
  async stop(){
    try{if(this.ready)await this.command(0x66)}finally{this.close()}
  }
}
