# 训练任务与双端回放

本目录交接四种标准任务、操作序列和验收数据。实验参数版本为 `0.1`。Flutter 和网页各自执行训练逻辑，使用同一份[规则目录](../flutter_application/assets/interval_protocol.json)。更改阈值或时序时递增版本，保留历史报告的参数快照。当前不把旧版报告重新套用新版规则。

## 快速核对

[网页端交接与完整流程协议](TRAINING_FLOW.md) · [热身、主训练、拉伸样例](replays/flows.json)

在已配置 Flutter、Dart 和 Node 的仓库根目录运行以下命令。首次安装依赖先在 `flutter_application` 中运行 `flutter pub get`。

```sh
node shared/check-replays.mjs
```

命令先用 Dart 生成各场报告，再由 Node 验证人工预期和完整 JSON 的逐字段一致性。临时报告在结束时清理。仅验证离线评价模块，不连接 BLE、不运行游戏渲染。另可在 Flutter 工程运行 `flutter test`，在网页工程运行 `npm test`。

- [单次发力样例](replays/interval_v01.json)覆盖阈值边界、非等间隔、掉力重置与无有效样本。
- [整场样例](replays/sessions.json)通过 `id` 选任务，`task` 可覆盖示例条件。默认从 0 ms 到结束每 100 ms 输入 `forceN`，`segments` 按顺序覆盖半开区间，值为 null 表示缺测。`csv` 场景读[实际示例文件](../docs/planning/demo.csv)。`expect` 是整场预期，`checks` 按从零开始的发力序号抽查关键字段。
- App 的「实时测力 → CSV 拉力回放」和「记录 → 数据 → CSV 拉力回放」可打开同一页面。加载示例、粘贴 CSV 或用 iOS 文件选择器导入，播放或拖动查看。选择任务会评价整份录制，与播放进度无关。此处使用下表的标准示例基准，不引用个人 PB，不写入历史。

## 离线核对记录

2026-12-16 运行 `node shared/check-replays.mjs`，四种任务共 15 份整场报告通过预期值检查，Dart 与 JS 报告逐字段一致。

另有 8 份 `cq.flow/1` 阶段回放逐字段一致，覆盖单手、双手、直接开练、短拉缺基准、轻负荷免热身、主动提前结束、异常中断以及跳过拉伸。App 端另见[界面流程测试](../flutter_application/test/training_flow_test.dart)，使用模拟时钟、临时数据库和模拟 BLE 数据包。阶段回放不运行游戏渲染或连接硬件。

| [整场样例](replays/sessions.json) | 两端结果 |
|---|---|
| f80-edges-gap | 225 N 和 255 N 均达标。稳态 8.5 秒中达标 5.5 秒，偏低、偏高、缺测各 1 秒。计时完成，状态为 complete |
| f80-handoff | 第 18.5 秒提示掉力并确认结束本组，完成 1/3 次。第二次发力 2.5 秒，原因为 endSet，整场为 partial |
| f80-perfect-partial | 第 5 秒停止，稳态达标率 100%，计划达成率 3.5/8.5，整场为 partial |
| demo-csv | 按 30 秒样例终点截断，完成两次发力，首次峰值在第 3 秒 |

[网页测试](../web/grip-fishing/tests/session.test.mjs)按 12、30、60、144 fps 模拟推进 demo.csv，每帧收齐经过的样本，保留设备时间戳。四档完整报告均与直接回放一致。此项只覆盖离线回放，游戏实时接入和 BLE 真机联调待验收。

## 输入 cq.task/1

每份任务文件包含 `schema`、`version`、`id`、先手 `first`、双手标记 `dual`、握法 `grip`、边深 `edgeMm` 和以手别为键的 `mvcN`。手别取「右手」或「左手」。示例为 20 mm 四指半扣、右手 300 N、左手 250 N，仅供联调。间歇可覆盖每手组数 `sets`（1–6）和每组次数 `repetitions`（1–24），各参与手必须有正数基准。短拉和轻拉可缺基准，缺失手不判阈值。

