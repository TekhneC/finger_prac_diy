# 项目共识

CrimpQuest 面向攀岩者，目标是可复现的开源 DIY 指力训练计。原型保持 Tindeq Progressor BLE 兼容，测量精度、客户端兼容性和训练连续性分别验收。当前供桥依据 [D0001](decisions/D0001.md)。

Phase 2 以整机减重和缩小体积为目标，按 [D0002](decisions/D0002.md) 推进硬件。iOS 和网页同步使用现有 MVP 与共享回放开发。硬件需求包括脚下支撑、握持高度调节与机身姿态范围。计划选型、实购物料和验证结果分开记录。

能力评估与个人目标共同决定训练计划。iOS 负责训练与复盘，桌面网页负责游戏。两端统一评价训练执行情况，结果汇入个人训练记录，为能力复评、目标调整和计划修订提供依据。游戏反馈服从训练计划，训练质量与乐趣分别评价。按 [D0003](decisions/D0003.md)，项目负责人负责硬件与网页，合作者设计从训练计划到评估方法的完整流程并开发 iOS App。网页首个原型为 [Grip Fishing](decisions/D0007.md)，已按 F80 样例实现一组一条鱼，双端结果待联合验收。当前只用拉力，Phase 2 完成后再研究机身姿态目标与评估。

[Flutter 原型](../flutter_application/lib/main.dart)支持自动和手动模拟拉力，已接入 [iOS BLE 测力](../flutter_application/lib/training/force_input.dart)。iOS 真机验收尚未完成，App 技术选型仍待确定，见 [E0004](explorations/E0004.md)。早期方案中的 250 Hz 以上采样及分阶段排期尚未确认为交付要求。
