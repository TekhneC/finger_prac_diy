export class BleTiming {
  constructor(){this.reset()}
  reset(){this.packets=[];this.last=null;this.duplicates=0;this.outOfOrder=0;this.totalPkts=0;this.totalSamples=0;this.fwDiag=null}
  duplicate(){this.duplicates++}
  fw(diag){this.fwDiag=diag}
  add(rows,now){
    const first=rows[0].us,end=rows.at(-1).us;
    const between=this.last==null?0:first-this.last;
    if(this.last!=null&&between<=0)this.outOfOrder++;
    let within=0;
    for(let i=1;i<rows.length;i++)within=Math.max(within,rows[i].us-rows[i-1].us);
    this.last=end;
    this.totalPkts++;
    this.totalSamples+=rows.length;
    this.packets.push({now,first,end,between,within,n:rows.length});
    while(this.packets.length>4096||now-this.packets[0].now>10000)this.packets.shift();
  }
  report(){
    const a=this.packets,b=a.at(-1);
    if(!b||a.length<2||b.now===a[0].now)return '等待更多数据';
    const dt=(b.now-a[0].now)/1000;
    const gaps=a.slice(1).map((v,i)=>v.now-a[i].now).sort((x,y)=>x-y);
    const over100=a.reduce((sum,v)=>sum+Number(v.within>100000)+Number(v.between>100000),0);
    const over250=a.reduce((sum,v)=>sum+Number(v.within>250000)+Number(v.between>250000),0);
    const hz=(a.slice(1).reduce((s,v)=>s+v.n,0)/dt).toFixed(1);
    const max=k=>(Math.max(...a.map(v=>v[k]))/1000).toFixed(2);
    let out=dt.toFixed(1)+' s 内收到 '+hz+' 样本/秒 · '+(gaps.length/dt).toFixed(1)+' 包/秒（'+b.n+' 样本/包）。网页收包间隔 P95 / 最大 '+gaps[Math.ceil(gaps.length*.95)-1].toFixed(1)+' / '+gaps.at(-1).toFixed(1)+' ms。设备样本最大间隔（包内 / 跨包）'+max('within')+' / '+max('between')+' ms，超 100/250 ms 共 '+over100+'/'+over250+' 次，重复 '+this.duplicates+'，乱序 '+this.outOfOrder+'。末包时间 '+b.end+' μs';
    if(this.fwDiag){
      const d=this.fwDiag;
      const diff=Math.max(0,d.pktSeq-this.totalPkts);
      out+='。固件诊断：发 '+d.pktSeq+' / 收 '+this.totalPkts+'（差 '+diff+'），confOk '+d.txConfOk+'，err '+d.txErr+'，拥塞 '+d.congest+'，CI '+d.connIntMs.toFixed(2)+' ms';
    }
    return out;
  }
}
