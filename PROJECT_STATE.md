# CrimpQuest 项目状态

更新于 2026-12-18 · [Grip Fishing Demo v1.0](web/grip-fishing/README.md) 已接入 F80，支持一组一条鱼和整轮结算。Flutter 已接入 iOS BLE 测力和训练复盘，[Dart 离线核对](shared/README.md#离线核对记录)覆盖 15 份正式报告及 8 份[训练阶段回放](shared/TRAINING_FLOW.md)。双端复核与 iOS 真机验收仍待完成。ESP32 MVP 已完成桌面 Chrome 短时联调，[Phase 2 R02](hardware/Phase2/r02/README.md) 进入结构评审。当前只使用拉力和时间，Phase 2 完成后再研究 IMU。分工见 [D0003](governance/decisions/D0003.md)。

| 工作线 | 已有证据 | 下一步 |
|---|---|---|
| ESP32 原型 | ESP32 30Pin、CS1237 与 S 型传感器已在 App 和网页出数。[供桥修复](docs/DEBUG_LOG_2026-12-06.md)后，固件增加自适应分包与拥塞控制。手机 Tindeq App 可连接 | 校准、记录零漂，补测 10 分钟连续采集、去皮、断连恢复与 Frez 兼容性，保存首份真机回放 |
| Phase 2 硬件 · 项目负责人 | [R02 中轴分仓](hardware/Phase2/r02/README.md) 将测力芯居中，前置电路板、后置电池。交互模型支持拆装、走线、受力轴、主锁及单件尺寸对比，可导出[整机三视图](hardware/Phase2/r02/R02-assembly.svg)。38 mm 基准和 36 mm 减薄方案均为候选 | 测力芯 300 g 与占位尺寸不匹配。按 [E0002](governance/explorations/E0002.md) 核实型号、尺寸、称量范围和接触点，先做非承载试装 |
| 网页 · 项目负责人 | [Demo v1.0](web/grip-fishing/README.md) 支持计划内 F80 与纯玩，次间休息保留同一条鱼，按手别计时。整轮展示全部渔获、总重与拉力评价，支持 CSV 和 JSON 导出。新增鱼体差异、随机天气和雨声 | 真机复测长任务、断连恢复与视听提示。用[独立探针](web/grip-fishing/tools/ble-probe.html)区分传输间隔与渲染卡顿 |
| 训练设计 · 合作者 | [四种训练规则](docs/APP_TRAINING_FEATURES.md)已整理。[F80 微观任务](docs/TRAINING_TASK_AND_IOS.md#f80)及共享回放样例含输入和预期结果，Dart 已实现离线评价 | 已核对目标带边界、缺测、提前结束和完成状态。下一步确定首项能力基线、周期目标及复评纳入规则 |
| 双端核对 | 网页通过 [F80 合成样例](web/grip-fishing/tests/F80-300N.csv)回放，结果符合 [Flutter 样例预期](docs/TRAINING_TASK_AND_IOS.md#f80)。18.5 秒确认提前结束后保留两条记录，完整完成 1 次，均值分别为 240 N、200 N | 按 [E0004](governance/explorations/E0004.md) 对照实际导出结果，补测非等间隔输入、信号中断和末组提前结束 |
| iOS · 合作者 | [Flutter 原型](flutter_application/lib/main.dart)支持自动模拟、手动模拟与 BLE 输入，覆盖[测力测试](docs/APP_TEST_FEATURES.md)和[四种训练](docs/APP_TRAINING_FEATURES.md)。可按左右手分别设置间歇目标力。专项热身可关闭或跳过，训练后提供拉伸计时。支持[记录复盘、PB、CSV 导出和二次确认清空本机数据](docs/APP_STORAGE.md)。已加入[导航转场](flutter_application/test/navigation_transition_test.dart)和[测力输入](flutter_application/test/device_input_test.dart)回归测试 | 在 iPhone 上复验转场与音量键控力。轮用 MVP 验证去皮判据、采样率、延迟、断连恢复和长时间采集，再与网页交换真机录制并复核报告。技术选型见 [E0004](governance/explorations/E0004.md) |
| 训练附件 | [扁带和指力块已购并试拉](governance/decisions/D0002.md)，现用 [Purcell Prusik（可调普鲁士绳环）](governance/explorations/E0003.md) 调节握持高度 | 验证脚踏稳定性、调节范围、绳环滑移及整套连接的承载可靠性 |

## ESP32 与桌面 Chrome 联调

[固件](firmware/climbing_dyno_mvp/climbing_dyno_mvp.ino)默认每包 6 个样本，按协商 MTU 调整，MTU 为 23 时回退到 2 个样本。固件请求 15–30 ms 连接间隔和数据长度扩展（DLE），配合 128 个样本的有界缓冲与拥塞检测，缓解 Bluedroid 发送拥塞导致的丢包。

2026-12-17 的一次纯 Tindeq 模式测试持续 257.6 秒，实测 204.89 Hz，未观察到丢包或异常暂停。相邻包首尾样本的设备时间差最大为 4.90 ms，相对排队延迟 P50 为 18.6 ms，网页帧间隔 P95 为 8.7 ms。后两项均不能代表从施力到视听反馈的端到端延迟。

**复现注意**　按 [README 接线表](README.md#复现原型)和 [D0001](governance/decisions/D0001.md) 单独供桥。旧图 `breadboard_wiring.svg` 中的 a4 → a11 接法已停用。原型已出数，精度与连续训练仍待验证。

## 项目入口

- [开发优先级](governance/development_priorities.md) · [项目共识](governance/project_consensus.md) · [决策索引](governance/decision_index.md)
- [固件](firmware/climbing_dyno_mvp/climbing_dyno_mvp.ino) · [原型实购表](BOM.md) · [原验收标准](PROJECT_PROPOSAL.md)第三章第 3 节。早期方案与 BOM 后文的 C3 SuperMini / ADS1220 描述不代表现有实物。
- [内置供电 E0001](governance/explorations/E0001.md) · [装配与外壳 E0002](governance/explorations/E0002.md) · [脚踏及调长 E0003](governance/explorations/E0003.md) · [双端实现 E0004](governance/explorations/E0004.md) · [机身姿态 E0005](governance/explorations/E0005.md)
