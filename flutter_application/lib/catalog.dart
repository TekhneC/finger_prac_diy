part of 'training_app.dart';

enum Project {
  mvc('最大指力测试', 'MVC · 记录峰值', CupertinoIcons.chart_bar_fill),
  rfd('力量发展速率', 'RFD · 前 200 ms', CupertinoIcons.bolt_fill),
  critical('临界力', '拉 7 秒 · 休 3 秒 × 24', CupertinoIcons.flame_fill),
  hold('定力耐力测试', '目标力维持时间', CupertinoIcons.timer),
  live('实时测力', '即时读数与曲线', CupertinoIcons.waveform_path_ecg),
  short('最大力量短拉', '双手交替 · 每手 6 秒', CupertinoIcons.arrow_up_circle_fill),
  f80('力量耐力间歇', '每手 3 组 × 12 次', CupertinoIcons.repeat),
  f60('持续耐力间歇', '每手 2 组 × 24 次', CupertinoIcons.clock_fill),
  light('轻负荷练习', '六段换握 · 每手 20 次', CupertinoIcons.leaf_arrow_circlepath);

  const Project(this.label, this.note, this.icon);
  final String label, note;
  final IconData icon;
}

class Conditions {
  int edge = 20;
  String grip = '四指半扣';
}

// All pushed pages use the same transition and back gesture.
class SessionRoute extends CupertinoPageRoute<void> {
  SessionRoute(Widget page) : super(builder: (_) => _SwipeBack(child: page));
}

class _SwipeBack extends StatefulWidget {
  const _SwipeBack({required this.child});
  final Widget child;
  @override
  State<_SwipeBack> createState() => _SwipeBackState();
}

class _SwipeBackState extends State<_SwipeBack> {
  double distance = 0;
  final elapsed = Stopwatch();

  @override
  Widget build(BuildContext context) => GestureDetector(
    behavior: HitTestBehavior.translucent,
    dragStartBehavior: DragStartBehavior.down,
    onHorizontalDragDown: (_) {
      distance = 0;
      elapsed
        ..reset()
        ..start();
    },
    onHorizontalDragUpdate: (d) => distance += d.delta.dx,
    onHorizontalDragEnd: (_) {
      elapsed.stop();
      if (distance < -72 &&
          elapsed.elapsedMilliseconds < 900 &&
          ModalRoute.isCurrentOf(context) == true) {
        Navigator.of(context).maybePop();
      }
    },
    child: widget.child,
  );
}

