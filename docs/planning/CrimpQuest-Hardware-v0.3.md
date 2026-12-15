# CrimpQuest｜便携样机硬件清单 v0.3

> 历史评审稿 · 2026-12-14 的 [Phase 2 硬件决策 D0002](../../governance/decisions/D0002.md) 已更新选型。下文保留 ESP32C3 方案，采购、接线和制板请勿套用到 Sense 样机。

2026-12-13 · 一台样机 · 采购评审稿

**先做 USB 供电的测力与姿态联调。** 复用现有传感器和一块 CS1237，新增一块 XIAO ESP32C3、一块六轴 IMU。电池和外壳等规格确认后再定。IMU 测量机身相对起始姿态的倾斜和旋转，安装在主机内。纯测力模式保留。

## 1　按采购顺序核对

| 状态 | 物料与单台数量 | 规格与用途 | 下单或装配前确认 |
|---|---|---|---|
| 复用 | S 型传感器 ×1 | 现有 300 kgf，2 mV/V，750 Ω，双端 M12 × 1.75。台账外形 76.2 × 50.8 × 19 mm | 复测出线、螺母、扳手和活动空间。量程不代表整机承载能力 |
| 复用 | 冠拓 CS1237 ×1 | 外部 2.5 V 基准，单通道 24 位，128 倍，640 Hz。先用第二块带针板 | 无针版只在厚度妨碍装配时换。核实基准、引脚、接地和尺寸。无需另购 CS1238 |
| 可先购 | Seeed XIAO ESP32C3 ×1 | SKU 113991054，21 × 17.8 mm，BLE 5，USB-C，板背电池焊盘，标配外置天线 ×1 | 选 C3 标准版，排针不焊，核实天线随附。记录 PCB 版本 |
| 二选一 | 六轴 IMU 模块 ×1 | 首选技术基准 Adafruit #4503，LSM6DS3TR-C，25.3 × 17.8 × 4.6 mm，I²C，3.3 V 可用 | 淘宝优信 LSM6DS3 是另一候选，未确认等效。详见下表，不买 LGA 裸片 |
| 可备 | 软线及绝缘材料各 1 份 | 26 AWG 电源、28 AWG 短信号线；1.5 / 2 mm 热缩管按实际外径选 | 同事已有则复用。焊盘飞线，托架固定模块和线缆外皮 |
| 待核 | 单节带保护锂聚合物电池 ×1 | 乐德 603450，商品标称 3.7 V、1200 mAh、充满 4.2 V | 核对允许充电电流、持续和峰值放电、成品外形及极性后再买 |
| 随电池选 | 配对线束 ×1 对 | PH2.0-2P 仅在与电池配套时选用，优先原厂配对线 | 核实插头方向和极性，板端接电池焊盘。到货时实测，避免仅凭颜色判断 |
| 待试装 | 3D 打印外壳与内托 ×1 套 | 传感器居中，一面布置主板、ADC 和 IMU，另一面独立电池仓。上下两颗 M12 螺母、吊环外露 | 实测高度、插头弯曲空间、天线区域和限位。壳体不能跨接传感器受力端或挤压电池 |
| 复用 | USB-C 数据线 ×1、M12 吊环及锁紧螺母各 ×2 | 现有原型配件 | 确认数据线可刷写。机械连接与脚踏系统另行验证 |

**本版暂不采购** 独立蓝牙板、第二块充电板、磁力计、洞洞板、定制 PCB、螺丝端子。电源开关和电量计未定型。台架可以拔插电池线束，封壳前要确定充电、关机和存放方式。固件当前的 3950 mV 是占位值。

## 2　淘宝候选与替代规则

淘宝实时 SKU 与库存未确认。公开商品标题只能证明存在相关候选。店铺标价可能包含其他型号，预算不按最低价相加。

