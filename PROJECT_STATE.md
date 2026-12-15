# CrimpQuest 项目状态

更新于 2026-12-15 · Phase 2 硬件与使用 MVP 的 iOS、网页方案并行推进。网页优先讨论 Grip Fishing，开发已暂停，技术路线和具体方案待确认。F80 微观任务样例已备好，待双方核对。当前只使用拉力，Phase 2 完成后再研究 IMU 目标与评估。见[分工与计划 D0006](governance/decisions/D0006.md)。

| 工作线 | 已有证据 | 下一步 |
|---|---|---|
| 原型 | 一套 ESP32 30Pin + CS1237 + S 型传感器已在 App 显示曲线。[调试日志第四节](docs/DEBUG_LOG_2026-12-06.md)记录供桥修复 | 校准、记录零漂、分别验收 Tindeq 和 Frez，采集首份真机回放 |
| Phase 2 硬件 · 项目负责人 | [会议方案 D0005](governance/decisions/D0005.md) 计划采用 XIAO nRF52840 Sense、CS1237 无排针模块、可充电锂电池、小型 S 型拉力传感器和 PCB，配合 3D 打印外壳、电池分隔板与螺钉，减轻整机质量并缩小体积 | 核实器件规格，记录 MVP 质量和尺寸，推进固件移植、PCB 布局与结构试装 |
| 网页 · 项目负责人 | Grip Fishing 为优先方向。尚无已确认的实现方案或可验收版本 | 先明确玩法需求、技术路线、美术与音效方案。收到微观训练任务后讨论目标与评估如何映射到游戏，见 [E0004](governance/explorations/E0004.md) |
| 训练设计 · 合作者 | [四种训练规则](docs/APP_TRAINING_FEATURES.md)已整理，[F80 微观任务](docs/TRAINING_TASK_AND_IOS.md#f80)包含模拟输入与预期结果 | 交接样例，按 [D0003](governance/decisions/D0003.md) 核对两端的分段、指标和提前结束行为 |
| iOS · 合作者 | [Flutter 原型](flutter_application/lib/main.dart)支持模拟拉力、四种训练、[本地记录与 PB](docs/APP_STORAGE.md) | 待验证真机 BLE 输入与回放。技术选型仍见 [E0004](governance/explorations/E0004.md) |
| 训练附件 | [扁带和指力块已购并试拉](governance/decisions/D0002.md) | 验证脚踏、握持高度调节与承载可靠性 |

**复现注意**　[README 第 0.5 节](README.md)及[旧图](breadboard_wiring.svg)仍将红线接到 a11。现有模块按 [D0001](governance/decisions/D0001.md) 单独供桥。原型已出数，精度与连续训练仍待验证。

## 项目入口

- [开发优先级](governance/development_priorities.md) · [项目共识](governance/project_consensus.md) · [决策索引](governance/decision_index.md)
- [固件](firmware/climbing_dyno_mvp/climbing_dyno_mvp.ino) · [原型实购表](BOM.md) · [原验收标准](PROJECT_PROPOSAL.md)第三章第 3 节。早期方案与 BOM 后文的 C3 SuperMini / ADS1220 描述不代表现有实物。
- [内置供电 E0001](governance/explorations/E0001.md) · [装配与外壳 E0002](governance/explorations/E0002.md) · [脚踏及调长 E0003](governance/explorations/E0003.md) · [双端实现 E0004](governance/explorations/E0004.md) · [机身姿态 E0005](governance/explorations/E0005.md)
