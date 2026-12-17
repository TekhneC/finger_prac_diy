import {parse,gapUs} from './input.js';
import {Fishing,opening,leadMs,clamp} from './game.js';

import {standardRecovery,quickRecovery} from './f80.js';

export const gravity=9.80665;

// A simulated trial can use a short recovery without changing a later
// device session or replay unless a duration was explicitly selected.
export function recoveryFor({kind,recovery='auto'},source){
  if(recovery!=='auto')return Number(recovery)*1000;
  return kind==='free'||source==='sim'?quickRecovery:standardRecovery;
}
export function readReplay(text,training){
  const [header,...lines]=text.trim().split(/\r?\n/);
  if(!training&&header.trim()==='t_us,force_kg')return parse(text);
  const newtons=header.trim()==='t_ms,force_n';
  const marked=header.trim()==='t_us,force_kg,data_role';
  if(!newtons&&!marked&&header.trim()!=='t_us,force_kg'||lines.length<2)
    throw Error('需使用 t_us,force_kg 或 t_ms,force_n 表头，至少两条记录');
  let last=-1;
  return lines.map((line,i)=>{
    const cells=line.split(',');
    const us=Number(cells[0])*(newtons?1000:1),v=Number(cells[1]);
    if(cells.length!==(marked?3:2)||cells.some(v=>!v.trim())||!Number.isSafeInteger(us)||
      us<0||us<last||!training&&us===last||!Number.isFinite(v))
      throw Error('请检查第 '+(i+2)+' 行的时间与读数');
    last=us;
    return newtons?{us,kg:v/gravity,n:v}:{us,kg:v};
  });
}

// Adapters supply timestamps. Simulation samples a fixed 50 Hz clock, CSV
// drains all due rows, and BLE progresses exclusively on device packets.
export class Run {
  constructor(options,source,rows,now){
    this.game=new Fishing({...options,recoveryMs:recoveryFor(options,source)});
    this.task=this.game.session;
    this.source=source;
    this.rows=source==='csv'?rows:null;
    this.records=[];
    this.cursor=0;this.segment=1;
    this.prep=source==='csv'?0:leadMs+(options.kind==='free'?8000:0);
    this.origin=now+this.prep;
    this.nextMs=0;this.sim=0;this.startUs=null;this.offsetUs=0;this.csvBase=0;
    this.lastN=null;this.endedAt=null;
  }
  get pendingBLE(){return this.source==='ble'&&!this.task.done}
  get eof(){return this.source==='csv'&&this.cursor===this.rows.length&&!this.task.done}
  view(now){
    const elapsed=now-this.origin;
    if(elapsed< -leadMs)return {state:'warmup',time:(-leadMs-elapsed)/1000,progress:0,force:0};
    if(elapsed<0)return opening(elapsed+leadMs);
    return this.game.view(this.endedAt===null?0:now-this.endedAt);
  }
  suspend(now,reason){
    this.frozen=now;
    if(this.pendingBLE&&this.records.length)this.game.interrupt(reason);
  }
  resume(now){
    const wait=now-this.frozen;
    this.origin+=wait;
    if(this.endedAt!==null)this.endedAt+=wait;
    if(this.pendingBLE&&this.records.length){
      // Keep the source stamp and the active timeline separate. A transport
      // break must never count as a low-force interval or as recovery time.
      this.segment++;
      const last=this.records.at(-1);
      this.startUs=null;this.offsetUs=last.activeUs+1;
      this.csvBase=last.us+Math.max(gapUs+1,Math.round(wait*1000));
    }
  }
  input(row,now){
    if(this.endedAt!==null||now<this.origin)return;
    this.startUs??=row.us;
    const relative=row.us-this.startUs,activeUs=this.offsetUs+relative;
    const n=row.n??row.kg*gravity;
    const s=this.task;
    const ms=activeUs/1000;
    if(ms!==s.now)this.game.advance(ms);
    if(ms!==s.last)this.lastN=n;
    this.records.push({us:this.csvBase+relative,kg:row.kg,sourceUs:row.us,n,activeUs,
      segment:this.segment,phase:s.phase,hand:s.hand,set:s.set,rep:s.rep});
    this.game.sample(ms,n);
    if(s.done)this.endedAt=now;
  }
  pump(now,pressed,drag){
    const elapsed=now-this.origin;
    if(elapsed<0||this.task.done)return;
    if(this.source==='csv'){
      while(!this.task.done&&this.cursor<this.rows.length&&
        this.rows[this.cursor].us-this.rows[0].us<=elapsed*1000)this.input(this.rows[this.cursor++],now);
    }
    if(this.source==='sim'){
      while(!this.task.done&&this.nextMs<=elapsed){
        this.game.advance(this.nextMs);
        if(this.task.phase!=='fight'){
          this.sim=0;pressed=drag=false;
        }
        else if(!drag)this.sim=clamp(this.sim+(pressed?.014:-.009));
        const n=this.sim*this.task.target.pbN;
        this.input({us:this.nextMs*1000,kg:n/gravity,n},now);
        this.nextMs+=20;
      }
    }
  }
  confirm(now){
    const ms=this.source==='sim'?Math.max(this.task.now,now-this.origin):this.task.now;
    const ended=this.game.endSet(ms);
    if(this.task.done)this.endedAt=now;
    return ended;
  }
  get role(){
    const {kind,recoveryMs}=this.task.plan;
    if(kind==='free')return '二级参考数据';
    if(this.source!=='ble')return '模拟或回放';
    return recoveryMs<standardRecovery?'自定义间歇':'计划内训练';
  }
  report(){
    const {plan,records,groups,gaps,warnings,completed,now,status}=this.task;
    return {version:'1.0',source:this.source,dataRole:this.role,countsTowardPlan:this.role==='计划内训练',
      updatesPB:false,plan,status,elapsedMs:now,completed,records,groups,gaps,warnings,
      samplesHeader:['source_us','force_kg','force_n','active_us','segment','phase','hand','set','rep'],
      samples:this.records.map(r=>[r.sourceUs,r.kg,r.n,r.activeUs,r.segment,r.phase,r.hand,r.set,r.rep]),
      game:{catches:this.game.catches,summary:this.game.summary}};
  }
}
