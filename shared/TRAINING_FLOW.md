# 网页接入交接 · cq.flow/1

2026-12-16 · 适用于最大力量短拉、F80、F60 和轻负荷六段换握。网页可调用[阶段模块](../web/grip-fishing/src/flow.js)和[正式评价模块](../web/grip-fishing/src/session.js)。当前 Grip Fishing 试玩仍用演示规则。

## 一次训练如何接入

1. 读取 [cq.task/1](README.md) 任务和[共享参数](../flutter_application/assets/interval_protocol.json)。用户选择热身后调用 `warmupTimeline(task, options)`。逐手显示准备、试线、卸力、恢复。热身不收线计分。轻负荷练习始终返回空列表。
2. 用户确认开始正式训练后，清空热身缓冲，重置相对时钟。只把正式样本交给 `replay`，按正式发力窗口安排咬钩和收线。休息与换手期间停止计分。鱼的动作、奖励和渲染帧率不改变目标和时间。
3. 整场结束后先保存一次正式报告，再显示返航和可跳过的拉伸倒计时。手动结束整场或末组也安排拉伸。只结束本组且仍有后续组时继续主训练。设备异常中断保留已采部分、停止提示，跳过拉伸。退出热身不创建训练报告。
4. 调用 `trainingFlow(report, options)` 取得阶段时间轴。游戏得分另外保存。断开设备、暂停拉伸或提前离开拉伸页均不重算成绩或 PB。

## 时间与数据

- 输入 `warmup` 默认 false，true 表示完成了整套热身。中途退出再直接开练视为新流程。短拉用 `recentMvcN` 按手传入同条件近 7 天可用基准，缺少时目标为 null，仍提示节奏。间歇用各手正式目标乘热身档位比例。
- 输入 `interrupted` 默认 false。异常中断时传 true 并按实际截止时刻生成报告。仅凭 `partial` 无法区分主动停止与异常中断。`stretchUsedMs` 传实际计时毫秒，立即跳过传 0，省略按完整时长演算。异常中断固定为 0。
- 输出 `schema` 为 `cq.flow/1`。全程使用活动毫秒，扣除暂停、保存和等待确认的时间。`warmup` 数组逐段保存 hand、phase、rep、startMs、endMs、targetN。phase 为 prepare、pull、rest、recover，准备段 rep 为 0。只有 pull 可能有牛顿目标。
- `mainStartMs` 是热身结束点，直接开始为 0。`mainEndMs = mainStartMs + report.elapsedMs`，至 `endMs` 为实际拉伸时间。阶段采用左闭右开。嵌套的 `report` 沿用 cq.report/1，正式时间从 0 开始，保留原手动停止时刻收样规则。CSV、stopMs、actions 和掉力提醒均使用正式时间。完整流程对象用于离线核对，当前 App 本地保存的仍是正式报告。

## 最小示例

以下代码可在 web/grip-fishing 目录的 Node ES 模块中运行。F80 右手基准 300 N，主动停止后拉伸 3 秒即跳过。

```js
import {readFileSync} from 'node:fs';
import {trainingFlow, warmupTimeline} from './src/flow.js';
import {replay} from './src/session.js';

const task = JSON.parse(readFileSync('../../shared/tasks/F80.json', 'utf8'));
Object.assign(task, {dual:false, sets:1, repetitions:1});
const options = {warmup:true, stretchUsedMs:3000};
const steps = warmupTimeline(task, options);
const samples = Array.from({length:51}, (_, i) => [100*i, 240]);
const report = replay(task, samples, {stopMs:5000});
const flow = trainingFlow(report, options);
// steps[1].targetN = 72，正式区间 180000–185000，endMs = 188000。
// report.status = partial，稳态达标 3500 ms。
```

## 复核

在仓库根目录运行 `node shared/check-replays.mjs`。[阶段样例](replays/flows.json)的 session 引用[正式场次](replays/sessions.json)的 name，expect 依次是热身、主训练和拉伸的活动毫秒。先核对 flow-f80 和 flow-f80-direct，两者正式报告应一致。再核对异常中断、提前跳过、短拉单手缺基准及混合训练。调整配置后同步复核预期时间与档位。
