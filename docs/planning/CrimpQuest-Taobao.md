# CrimpQuest · 紧凑版淘宝候选清单

> 历史候选清单 · Phase 2 的选型见 [D0005](../../governance/decisions/D0005.md)。下文商品和规格未经新方案复核。

2026-12-13 评审稿。淘宝搜索需要重新登录，本表依据公开商品索引与厂商资料。链接分别指向淘宝检索和第三方商品快照，实时选项、价格和库存尚未核实。保留原 MVP，不采用定制 PCB 或螺丝端子。

| 物料 | 店铺 | 链接 | 选项与核对结果 |
|---|---|---|---|
| 主控 ×1 | seeedstudio 企业店铺 | [淘宝搜索](https://s.taobao.com/search?q=Seeed%20XIAO%20ESP32C3%20113991054) · [商品快照](https://tao.hooos.com/goods_QmYnn4bsQtB0Om672VCXQKFatQ-2RmPPyFMrk7aYjySv.html) | C3 标准版，未焊排针，核实含外置天线。混合链接另有 S3。 |
| 候选电池 ×1 | 深圳市乐德电池科技有限公司企业店 | [淘宝搜索](https://s.taobao.com/search?q=%E4%B9%90%E5%BE%B7%20603450%201200mAh%20%E5%B8%A6%E4%BF%9D%E6%8A%A4%E6%9D%BF) · [商品快照](https://tao.hooos.com/goods_9944a4bsBtODa8dnKRt23guQt6-KaykkBHj9egkVJeiM.html) | 标称 3.7 V，满充 4.2 V。未核充电上限、成品尺寸和接头，暂缓。 |
| 电池线束 ×1 对 | 顺发电池 批发零售店 | [淘宝搜索](https://s.taobao.com/search?q=PH2.0%202P%20%E5%AF%B9%E6%8F%92%E7%BA%BF%20%E9%BB%91%E7%BA%A2%2010CM) · [商品快照](https://tao.hooos.com/goods_575302994043.html) | 间距 2 mm，双芯。仅当电池接口匹配时选购，优先请电池商配对。 |
| 备选洞洞板 ×1 | 深圳市优信电子科技有限公司 | [淘宝搜索](https://s.taobao.com/search?q=%E4%BC%98%E4%BF%A1%E7%94%B5%E5%AD%90%203*7CM%202.54%20%E5%8F%8C%E9%9D%A2%E5%96%B7%E9%94%A1%20%E5%85%A8%E7%8E%BB%E7%BA%A4) · [商品快照](https://tao.hooos.com/goods_583383606747.html) | 30 × 70 mm，孔距 2.54 mm。板厚未知，优先小型化时省略。 |
| 短焊线 | 东莞市庆飞高温线缆制造商企业店 | [淘宝搜索](https://s.taobao.com/search?q=%E5%BA%86%E9%A3%9E%2026AWG%2028AWG%20%E8%B6%85%E8%BD%AF%E7%A1%85%E8%83%B6%E7%BA%BF) · [商品快照](https://tao.hooos.com/goods_PMv0OOVS3t6aq9ok7YtvD0TPt6-2RmPPyFODMJ5dvKCZ.html) | 26 AWG 电源线，28 AWG 短信号线。按需选色，外径需确认。 |
| 热缩管 | 精诚耗材工业品店 | [淘宝搜索](https://s.taobao.com/search?q=%E9%BB%91%E8%89%B2%E7%83%AD%E7%BC%A9%E7%AE%A1%201.5%202%20%E6%AF%AB%E7%B1%B3%20%E4%B8%80%E7%B1%B3%20%E5%AE%89%E8%B5%9B) · [商品快照](https://tao.hooos.com/goods_669602112498.html) | 候选 1.5 mm、2 mm，2 倍收缩。根据接头最粗位置与线皮外径选。 |
| 可选无针采集板 | 冠拓电子品牌店 | [淘宝搜索](https://s.taobao.com/search?q=%E5%86%A0%E6%8B%93%E7%94%B5%E5%AD%90%20CS1237%20%E5%A4%96%E9%83%A82.5V) · [商品快照](https://tao.hooos.com/goods_VeQvGMWt6tw82gpqjaf22qUvtV-WkRwwpuQqbXvBg5FdN.html) | 已有两块，优先复用。商品仅能确认 CS1237，需核对外部 2.5 V 基准、同版电路、未焊排针。 |

## 核心核验

- [Seeed 官方型号 113991054](https://www.seeedstudio.com/Seeed-XIAO-ESP32C3-p-5431.html) 包含 1 块主板、1 根外置天线、两条 7 针排针。21 × 17.8 mm，电池输入 3.7 V，快充 380 mA，涓流 40 mA。按[官方引脚表](https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/)接 D2、D3，保留现有 GPIO4、5。自带 BLE，无需独立蓝牙板或另配充电板。
- 电池询单用语　请提供这款带保护板电池的规格书、常规和最大充电电流、连续及峰值放电电流、含保护板与引线根部的最大长宽厚、插头型号和朝向照片。是否适配单节 4.2 V 终止电压、380 mA 充电？能否配同极性的对插线？到货后用万用表核实极性。
- 不沿用外牌电池的尺寸。按本项目 76.2 × 50.8 × 19 mm 的传感器名义尺寸，电池和电子件在两面试排。用假电芯先试壳。天线避开钢体和电芯，装壳前后对照 BLE 断流与读数。
- 优先打印托架分别固定模块，使用短焊线并固定线缆外皮。洞洞板只在固定或返修有需要时保留。若同一块带针板保持原高度，洞洞板可利用部分引脚空间，不能简单把针长和板厚相加。
- [接线图](CrimpQuest-wiring-01.svg) · [核对图](CrimpQuest-wiring-02.svg)。开关与电量检测尚未选型。
