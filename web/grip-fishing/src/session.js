// A pure replay API. All deadlines use active time, never render frames.
import {catalog, evaluatePull, intervalRules, oneSidedFeedback} from './interval.js';
import {parse} from './input.js';

export function resolveTask(input) {
  const {id, schema, version, grip, edgeMm} = input;
  if (schema !== catalog.schema || version !== catalog.version ||
      !['F80','F60','short','light'].includes(id)) throw Error('Unknown protocol');
  const defaults = catalog[id], interval = defaults.mode === 'set';
  const {first = defaults.first, dual = defaults.dual} = input;
  const sets = interval ? input.sets ?? defaults.sets : defaults.sets ?? 1;
  const repetitions = interval ? input.repetitions ?? defaults.repetitions :
    defaults.repetitions ?? defaults.stages.reduce((n,[,count])=>n+count,0);
  if (!['右手','左手'].includes(first) || typeof dual !== 'boolean' ||
      !Number.isInteger(edgeMm) || edgeMm <= 0 || !grip || typeof grip !== 'string' ||
      !Number.isInteger(sets) || sets<1 || sets>6 || !Number.isInteger(repetitions) ||
      repetitions<1 || repetitions>24 || (id==='short' && (!dual || first!=='右手')) ||
      (id==='light' && grip!=='四指半扣')) throw Error('Invalid task');
  const mvcN = {};
  for (const hand of hands({dual,first})) {
    const value = input.mvcN[hand];
    if (!interval && value == null) continue;
    if (!Number.isFinite(value) || value<=0) throw Error('Missing baseline');
    mvcN[hand]=value;
  }
  const source=input.source??'simulated';
  if(!['csv','simulated','ble'].includes(source)) throw Error('Unknown source');
  const maxGapMs=source!=='simulated'?catalog.csvGapUs/1000:catalog.maxGapMs;
  const rules = {...defaults,first,dual,sets,repetitions,maxGapMs};
  return {schema,version,source,id,grip,edgeMm,mvcN,first,dual,sets,repetitions,rules};
}

function hands({first,dual}) {
  return dual ? [first,first==='右手'?'左手':'右手'] : [first];
}

// Each pull is a half-open window. Between windows there is no force target.
export function timeline(input, actions=[]) {
  const task=resolveTask(input), {rules:r, first, dual, sets, repetitions}=task;
  const rows=[], ready={}, grips=r.stages?.flatMap(([label,n])=>Array(n).fill(label));
  let t=0, cursor=0;
  const push=(hand,set,rep,grip,startMs,durationMs=r.pullMs,reason='complete')=>
    rows.push({hand,set,rep,grip,startMs,durationMs,reason});
  for(let set=1;set<=sets;set++) {
    if(r.mode==='round'){
      for(let rep=1;rep<=repetitions;rep++){
        push(first,set,rep,task.grip,t);
        push('左手',set,rep,task.grip,t+r.leftOffsetMs);
        t+=rep===repetitions?r.leftOffsetMs+r.pullMs+r.setRestMs:r.periodMs;
      }
    } else if(r.mode==='grip'){
      for(const [i,grip] of grips.entries()) for(const hand of hands(task)){
        push(hand,set,i+1,grip,t);
        t+=r.pullMs+(dual?r.switchMs:r.restMs);
      }
    } else for(const hand of hands(task)){
      if(rows.length){
        const required=Math.max(0,(ready[hand]??0)-t);
        if(dual && hand===first && r.sharedRestMs){
          const a=actions[cursor],wait=Math.max(required,r.sharedRestMs);
          if(a?.type==='skipRest' && Number.isSafeInteger(a.atMs) && required<wait &&
             a.atMs>=t && a.atMs<t+wait){
            t=Math.max(t+required,a.atMs);
            cursor++;
          }else t+=wait;
        }else t+=Math.max(required,dual?r.switchMs:0);
      }
      for(let rep=1;rep<=repetitions;rep++){
        const a=actions[cursor];
        if(a?.type==='endSet' && Number.isSafeInteger(a.atMs) && a.atMs>=t && a.atMs<t+r.pullMs){
          push(hand,set,rep,task.grip,t,a.atMs-t,'endSet');
          cursor++;
          t=a.atMs;
          break;
        }
        push(hand,set,rep,task.grip,t);
        t+=r.pullMs+(rep===repetitions?0:r.restMs);
      }
      ready[hand]=t+r.setRestMs;
    }
  }
  if(cursor!==actions.length) throw Error('Invalid action or timestamp');
  return rows;
}

