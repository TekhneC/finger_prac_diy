export class Trace {
  constructor(limit=200000){
    this.limit=limit;
    this.rows=[];
    this.count=this.session=this.events=this.peak=0;
    this.supported=globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')??false;
  }
  start(now){
    this.stop();
    this.session++;
    this.running=true;
    this.since=now;
    this.rx=this.end=this.paint=null;
    this.push('start',now);
    if(this.supported){
      this.observer=new PerformanceObserver(list=>this.tasks(list.getEntries()));
      this.observer.observe({type:'longtask'});
    }
  }
  tasks(entries){
    for(const e of entries)if(e.startTime>=this.since)
      this.push('longtask',e.startTime+e.duration,e.duration);
  }
  stop(){
    if(!this.running)return;
    if(this.observer){
      this.tasks(this.observer.takeRecords());
      this.observer.disconnect();
    }
    this.push('stop',performance.now());
    this.running=false;
  }
  push(type,now,ms=null,first=null,end=null,between=null,within=null,n=null){
    if(!this.running)return;
    const alert=ms>100||between>100000||within>100000||between<=0&&between!==null;
    if(alert)this.events++;
    this.rows[this.count++%this.limit]=[this.session,type,now,ms,first,end,between,within,n,+alert,+!!globalThis.document?.hidden];
  }
  packet(rows,now){
    const first=rows[0].us,end=rows.at(-1).us;
    const gap=this.rx===null?null:now-this.rx;
    let within=0;
    for(let i=1;i<rows.length;i++)within=Math.max(within,rows[i].us-rows[i-1].us);
    this.push('packet',now,gap,first,end,this.end===null?null:first-this.end,within,rows.length);
    this.peak=Math.max(this.peak,gap??0);
    this.rx=now;
    this.end=end;
  }
  duplicate(rows,now){
    const first=rows[0].us,end=rows.at(-1).us;
    this.push('dup',now,null,first,end,null,null,rows.length);
  }
  fwDiag(diag,now){
    // Reuses existing CSV columns without breaking schema:
    // interval_ms=connIntMs, first_us=pktSeq, last_us=samplesTotal,
    // between_us=txConfOk, within_max_us=txErr, samples=congest
    if(!this.running)return;
    this.rows[this.count++%this.limit]=[this.session,'fw',now,diag.connIntMs,diag.pktSeq,diag.samplesTotal,diag.txConfOk,diag.txErr,diag.congest,0,+!!globalThis.document?.hidden];
  }
  frame(now){
    if(!this.running)return;
    this.push('frame',now,this.paint===null?null:now-this.paint);
    this.paint=now;
  }
  summary(){
    return '本页累计收包最大间隔 '+this.peak.toFixed(1)+' ms，异常记录 '+this.events+' 条'+(this.supported?'':'，浏览器不支持长任务检测')+(this.count>this.limit?'，早期记录已覆盖':'');
  }
  csv(){
    if(this.running&&this.observer)this.tasks(this.observer.takeRecords());
    const rows=this.rows.slice().sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
    // Include the entire stall and two seconds on either side, even for late task callbacks.
    const windows=rows.filter(r=>r[9]).map(r=>[r[0],r[2]-r[3]-2000,r[2]+2000]);
    for(let j=windows.length-2;j>=0;j--){
      if(windows[j][0]===windows[j+1][0])
        windows[j][1]=Math.min(windows[j][1],windows[j+1][1]);
    }
    let i=0;
    const lines=['session,type,end_ms,interval_ms,first_us,last_us,between_us,within_max_us,samples,alert,hidden,context,longtask_supported,overwritten'];
    for(const r of rows){
      while(i<windows.length&&(windows[i][0]<r[0]||windows[i][2]<r[2]))i++;
      const inside=windows[i]?.[0]===r[0]&&windows[i][1]<=r[2];
      lines.push([...r,+inside,+this.supported,this.count-rows.length].join(','));
    }
    return lines.join('\r\n');
  }
}
