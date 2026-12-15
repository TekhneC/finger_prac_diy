// 20 Hz display grid. Analysis uses [start, end) intervals. Missing intervals never count as hits.
const duration=21,rate=20,N=duration*rate
function sample(t){
 let s=t%8,n=Math.floor(t/8)
 if(t>=duration)return 0
 if(s>=5)return +(Math.max(.08,6.8-12*(s-5))+.04*Math.sin(t*20)).toFixed(2)
 let hold=7+.43*Math.sin(t*4)+.12*Math.sin(t*13)+(n===1?1.25*Math.exp(-((s-2.8)**2)/.35):0)-(n===2?1.2*Math.exp(-((s-3.8)**2)/.3):0)
 return +(Math.min(hold,Math.max(0,s*10))+.065*Math.sin(t*24)).toFixed(2)
}
const demo=Array.from({length:N+1},(_,i)=>[i/rate,sample(i/rate)])
function parseCSV(str){
 let a=str.trim().replace(/^\uFEFF/,'').split(/\r?\n/),out=[]
 let header=a.shift().trim().toLowerCase(),micro=header==='t_us,force_kg'
 if(!micro&&header!=='time_s,force_kgf')throw Error('首行请使用 time_s,force_kgf 或 t_us,force_kg')
 if(a.length<2||a.length>50000)throw Error('请提供 2 至 50,000 行数据')
 a.forEach((line,i)=>{
 let v=line.split(',').map(x=>x.trim()),t=Number(v[0])/(micro?1e6:1),f=Number(v[1])
 if(v.length!==2||v.some(x=>!x)||!Number.isFinite(t)||!Number.isFinite(f)||t<0||t>3600||Math.abs(f)>1e4||i&&t<=out[i-1][0])throw Error('第 '+(i+2)+' 行数据不完整或时间未递增')
 out.push([t,f])})
 if(out[0][0]!==0)throw Error('首帧时间必须为 0 秒')
 return out
}
function series(csv){
 let i=0
 return Array.from({length:N+1},(_,k)=>{
 let t=k/rate
 while(i+1<csv.length&&csv[i+1][0]<=t)i++
 return [t,t-csv[i][0]<.15-1e-8&&t<=csv[csv.length-1][0]?csv[i][1]:null]
 })
}
function score(data,n){
 let peak=null,hit=0,active=0,lost=0,reps=[0,0,0]
 for(let i=0;i<n&&i<data.length;i++){
 let [t,v]=data[i];if(t>=duration||t%8>=5)continue
 if(v!==null)peak=peak===null?v:Math.max(peak,v)
 active++
 if(v===null)lost++
 else if(v>=6&&v<=8){hit++;reps[Math.floor(t/8)]++}
 }
 return {peak,hit,active,lost,reps,pct:active?Math.round(hit*100/active):0}
}
if(typeof module!=='undefined')module.exports={demo,score,series,parseCSV}