class Catalog extends StatelessWidget {
  const Catalog(this.open, {super.key});
  final ValueChanged<Project> open;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final height = ((box.maxHeight - 112) / 7).clamp(51.0, 84.0);
      final dense = box.maxHeight < 510;
      return ListView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        children: [
          for (final (label, items) in const [
            ('评估', [Project.mvc, Project.hold, Project.live]),
            ('训练', [Project.short, Project.f80, Project.f60, Project.light]),
          ]) ...[
            Padding(
              padding: EdgeInsets.fromLTRB(4, dense ? 7 : 15, 4, dense ? 4 : 8),
              child: Text(label, style: heading),
            ),
            DecoratedBox(
              decoration: surface,
              child: Column(
                children: [
                  for (final item in items) ...[
                    if (item != items.first)
                      Container(
                        height: 1,
                        color: line,
                        margin: const EdgeInsets.only(left: 70),
                      ),
                    CupertinoButton(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      onPressed: () => open(item),
                      child: ConstrainedBox(
                        constraints: BoxConstraints(minHeight: height),
                        child: Row(
                          children: [
                            _ProjectMark(item, size: dense ? 36 : 44),
                            const SizedBox(width: 13),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    item.label,
                                    style: const TextStyle(
                                      color: ink,
                                      fontSize: 17,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  SizedBox(height: dense ? 1 : 3),
                                  Text(item.note, style: caption),
                                ],
                              ),
                            ),
                            const Icon(
                              CupertinoIcons.chevron_forward,
                              size: 16,
                              color: Color(0xff91a49e),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      );
    },
  );
}

extension on _TrainingPageState {
  List<Widget> lightSetup() {
    final sides = lightDual ? ['左手', '右手'] : [hand];
    return [
      panel([
        _Summary(Project.light, Project.light.note),
        CupertinoSlidingSegmentedControl<bool>(
          groupValue: lightDual,
          children: const {true: Text('双手交替'), false: Text('单手')},
          onValueChanged: (v) {
            if (v != null) changeLightDual(v);
          },
        ),
        const SizedBox(height: 10),
        CupertinoSlidingSegmentedControl<String>(
          groupValue: hand,
          children: {
            for (final side in ['左手', '右手'])
              side: Text(lightDual ? '$side先练' : side),
          },
          onValueChanged: (v) {
            if (v != null) changeHand(v);
          },
        ),
        const SizedBox(height: 12),
        Text(
          lightDual ? '轻拉 10 秒 · 换手 5 秒 · 每手休息 20 秒' : '轻拉 10 秒 · 休息 20 秒',
          style: caption,
        ),
      ]),
      panel([
        const Row(
          children: [
            Expanded(child: Text('四指半扣最大力', style: heading)),
            _Badge('选填'),
          ],
        ),
        const SizedBox(height: 6),
        Text(
          '参考 ${OneSidedRules.lightReferencePct}% · 提示上限 ${OneSidedRules.lightUpperPct}%，不设下限。留空时按体感轻拉。',
          style: caption,
        ),
        const SizedBox(height: 16),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final side in sides) ...[
              if (side != sides.first) const SizedBox(width: 14),
              Expanded(
                key: ValueKey('light-$side'),
                child: _LightField(
                  side: side,
                  controller: forHand(side),
                  value: baselineFor(side),
                  onChanged: () => editForce(side),
                ),
              ),
            ],
          ],
        ),
      ]),
      panel([
        const Text('换握顺序', style: heading),
        const SizedBox(height: 6),
        const Text('双脚着地，前臂轻微用力。双指动作可减力，无需追线。', style: caption),
        const SizedBox(height: 10),
        for (final (i, stage) in LightPlan.stages.indexed)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 7),
            child: Row(
              children: [
                Text(
                  '0${i + 1}',
                  style: const TextStyle(
                    color: teal,
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(stage.$1, style: const TextStyle(fontSize: 15)),
                ),
                Text('${stage.$2} 次', style: caption),
              ],
            ),
          ),
      ]),
    ];
  }

  Widget demoBody(Project project) {
    final d = demo;
    if (project == Project.light && d == null) {
      return ListView(
        key: const ValueKey("lightSetup"),
        padding: const EdgeInsets.all(16),
        children: lightSetup(),
      );
    }
    final l = d?.light;

    final hold = project == Project.hold;
    final short = project == Project.short;
    final p = d?.short;
    return ListView(
      key: ValueKey(d == null),
      padding: const EdgeInsets.all(16),
      children: [
        if (d == null) ...[
          panel([
            _Summary(project, project.note),
            Text(switch (project) {
              Project.mvc => '固定姿势，逐渐拉到最大。完成测试后自动记录峰值。',
              Project.rfd => '先稳定预拉，再快速发力。比较起力与 200 毫秒后的拉力。',
              Project.critical => '同一只手重复全力拉 24 轮，取最后 3 轮平均力的均值。',
              Project.hold => '达到目标后计时。持续低于目标的 90% 达 2 秒时结束。',
              Project.short => '每手全力发力 6 秒，记录峰值。右手先拉，换手 14 秒后左手开始。同手每 3 分钟一轮，6 轮 × 2 组，组间休息 5 分钟。',
              _ => project.note,
            }, style: const TextStyle(fontSize: 15, height: 1.6, color: muted)),
            const SizedBox(height: 18),
            if (short) ...[
              Text(
                '峰值参考下限 ${OneSidedRules.shortLowerPct}% · 不设上限，无需持续保持',
                style: caption,
              ),
              for (final entry in shortBaselines.entries)
                Text(
                  '${entry.key}下限 ${OneSidedRules.lower(entry.value).toStringAsFixed(1)} N',
                  style: caption,
                ),
              if (shortBaselines.length < 2)
                const Text('无同条件基准的手只记录峰值。', style: caption),
            ],
            if (!short)
              CupertinoSlidingSegmentedControl<String>(
                groupValue: hand,
                children: {'左手': Text('左手'), '右手': Text('右手')},
                onValueChanged: (v) {
                  if (v != null) changeHand(v);
                },
              ),
            if (project == Project.mvc) _MvcBests(marks[hand]),
            if (hold) ...[
              const SizedBox(height: 16),
              const Text('目标拉力（N）'),
              CupertinoTextField(
                decoration: fieldBox,
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 11,
                ),
                controller: baseline,
                keyboardType: TextInputType.number,
                onChanged: (_) => refresh(),
              ),
            ],
          ]),
        ] else ...[
          title(
            paused
                ? '已暂停'
                : d.done
                ? (hardware ? '实测结果' : '模拟结果')
                : d.phase,
          ),
          const SizedBox(height: 16),
          panel([
            Text(
              l == null
                  ? '$hand · $grip · $edge mm'
                  : '${l.resting ? "下一次 · " : ""}${l.side} · ${l.grip} · ${l.rep}/20',
              style: const TextStyle(color: mint),
            ),
            if (l != null)
              Text(l.cue, style: const TextStyle(color: CupertinoColors.white)),
            if (l != null && l.overLimit && !d.done)
              const Text(
                '超过参考上限，请减力',
                style: TextStyle(color: Color(0xffffad84)),
              ),
            if (l?.grip == '三指开放握')
              const Text('食指、中指、无名指', style: TextStyle(color: mint)),
            if (!hardware && l != null && l.reference == null)
              const Text(
                '模拟读数仅演示曲线，不作为目标',
                style: TextStyle(color: mint, fontSize: 13),
              ),
            if (p != null && !d.done) ...[
              Text(
                p.feedback,
                style: const TextStyle(
                  color: mint,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ],
            Text(
              '${d.force.round()} N',
              style: const TextStyle(
                fontSize: 44,
                color: CupertinoColors.white,
                fontWeight: FontWeight.bold,
              ),
            ),
            Text(
              '${(d.n / 10).toStringAsFixed(1)} 秒${hold ? " · 目标 ${d.target.round()} N" : ""}',
              style: const TextStyle(color: mint),
            ),
            SizedBox(
              height: 110,
              child: CustomPaint(
                painter: ForceChart(
                  List.of(d.trace),
                  hold
                      ? d.target
                      : l != null && !l.resting && !d.done
                      ? l.reference ?? 0
                      : 0,
                  limit: d.done
                      ? null
                      : p?.pulling == true
                      ? p!.lowerN
                      : l?.resting == false
                      ? l!.upperN
                      : null,
                ),
              ),
            ),
          ], dark: true),
          if (d.done) ...[
            panel([
              Text(d.result, style: heading),
              const SizedBox(height: 6),
              Text(saveMessage ?? '正在保存…', style: caption),
              if (project == Project.mvc && mvcSummary != null) ...[
                _MvcBests(marks[hand]),
                Row(
                  children: [
                    const Expanded(child: Text('纳入训练基准')),
                    CupertinoSwitch(
                      value: includeTest,
                      onChanged: saving ? null : changeMvcEligibility,
                    ),
                  ],
                ),
                Text(
                  includeTest ? '按近 7 天最高值计算训练目标。' : '仅保留测试纪录，不用于训练目标。',
                  style: caption,
                ),
              ],
            ]),
            if (saveMessage == '保存失败，可重试')
              action('重新保存', saving ? null : () => persist()),
            link('返回列表', () => Navigator.pop(context)),
          ] else ...[
            if (live)
              link('CSV 拉力回放', () async {
                final resume = clock.isRunning;
                clock.stop();
                await Navigator.of(context)
                    .push(SessionRoute(const ReplayPage()));
                if (mounted && resume && !paused) clock.start();
              }),
            if (!live) action(paused ? '继续' : '暂停', togglePause),
            link(live ? "保存本次测力" : "结束并保存", () {
              finishCurrent();
              unawaited(persist());
            }),
          ],
          if (l != null)
            for (final a in l.records.reversed)
              _ResultLine(
                '${a["hand"]} · ${a["grip"]} · 第 ${a["rep"]} 次 · 平均 ${(a["meanN"] as double).round()} N${_limitResult(a)}${a["interrupted"] == true ? " · 中止" : ""}',
              )
          else if (p != null)
            for (final a in p.attempts.reversed)
              _ResultLine(
                '${a["set"]} 组 ${a["round"]} 轮 · ${a["hand"]} · 峰值 ${(a["peakN"] as double).round()} N${_limitResult(a)}',
              ),
        ],
      ],
    );
  }
}

class _MvcBests extends StatelessWidget {
  const _MvcBests(this.records);
  final HandRecords? records;

  @override
  Widget build(BuildContext context) {
    if (records?.history == null) return const SizedBox.shrink();
    Widget best(String label, ForceMark? mark) => Expanded(
      child: Column(
        children: [
          Text(label, style: caption),
          const SizedBox(height: 4),
          Text(
            mark == null ? '—' : '${_forceText(mark.force)} N',
            style: const TextStyle(
              color: teal,
              fontSize: 21,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(top: 18),
      child: Row(
        children: [
          best('近 7 天最佳', records?.week),
          Container(width: 1, height: 34, color: const Color(0xffe2eae6)),
          best('历史最佳', records?.history),
        ],
      ),
    );
  }
}
