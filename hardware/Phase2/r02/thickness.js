import {compare} from './balance.js'
import {routes} from './routing.js'

// Transverse section through the centre. Thickness scale is identical in both rows.
export function thickness(config){
  function row(d,y){
    const dz=d-38
    const r=compare({...config,depth:d}).split.r
    const {radius,length,rise}=routes(config.shift,d)
    const start=85,unit=13
    const x=z=>start+(z+19)*unit
    const layer=(a,b,c)=>`<rect x="${x(a)}" y="54" width="${(b-a)*unit}" height="71" rx="1" fill="${c}"/>`
    const gap=4.5+dz
    return `<g transform="translate(0,${y})">
      <rect x="11" y="0" width="752" height="213" stroke="${config.depth===d?'#178277':'#d9e1de'}" stroke-width="1.5" rx="14" fill="#ffffff"/>
      <text x="32" y="32" font-size="18" font-weight="bold">${d===38?'R02　基准':'R02　减薄候选'}</text>
      <text x="735" y="32" text-anchor="end" font-size="15">含螺钉头 ${(d+2.8).toFixed(1)} mm</text>
      <rect x="${start}" y="54" width="${d*unit}" height="71" fill="#edf1f0"/>
      ${layer(-19,-17,'#40525a')}${layer(-17,-16.65,'#80908c')}
      ${layer(-16.15,-9.85,'#b8ced3')}${layer(-8.8,-8,'#e6a131')}
      ${layer(-6,6,'#75878d')}${layer(10.5+dz,11.5+dz,'#155943')}
      ${layer(11.5+dz,16+dz,'#188478')}${layer(17+dz,19+dz,'#40525a')}
      <g text-anchor="middle" font-size="14">
        <text x="54" y="95">后盖</text><text x="${x(19+dz)+32}" y="95">前盖</text>
        <text x="${x(-13)}" y="85">电池</text><text x="${x(-13)}" y="106">6.3</text>
        <text fill="white" x="${x(0)}" y="85">测力芯</text><text fill="white" x="${x(0)}" y="106">12.0</text>
        <text x="${x(6+gap/2)}" y="95" fill="#be4119" font-weight="bold">${gap.toFixed(1)}</text>
        <text fill="white" x="${x(13.75+dz)}" y="85">模组</text><text fill="white" x="${x(13.75+dz)}" y="106">4.5</text>
        <text x="704" y="91" font-family="Consolas,monospace" font-size="28" font-weight="bold" fill="#00796d">${d}</text>
        <text x="704" y="113">mm</text>
      </g>
      <path d="M${x(6)} 132v8h${gap*unit}v-8" fill="none" stroke="#cc521b" stroke-width="1.8"/>
      <text x="${x(6+gap/2)}" text-anchor="middle" y="160" fill="#b7471d" font-size="14">芯体到载板</text>
      <text x="34" y="192" font-size="15">离轴 ${r.toFixed(2)} mm　　　回弯 R${radius.toFixed(1)} · 上移 ${rise.toFixed(1)} mm　　　单根电池线 ${length.toFixed(1)} mm</text>
    </g>`
  }
  return `<g font-family="Segoe UI,Microsoft YaHei,sans-serif" fill="#223937">
    ${row(38,8)}${row(36,238)}
    <text x="16" y="483" font-size="14">同一比例 · 单位 mm　　黄色为隔板，深绿为载板。模组按 USB-C 最高点占位。</text>
  </g>`
}
