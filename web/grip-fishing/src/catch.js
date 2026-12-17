export const species={
  rainbow:{name:'虹鳟',morph:'黄金虹鳟',weights:[[.25,.6],[.7,2.2],[2.3,4.5]],
    condition:1.13,glow:{color:0xffcf6b,intensity:1.25}},
  brook:{name:'溪鳟',morph:'秋韵红腹型',weights:[[.15,.35],[.4,1.1],[1.2,2.2]],
    condition:1.29,glow:{color:0xff9e64,intensity:1.15}},
  lake:{name:'湖鳟',morph:'深湖银灰型',weights:[[.8,1.8],[2,5.5],[6,9.5]],
    condition:.97,glow:{color:0xcce6ff,intensity:1.2}}
};
export function title(quality,severe){
  if(quality>=.8&&!severe)return {mark:'◆ ◆ ◆',name:'静水控弦'};
  if(quality>=.6)return {mark:'◆ ◆ ◇',name:'张力娴熟'};
  return {mark:'◆ ◇ ◇',name:'稳步完成'};
}
// Preserve real length ratios for small catches, then compress the largest
// specimens smoothly to fit the landing shot. Portrait framing scales all alike.
export function displayLength(cm,aspect){
  const length=cm<=48?cm:48+20*(1-Math.exp(-(cm-48)/20));
  return length/68*Math.min(1.65,aspect*1.5);
}
export function bodyDepth(fish){
  return (fish?.girth??1)*(fish?.id==='brook'?1.15:fish?.id==='lake'?.86:1);
}
export function summarize(catches){
  let weight=0,count=0,inBand=0,sum=0,peakN=null,severe=false;
  for(const c of catches){
    weight+=Math.round(c.fish.kg*100);
    count+=c.count;inBand+=c.inBand;sum+=c.meanN*c.count;
    if(c.count)peakN=peakN===null?c.peakN:Math.max(peakN,c.peakN);
    severe ||= c.severe;
  }
  const quality=count?inBand/count:null;
  return {fishCount:catches.length,totalKg:weight/100,count,inBand,quality,
    meanN:count?sum/count:null,peakN,severe,title:count?title(quality,severe):null};
}
export function rarity(completion,quality){
  const reward=completion*quality;
  if(completion<1)return .01+.01*reward;
  return reward>=.8?.18+.35*(reward-.8):.05+.0375*reward;
}
// Keep the same roll throughout one encounter. The near-shore pool never
// contains lake trout. Sizes use a game approximation of W(g) = K L(cm)^3 / 100.
export function roll(random=Math.random){
  return {species:random(),size:random(),mass:random(),morph:random(),condition:random()};
}
export function catchFish(completion,quality,dice=roll()){
  const early=completion<1;
  const id=dice.species<(early?.62:.54)?'rainbow':early||dice.species<.88?'brook':'lake';
  const fish=species[id];
  const rare=dice.morph<rarity(completion,quality);
  const tier=early?0:dice.size<.10+.46*quality**2?2:1;
  const [min,max]=fish.weights[tier];
  const kg=Math.round(100*(min+(max-min)*dice.mass**(1.45-quality)))/100;
  const body=.93+dice.condition*.14;
  const cm=Math.round(10*Math.cbrt(kg*100000/(fish.condition*body)))/10;
  const scale=Math.cbrt(kg/9.5);
  // Always separate the silhouette from the lake, including a short set.
  const glow=rare?fish.glow:{color:tier===2?0xd8ecff:0xf6f1dc,
    intensity:[.62,.76,.92][tier]};
  return {id,name:fish.name,rare,morph:rare?fish.morph:'',tier,kg,cm,glow,
    girth:body*(.83+.27*scale),splash:.5+.89*scale,beat:22-12*scale,
    voice:early?'small':rare||id==='lake'&&tier===2?'deep':'adult'};
}