function measure(task,row,points,end){
  const {id,mvcN,rules}=task, base=mvcN[row.hand];
  const peakN=points.length?points.reduce((n,[,f])=>Math.max(n,f),-Infinity):null;
  const meanN=points.length?points.reduce((n,[,f])=>n+f,0)/points.length:null;
  const values={peakN,meanN,peakAtMs:points.find(([,n])=>n===peakN)?.[0]??null};
  if(rules.mode==='set'){
    const n=pct=>pct==null?null:base*pct/100;
    return {...values,lowerN:n(rules.lowerPct),upperN:n(rules.upperPct),
      targetN:n(rules.targetPct),floorN:n(rules.floorPct),
      ...evaluatePull({...intervalRules(id),maxGapMs:rules.maxGapMs},base,points,row.startMs,end)};
  }
  let valid=0, aboveMs=0;
  for(const [i,[t,n]] of points.entries()){
    const dt=(points[i+1]?.[0]??end)-t;
    if(dt>rules.maxGapMs) continue;
    valid+=dt;
    if(id==='light' && oneSidedFeedback(id,base,n)?.overLimit) aboveMs+=dt;
  }
  values.missingMs=row.durationMs-valid;
  if(base!=null){
    if(id==='short'){
      values.lowerN=base*rules.lowerPct/100;
      values.met=peakN==null?null:peakN>=values.lowerN;
    }else Object.assign(values,{referenceN:base*rules.referencePct/100,upperN:base*rules.upperPct/100,aboveMs});
  }
  return values;
}

export function replay(input,samples,{actions=[],stopMs}={}){
  let previous=-1;
  for(const [t,n] of samples){
    if(!Number.isSafeInteger(t)||t<=previous||!Number.isFinite(n)) throw Error('Invalid sample');
    previous=t;
  }
  const task=resolveTask(input), plan=timeline(input,actions), last=plan.at(-1);
  if(stopMs!=null && (!Number.isSafeInteger(stopMs)||stopMs<0||actions.some(a=>a.atMs>stopMs))) throw Error('Invalid stop');
  const elapsedMs=Math.min(stopMs??Infinity,last.startMs+last.durationMs);
  const pulls=[];
  let i=0;
  for(const row of plan){
    const start=row.startMs;
    if(start>elapsedMs || (start===elapsedMs && row.reason!=='endSet')) break;
    const end=Math.min(elapsedMs,start+row.durationMs);
    if(end<start+row.durationMs) Object.assign(row,{durationMs:end-start,reason:'stop'});
    while(i<samples.length && samples[i][0]<start) i++;
    const from=i;
    while(i<samples.length && (samples[i][0]<end || (row.reason!=='complete'&&samples[i][0]===end))) i++;
    pulls.push({...row,...measure(task,row,samples.slice(from,i),end)});
    if(end===elapsedMs) break;
  }
  const total=k=>pulls.reduce((n,p)=>n+(p[k]??0),0);
  const plannedPulls=task.sets*task.repetitions*hands(task).length;
  const completedPulls=pulls.filter(p=>p.reason==='complete').length;
  const plannedMs=plannedPulls*task.rules.pullMs, actualMs=total('durationMs');
  const result={schema:'cq.report/1',task,actions,elapsedMs,plannedPulls,completedPulls,
    status:completedPulls===plannedPulls?'complete':'partial',plannedMs,actualMs,
    durationRatio:actualMs/plannedMs,missingMs:total('missingMs'),pulls};
  if(task.rules.mode==='set'){
    const inBandMs=total('inBandMs'), belowMs=total('belowMs'), aboveMs=total('aboveMs');
    const valid=inBandMs+belowMs+aboveMs;
    Object.assign(result,{inBandMs,belowMs,aboveMs,inBandRatio:valid?inBandMs/valid:null,
      planRatio:inBandMs/(plannedMs-plannedPulls*task.rules.rampMs)});
  }
  return result;
}

export function csvSamples(text){
  return convertSamples(parse(text));
}

function convertSamples(rows){
  const start=rows[0].us,points=[];
  for(const {us,kg} of rows){
    const t=Math.floor((us-start)/1000);
    if(points.at(-1)?.[0]!==t) points.push([t,kg*catalog.newtonsPerKg]);
  }
  return points;
}

// The recording duration truncates the timeline. Never fill the rest of the
// plan with fictitious zero readings after a short recording.
export function replayCsv(input,text,actions=[]){
  const rows=parse(text);
  const stopMs=Math.ceil((rows.at(-1).us-rows[0].us)/1000);
  return replay({...input,source:'csv'},convertSamples(rows),{actions,stopMs});
}