| 任务 | 默认动作 | 判定 |
|---|---|---|
| [short](tasks/short.json) | 右手先，每手 6 秒。左手晚 20 秒起拉。同手起点间隔 180 秒，每组 6 轮，两组之间从左手结束起休 300 秒 | 看峰值是否达到 85%，无上限，不缩短发力 |
| [F80](tasks/F80.json) | 每手 3 组，每组 12 次，拉 10 秒休 6 秒，同手组间 480 秒 | 75%–85%，目标 80%。起力期后连续低于 70% 满 1 秒提醒，用户决定是否结束本组 |
| [F60](tasks/F60.json) | 每手 2 组，每组 24 次，拉 10 秒休 6 秒，同手组间 360 秒 | 55%–65%，目标 60%，不触发掉力结束 |
| [light](tasks/light.json) | 逐次交替，拉 10 秒、换手 5 秒。单手改为休息 20 秒。按目录 stages 顺序执行六段，每手 20 次 | 使用该手四指半扣的 40% 作参考，严格超过 50% 才累计超限时长，无下限 |

发力窗口左闭右开，最后一次后无额外休息。间歇逐组换手，等待时长取换手 15 秒与下一手剩余恢复时间的较大值。F60 双手每轮结束单独处理，取先手剩余恢复时间和 60 秒的较大值作为双手休息，仅能跳过补足部分，休息后直接发力。见[训练规则](../docs/APP_TRAINING_FEATURES.md)。

## 回放接口

- [Dart](../flutter_application/lib/training/session_report.dart) 的 `TrainingTask(task).schedule(actions)`、`replay(readings, actions: actions, stopMs: end)` 与 [JavaScript](../web/grip-fishing/src/session.js) 的 `timeline(task, actions)`、`replay(task, samples, {actions, stopMs})` 对应。时间轴返回发力窗口，窗口间为空档，不产生目标力。JS 的 `replayCsv(task, text, actions)` 按录制终点截断。网页模块可独立调用，钓鱼演示仍采用原计分规则。
- 评价输入为严格递增的会话毫秒和牛顿对，暂停时间从时钟中扣除。正常边界先切阶段。操作按时间顺序给出，例如 `[{"type":"endSet","atMs":18500}]`。手动结束先收该时刻的样本，再结算。`endSet` 只能用于间歇发力中，`skipRest` 只能用于可跳过的双手休息，非法操作报错。`stopMs` 结束整场，若未传入则按计划走到终点。
- CSV 为 UTF-8，表头 `t_us,force_kg`，至少两个严格递增的非负整数微秒时间戳，保留负拉力。首样本归零，kgf 乘 9.80665 得 N。评价时相对时间向下取整到毫秒，同毫秒取首样本，录制终点向上取整。原始预览保留微秒。CSV 和蓝牙输入（`source: ble`）使用 250 ms 缺口阈值，模拟序列使用 500 ms。App 实测中断时保存已采集部分，回放同一段时使用报告中的结束时间和操作列表。超过阈值的区间不累计有效时间，掉力计时重置。原始自由测力示例有 6186 点，首次峰值 8 kgf 在 3 秒，缺口为 14995313–16003125 µs。

## 输出 cq.report/1

整场报告保留解析后的 `task.rules`、数据来源 `task.source`、操作 `actions`、实际结束毫秒 `elapsedMs` 和逐次 `pulls`。Flutter 的四种模拟训练写入本地记录的 `report`，可从历史复制 JSON。原有记录不重算。

- `plannedPulls`、`completedPulls` 是计划和完整计时的发力次数。全部按时完成为 `complete`，否则为 `partial`。完成状态不代表力量达标或数据完整。
- `plannedMs` 与 `actualMs` 只统计发力阶段，均含起力期。`durationRatio` 为实际时长除以计划时长。
- 两项间歇每次前 1500 ms 仍计峰值和算术平均力，不计稳态评价。时间按相邻样本的左端值归类，尾样本在缺口阈值内可延续至结束。上下边界均达标。`inBandMs`、`belowMs`、`aboveMs` 分别为达标、偏低和偏高时间，`missingMs` 为实际评价窗口内的缺测时间。未执行的计划部分单独影响计划达成率。
- `inBandRatio` 为达标时间除以有数据的稳态时间，分母为零时为 null。`planRatio` 为达标时间除以计划稳态时间，分母扣除每次起力期，避免完美执行也无法达到 100%。例如单次 10 秒只拉 5 秒且稳态全达标，三项比率依次为时长 50%、稳态 100%、计划 3.5/8.5。
- 每次保留 `hand, grip, set, rep, startMs, durationMs, peakN, peakAtMs, meanN, reason`。组次从 1 开始，原因取 `complete`、`endSet` 或 `stop`。无样本时均值和峰值为空。间歇另存目标、上下限、掉力线、首次提醒的会话时间及上述分段时长。短拉有基准时存 `lowerN, met`，轻拉有基准时存 `referenceN, upperN, aboveMs`。
