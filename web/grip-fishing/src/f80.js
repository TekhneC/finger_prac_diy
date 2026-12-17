// Active session time (ms). No animation, RNG, target-band scoring or wall clock.
const WORK=10000, REST=6000, SWITCH=15000;
export const standardRecovery=480000,quickRecovery=30000;
export const handName={R:'右手',L:'左手'};
// Preview a full round. At runtime use actual end times, since either
// hand may finish early and leave more recovery outstanding.
export function roundBreak(hands,reps,recoveryMs){
  const otherHand=hands.length===2?SWITCH+reps*WORK+(reps-1)*REST:0;
  return Math.max(SWITCH,recoveryMs-otherHand);
}
export function prescription({kind='plan',hands='RL',sets=3,reps=12,right=300,left=250,
  release=10,curve='wave',recoveryMs=kind==='free'?quickRecovery:standardRecovery}={}){
  const pb={R:right,L:left};
  if(!['RL','LR','R','L'].includes(hands)||!['plan','free'].includes(kind)||
     !['wave','fixed'].includes(curve)||!Number.isInteger(sets)||sets<1||sets>6||
     !Number.isInteger(reps)||reps<1||reps>24)throw Error('请检查手别、组数和次数');
  if(!Number.isFinite(release)||release<0)throw Error('放松阈值应为非负数');
  if(!Number.isSafeInteger(recoveryMs)||recoveryMs<SWITCH)throw Error('同手组间休息至少为 15 秒');
  const targets={};
  for(const hand of hands){
    const n=pb[hand];
    if(!Number.isFinite(n)||n<=0)throw Error(handName[hand]+' PB 应为正数');
    if(release>=n*.7)throw Error('放松阈值必须低于'+handName[hand]+'掉力线');
    targets[hand]=Object.freeze({pbN:n,targetN:n*.8,dropN:n*.7});
  }
  return Object.freeze({kind,hands,sets,reps,targets:Object.freeze(targets),release,curve,
    task:'F80',grip:'四指半扣',edgeMm:20,targetPercent:80,dropPercent:70,
    workMs:WORK,restMs:REST,switchMs:SWITCH,recoveryMs,
    graceMs:1500,warningMs:1000,maxGapMs:500,releaseMs:2000,noStartMs:3000});
}
export class F80 {
  constructor(options={}){
    this.plan=prescription(options);
    this.records=[];this.groups=[];this.gaps=[];this.warnings=[];
    this.status='进行中';this.now=0;this.completed=0;
    this.last=null;this.recoveredAt={};
    this.startGroup(0);
  }
  get done(){return this.phase==='done'}
  get elapsed(){return this.now-this.start}
  get remaining(){return this.end-this.now}
  get canEnd(){return this.phase==='fight'&&(this.warning||this.plan.hands.length===2)}
  startGroup(ms){
    const {hands}=this.plan;
    this.index=this.groups.length;
    this.hand=hands[this.index%hands.length];
    this.set=1+Math.floor(this.index/hands.length);
    this.groupStart=ms;
    this.firstRecord=this.records.length;
    this.target=this.plan.targets[this.hand];
    this.rep=0;
    this.startWork(ms);
  }
  startWork(ms){
    this.phase='fight';this.start=ms;this.end=ms+WORK;this.rep++;
    this.count=this.sum=0;this.peak=null;
    this.resetContinuity();
    this.unstarted=this.rep>1;
  }
  resetContinuity(){
    this.lowSince=this.releaseSince=null;this.warning=false;this.unstarted=false;
  }
  interrupt(reason){
    this.gaps.push({atMs:this.now,reason});
    this.resetContinuity();
  }
  record(ms,reason){
    const {hand,set,rep,start,count,sum,peak,target,index}=this;
    this.records.push(Object.freeze({hand,set,rep,group:index+1,startMs:start,durationMs:ms-start,
      ...target,count,meanN:count?sum/count:null,peakN:peak,reason}));
    if(reason==='完成')this.completed++;
  }
  finishGroup(ms,trigger){
    const {hand,set,groupStart,firstRecord,plan}=this;
    const rows=this.records.slice(firstRecord);
    this.groups.push(Object.freeze({hand,set,startMs:groupStart,endMs:ms,trigger,
      completed:rows.filter(r=>r.reason==='完成').length,firstRecord,records:rows.length}));
    this.resetContinuity();
    this.recoveredAt[hand]=ms+plan.recoveryMs;
    this.start=ms;
    if(this.groups.length===plan.hands.length*plan.sets){
      this.phase='done';this.end=ms;this.status='训练结束';
    }else{
      this.phase='recovery';
      this.nextHand=plan.hands[this.groups.length%plan.hands.length];
      this.end=Math.max(ms+SWITCH,this.recoveredAt[this.nextHand]??0);
    }
  }
  // Close [start,end) before admitting the sample on the boundary.
  advance(ms){
    if(!Number.isFinite(ms)||ms<this.now)throw Error('会话时间无效或倒退');
    while(!this.done&&ms>=this.end){
      const at=this.end;
      if(this.phase==='fight'){
        this.record(at,'完成');
        this.resetContinuity();
        if(this.rep===this.plan.reps)this.finishGroup(at,'完成');
        else{this.phase='rest';this.start=at;this.end=at+REST}
      }else if(this.phase==='rest')this.startWork(at);
      else this.startGroup(at);
    }
    this.now=this.done?this.end:ms;
  }
  endSet(ms=this.now){
    const group=this.index;
    this.advance(ms);
    if(group!==this.index||!this.canEnd)return false;
    this.record(ms,'提前结束本组');this.finishGroup(ms,'手动确认');
    return true;
  }
  quit(ms=this.now){
    this.advance(ms);
    if(this.done)return;
    if(this.phase==='fight'&&(this.count||this.elapsed>0))this.record(ms,'主动退出');
    this.phase='done';this.status='主动退出';this.end=ms;
  }
  // A sample can both trigger a warning and be the last measured point.
  sample(ms,n){
    if(this.done||!Number.isFinite(n)||ms===this.last)return false;
    if(ms!==this.now)this.advance(ms);
    const gap=this.last!==null&&ms-this.last>this.plan.maxGapMs;
    if(gap){
      this.gaps.push({fromMs:this.last,toMs:ms});
      // A gap entirely before the new effort does not invalidate a fresh start.
      if(this.last>=this.start||this.elapsed>this.plan.maxGapMs)this.resetContinuity();
    }
    this.last=ms;
    if(this.phase!=='fight')return false;
    this.count++;this.sum+=n;this.peak=this.peak===null?n:Math.max(this.peak,n);
    const relaxed=n<=this.plan.release;
    if(!relaxed||this.count===1&&this.elapsed>this.plan.maxGapMs)this.unstarted=false;
    if(this.elapsed>=this.plan.graceMs&&n<this.target.dropN){
      this.lowSince??=ms;
      if(!this.warning&&ms-this.lowSince>=this.plan.warningMs){
        this.warning=true;this.warnings.push({ms,hand:this.hand,set:this.set,rep:this.rep});
      }
    }else{
      this.warning=false;this.lowSince=null;
    }
    if(this.warning&&relaxed)this.releaseSince??=ms;
    else this.releaseSince=null;
    if(this.unstarted&&this.elapsed>=this.plan.noStartMs){
      // A rest followed by no attempt closes the previous set. Keep the raw
      // samples, but neither invent an extra rep nor dilute the set average.
      this.finishGroup(ms,'次间休后未起拉');
      return false;
    }
    if(this.releaseSince!==null&&ms-this.releaseSince>=this.plan.releaseMs){
      this.record(ms,'提前结束本组');this.finishGroup(ms,'放松收竿');
    }
    return true;
  }
}
