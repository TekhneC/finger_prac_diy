# CrimpQuest · 攀岩指力训练器

CrimpQuest 是一个面向攀岩者的 DIY 蓝牙测力与训练项目。拉动指力块时，测力器把拉力变化实时传到手机。除了看峰值，我们还想让训练者知道，**一次计划持续 10 秒的发力，有几秒稳在目标范围内？**

现有 ESP32 原型已在手机 App 与桌面 Chrome 上显示实时拉力。[Grip Fishing Demo v1.0](web/grip-fishing/README.md) 可模拟控力、回放 CSV 或连接原型，完成一轮 F80 间歇训练。iOS 与网页的联合验收仍在进行。

[复现原型](#复现原型) · [项目进度](PROJECT_STATE.md) · [训练与游戏设计](docs/planning/CrimpQuest-Training-and-Games.md) · [硬件设计](hardware/)

## 训练与游戏架构

![CrimpQuest 测力装置、训练周期、同一耐力任务的四种反馈方式与达标率计算](docs/planning/CrimpQuest-Fig1-CN.png)

**图 1｜同一次发力，四种反馈。** 图中的红点标出首次发力的第 5 秒，此时拉力为 10 kgf。iOS 显示拉力曲线，Grip Fishing 用鱼线张力提示收线时机，Grip Rhythm 让长音持续，Grip Lab 用光标位置表示控制情况。

首次发力的 10 秒内，第 2–6 秒和第 7–10 秒落在目标范围内，合计 **7 秒，达标率 70%**。个人训练记录保留这两个指标，供复评能力、调整下一周期目标时参考。Grip Rhythm 示例中的 700 分只用于游戏反馈。

> 图中曲线、界面与计分均为设计示例。当前原型只测拉力，机身倾角是后续可选输入。

## 项目进展

| 方向 | 当前进展 | 下一步 |
| --- | --- | --- |
| 面包板原型 | ESP32 优化 BLE 分包和拥塞处理。桌面 Chrome 直连 257.6 秒，实测 204.89 Hz，未观察到丢包 | 补测 10 分钟连续采集、断连恢复、标定、零漂和 Frez 兼容性 |
| [便携硬件](governance/decisions/D0002.md) | [R02 前后分仓模型](hardware/Phase2/r02/README.md) 支持受力轴、线束、主锁及[整机三视图](hardware/Phase2/r02/R02-assembly.svg)查看 | 核实 300 g 测力芯与占位尺寸的差异，对比 38 mm 和 36 mm 两档装配空间 |
| [iOS 与网页游戏](governance/decisions/D0003.md) | [Flutter 原型](flutter_application/lib/main.dart)支持[四种模拟训练](docs/APP_TRAINING_FEATURES.md)和本地记录。网页已按 [F80 样例](docs/TRAINING_TASK_AND_IOS.md#f80)验证掉力提示与提前结束，支持按组起鱼、整轮结算和独立纯玩模式 | 用同一段录制核对两端分段、均值、峰值和结束原因 |

## 复现原型

以下步骤适用于 **ESP32 30Pin + 外部 2.5 V 基准版 CS1237 + S 型拉力传感器**。器件见 [MVP 实购清单](BOM.md)。[早期立项方案](PROJECT_PROPOSAL.md)和清单后文提到的 C3 SuperMini、ADS1220 不适用于这套原型。

### 1. 接线

> **传感器红线接 ESP32 的 3V3，CS1237 模块的 E+ 留空。** 根目录旧图 `breadboard_wiring.svg` 中的 a4 → a11 接法已停用。实测该模块带载后基准电压从 2.5 V 降至约 0.8 V，导致读数饱和。详见[供电决策](governance/decisions/D0001.md)和[调试日志](docs/DEBUG_LOG_2026-12-06.md)。

| 传感器引线 | 接到 | 用途 |
| --- | --- | --- |
| 红 E+ | ESP32 3V3 | 供桥正端 |
| 黑 E− | ESP32 GND | 供桥负端 |
| 白 S+ | CS1237 AIN+ | 拉力信号正端 |
| 绿 S− | CS1237 AIN− | 拉力信号负端 |
| 黄屏蔽线 | GND 或单独绝缘悬空 | 屏蔽 |

| CS1237 控制侧 | ESP32 30Pin |
| --- | --- |
| VCC | 3V3 |
| GND | GND |
| SCLK | D4（GPIO 4） |
| DOUT | D5（GPIO 5） |

线色以本次实物为准。使用其他传感器或标有 AVDD、DVDD 的无排针模块时，请按对应器件资料核对引脚。

<details>
<summary>查看 400 孔面包板的元件位置</summary>

按原型照片的方向摆放，USB-C 朝上，顶端为第 30 行，底端为第 1 行。

| 元件 | 孔位 |
| --- | --- |
| ESP32 | a30–a16 与 i30–i16，留出 j 列接线 |
| CS1237 | b13–b10 与 i13–i10，跨中槽放置 |
| 两组接线端子 | c4、c2 接红、黑线，h4、h2 接白、绿线 |

若开发板占满 a–j 列，可将两块面包板并排放置。换板后按上表的引脚名称接线，孔位会随布局变化。

</details>

### 2. 烧录固件

1. 在 Arduino IDE 2.x 的首选项中添加开发板管理器地址 `https://espressif.github.io/arduino-esp32/package_esp32_index.json`。
2. 在开发板管理器中安装 Espressif Systems 的 `esp32` 3.3.x，选择 `ESP32 Dev Module`。
3. 用 USB 数据线连接开发板，选择对应串口，打开 [climbing_dyno_mvp.ino](firmware/climbing_dyno_mvp/climbing_dyno_mvp.ino) 并上传。若停在 `Connecting...`，按住 BOOT 直到开始写入。

### 3. 自检与校准

打开串口监视器，波特率设为 `115200`，按 EN 或 RST 复位。检查配置回读与蓝牙广播信息。

```text
[CS1237] Config readback = 0x6C (expected 0x6C)
[BLE] Advertising as Progressor_DIY...
```

| 串口命令 | 操作 |
| --- | --- |
| `t` | 空载稳定后去皮归零 |
| `c 10.2` | 挂上已知质量的物体，稳定后输入命令。将 10.2 换成实际质量（kg），固件会保存校准系数 |
| `p` | 开关实时打印。卸载检查回零，再用另一已知质量复核读数 |
| `d` | 读数异常时运行自检 |
| `r` | 开关 1 倍增益原始读数输出，辅助检查接触不良 |

### 4. 在手机上查看曲线

保持 ESP32 供电，在 Tindeq Progressor 或 Frez 的设备列表中选择 `Progressor_DIY`。空载时在 App 内去皮，再施加拉力，观察曲线是否随加载和卸载变化。测量精度和长时间连接稳定性仍待验证。
