# CrimpQuest 项目状态

更新于 2026-12-16 · Phase 2 硬件与使用 MVP 的 iOS、网页方案并行推进。[Grip Fishing v0.6](web/grip-fishing/README.md) 已可离线试玩；Flutter 已实现四种任务、共享评价逻辑、记录复盘和 iOS BLE 测力接入。[双端离线核对](shared/README.md#离线核对记录)通过，Dart 与网页 JS 的 15 份正式报告及 8 份[训练阶段回放](shared/TRAINING_FLOW.md)逐字段一致。游戏接入和真机 BLE 验收待完成。当前只使用拉力，Phase 2 完成后再研究 IMU 目标与评估。见[分工与计划 D0003](governance/decisions/D0003.md)。

| 工作线 | 已有证据 | 下一步 |
|---|---|---|
| 原型 | 一套 ESP32 30Pin + CS1237 + S 型传感器已出数；固件协议已接入 iOS BLE 适配层，支持扫描选择、通知解析、去皮命令、实时输入及断连/超时中断保存 | 尚无完整真机验收记录。按原验收目标检查 5 kg、10 kg 相对误差绝对值 ≤ 1%、静置零漂 < 0.05 kg；测接收率、延迟、长时间采集及恢复，并分别验收 Tindeq、Frez |
| Phase 2 硬件 · 项目负责人 | [会议方案 D0002](governance/decisions/D0002.md) 计划采用 XIAO nRF52840 Sense、CS1237 无排针模块、可充电锂电池、小型 S 型拉力传感器和 PCB，配合 3D 打印外壳、电池分隔板与螺钉；已有[三维拆解草案](hardware/Phase2/view.html) | 按 [E0002](governance/explorations/E0002.md) 复核接口、偏载和装配空间，再推进试装；记录尺寸、质量、续航、装壳前后读数与 BLE 连续性 |
| 网页 · 项目负责人 | [网页原型 D0007](governance/decisions/D0007.md) 已有第一人称 3D 遛鱼、模拟控力、CSV 回放和模拟蓝牙流程，并可离线试玩；MVP 可连接 Tindeq Progressor 软件 | 浏览器直连真机及端到端延迟、断连恢复待实测；将 F80 等共享任务接入游戏并与 iOS 核对原始训练指标，见 [E0004](governance/explorations/E0004.md) |
| 训练设计 · 合作者 | [四种训练规则](docs/APP_TRAINING_FEATURES.md)已整理；[F80 微观任务](docs/TRAINING_TASK_AND_IOS.md#f80)及共享回放样例含输入和预期结果，Dart 与网页 JS 已有离线评价实现 | 已核对目标带边界、缺测、提前结束和完成状态。下一步确定首项能力基线、周期目标及复评纳入规则 |
| iOS · 合作者 | [Flutter 原型](flutter_application/lib/main.dart)支持自动模拟、手动模拟和 BLE 输入。[训练设置](docs/APP_TRAINING_FEATURES.md)支持分手调整间歇目标力、默认热身与跳过、训练后拉伸。可[复盘、导出和清空本机数据](docs/APP_STORAGE.md)，已加入[导航转场](flutter_application/test/navigation_transition_test.dart)和[测力输入](flutter_application/test/device_input_test.dart)回归测试 | 在 iPhone 上复验转场与音量键控力。使用 MVP 验证去皮、采样率、延迟、断连恢复和长时间采集，再与网页交换真机录制。技术选型见 [E0004](governance/explorations/E0004.md) |
| 训练附件 | [扁带和指力块已购并试拉](governance/decisions/D0002.md) | 验证脚踏、握持高度调节与承载可靠性 |

**复现注意**　按 [README 接线表](README.md#复现原型)和 [D0001](governance/decisions/D0001.md) 单独供桥。旧图 `breadboard_wiring.svg` 中的 a4 → a11 接法已停用。已有读数和 BLE 软件接入；精度、零漂、接收性能及连续训练仍待实测验收。

## 项目入口

- [开发优先级](governance/development_priorities.md) · [项目共识](governance/project_consensus.md) · [决策索引](governance/decision_index.md)
- [固件](firmware/climbing_dyno_mvp/climbing_dyno_mvp.ino) · [原型实购表](BOM.md) · [原验收标准](PROJECT_PROPOSAL.md)第三章第 3 节。早期方案与 BOM 后文的 C3 SuperMini / ADS1220 描述不代表现有实物。
- [内置供电 E0001](governance/explorations/E0001.md) · [装配与外壳 E0002](governance/explorations/E0002.md) · [脚踏及调长 E0003](governance/explorations/E0003.md) · [双端实现 E0004](governance/explorations/E0004.md) · [机身姿态 E0005](governance/explorations/E0005.md)