| 项目 | 采购入口 | 已查到的证据与限度 |
|---|---|---|
| 主控 | [淘宝搜索](https://s.taobao.com/search?q=Seeed%20XIAO%20ESP32C3%20113991054) · [Seeed 店铺快照](https://tao.hooos.com/goods_QmYnn4bsQtB0Om672VCXQKFatQ-2RmPPyFMrk7aYjySv.html) | C3/S3 混合链接，规格按 [Seeed 产品页](https://www.seeedstudio.com/Seeed-XIAO-ESP32C3-p-5431.html) |
| IMU 规格基准 | [淘宝搜索](https://s.taobao.com/search?q=Adafruit%204503%20LSM6DS3TR-C) · [Adafruit #4503](https://www.adafruit.com/product/4503) | 已核模块尺寸、供电、I²C 地址 0x6A 或 0x6B。暂未找到同型号可核实的淘宝现货 |
| IMU 国产模块候选 | [淘宝搜索](https://s.taobao.com/search?q=LSM6DS3%206DoF%20I2C%20%E4%BC%98%E4%BF%A1) · [优信模块快照](https://tao.hooos.com/goods_a24RNkdFotMJV6wYqzuQD7ujty-xzQZZ4s6ZvqQAJNf7.html) | 标题为 LSM6DS3 模块。要求卖家给出芯片完整后缀、3.3 V 供电及逻辑支持、I²C 默认模式与上拉、无针尺寸。按实物匹配驱动 |
| 电池 | [淘宝搜索](https://s.taobao.com/search?q=603450%201200mAh%20%E4%BF%9D%E6%8A%A4%E6%9D%BF) · [乐德快照](https://tao.hooos.com/goods_9944a4bsBtODa8dnKRt23guQt6-KaykkBHj9egkVJeiM.html) | 仅核实标题所列电压、容量和带保护板。不能套用其他厂商的电池尺寸和充电电流 |
| 线束、热缩管、软线、备用 ADC | [逐项店铺与淘宝检索](CrimpQuest-Taobao.md) | 以本版数量和采购状态为准 |

**电池询单**　请提供该电池含保护板和引线根部的最大长宽厚、规格书、插头方向及线序，确认能否持续按 380 mA 充电并以 4.2 V 终止。持续及峰值放电电流是多少？能否一起提供配对线束？

## 3　接线与电源

| XIAO 端 | 外设端 | 核对点 |
|---|---|---|
| D2 / GPIO4、D3 / GPIO5 | CS1237 SCLK、DOUT | 兼容[现固件](../../firmware/climbing_dyno_mvp/climbing_dyno_mvp.ino)的数字引脚号，换主板后需编译、读回配置、重新标定 |
| D4 / GPIO6、D5 / GPIO7 | IMU SDA、SCL | 另接 3V3 和 GND。先按轮询实现，不占用额外中断脚。模块需有合适的 3.3 V I²C 上拉 |
| 3V3 / GND | 传感器红 / 黑、采集板 VCC / GND、IMU 电源 / 地 | 各自并联取电、共地。传感器白 / 绿接 ADC AIN+ / AIN−。现有 ADC 的 E+ 留空，见 [D0001](../../governance/decisions/D0001.md) |
| 背面 BAT+ / BAT− | 单节带保护电池线束 | 按实板极性核对。不要将电芯直接接入 3V3。USB-C 由板载充电电路处理 |

用户提供的 xiao.pdf 是乐鑫 ESP32-C3 Series Datasheet v1.2。第 1 页说明 BLE 5，第 14–15 页说明启动配置引脚，第 20、22–23 页说明 GPIO 与 I²C，第 31 页给出芯片工作电压。板级功能以 [Seeed 引脚表](https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/) 和 [XIAO v1.3 原理图第 3 页](https://files.seeedstudio.com/wiki/XIAO_WiFi/Resources/XIAO_ESP32C3_v1.3_SCH_260116.pdf) 为依据。

- **电源**　Seeed 标称快充 380 mA、涓流 40 mA。3V3 输出 500 mA 的测试条件为 BAT 输入 3.8 V、电源供电能力 3 A，不能据此推算续航或要求电芯持续输出 3 A。v1.3 图中 U2 为 [TLV75733P 线性稳压器](https://www.ti.com/product/TLV757P)，低电量下的稳压余量需实测。充电芯片修订记录与图中标注存在差异，按实物板本核对。
- **测力**　按台账 750 Ω、2 mV/V，3.3 V 激励约耗 4.4 mA，额定载荷差分输出约 6.6 mV。[CS1237 手册第 8 页](https://xonstorage.z8.web.core.windows.net/pdf/chipsea_cs1237so_apr22_xonlink.pdf)给出输入范围 ±0.5 × VREF / PGA。2.5 V、128 倍时约 ±9.77 mV，名义量程匹配。实际误差仍需校准。旧图中 ADC E+ 接红线的做法已弃用。
- **姿态**　[LSM6DS3TR-C 芯片](https://www.st.com/en/mems-and-sensors/lsm6ds3tr-c.html)高性能双传感器模式约 0.90 mA，整板耗电另测。[数据手册](https://www.st.com/resource/en/datasheet/lsm6ds3tr-c.pdf)支持 104 Hz。建议初试 ±2 g、±250 °/s、104 Hz，若出现饱和再调大量程。该数据仅适用于确认为 TR-C 的器件。

## 4　联调与定型

1. **USB 基线**　XIAO 加原采集板，先复现稳定读数，再加入 IMU。核对 640 Hz、三点平均后的有效样本率、最长断流及零漂。接入 IMU 前后使用相同测试条件。
2. **机身姿态**　IMU 刚性固定在非承重托架，记录安装轴向。每组静止归零，以重力估计倾斜，用角速度估计短时相对旋转。沿重力轴转动会积累漂移，不输出绝对航向。与拉力共用设备时钟，保留原 BLE 测力包，姿态另设可选通知。
3. **检查输入是否独立**　先记录只改变拉力时的自然摆动，再记录同一负载条件下的小幅倾斜和左右旋转。比较方向识别、回中误差、误触发和力值变化。不可重复或影响控力时，保留纯拉力玩法。详见[训练与游戏共识](CrimpQuest-Training-and-Games.md)。
4. **电池与装壳**　固定同一校准系数，比较 USB、电池满电、中段、接近正常关机和合壳后的 3V3、零点及跨度。按原项目要求，5 kg 与 10 kg 各自误差绝对值 ≤1%，同一观察时长零漂 <0.05 kg；另测 BLE 连续性和实际可用续航。只做受控台架检查，整机承载另验。
