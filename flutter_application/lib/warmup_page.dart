part of 'training_app.dart';

class _WarmupPage extends StatefulWidget {
  const _WarmupPage(this.plan, this.input, this.condition);
  final WarmupPlan plan;
  final ForceInput? input;
  final String condition;

  @override
  State<_WarmupPage> createState() => _WarmupPageState();
}

class _WarmupPageState extends State<_WarmupPage> with WidgetsBindingObserver {
  final clock = WidgetsBinding.instance.samplingClock.stopwatch();
  final device = DeviceSession();
  StreamSubscription<ForcePoint>? subscription;
  late final Timer timer;
  String? paused;
  int index = 0;
  double? reading;
  double manualN = 0;
  bool get manual => widget.input == null && _manualEnabled.value;
  bool get done => index == widget.plan.timeline.length;
  int get ms => widget.input == null ? clock.elapsedMilliseconds : device.ms;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    clock.start();
    widget.input?.addListener(connectionChanged);
    subscription = widget.input?.readings.listen((point) {
      if (paused != null || done) return;
      if (!device.accept(point)) {
        pause('采样中断，请卸力');
        return;
      }
      reading = point.$2;
    });
    timer = Timer.periodic(const Duration(milliseconds: 100), (_) {
      if (paused != null || done) return;
      final steps = widget.plan.timeline;
      final old = index;
      while (!done && ms >= steps[index].endMs) {
        index++;
      }
      if (index != old) {
        HapticFeedback.mediumImpact();
        if (done) clock.stop();
      }
      setState(() {});
    });
  }

  void connectionChanged() {
    if (!widget.input!.connected && !done) {
      pause('设备已断开，请返回设置重新连接');
    } else if (paused != null || done) {
      setState(() {});
    }
  }

  void pause(String reason) {
    clock.stop();
    device.pause();
    reading = null;
    setState(() => paused = reason);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed && paused == null && !done) {
      pause('热身已暂停');
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.input?.removeListener(connectionChanged);
    subscription?.cancel();
    timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    final step = plan.timeline[done ? index - 1 : index];
    final target = step.targetN;
    final next = plan.timeline.skip(index + 1).firstOrNull;
    final ready = widget.input?.ready ?? true;
    final pulling = step.phase == WarmupPhase.pull;
    final force = widget.input != null
        ? reading
        : manual
        ? manualN
        : pulling
        ? target == null
              ? null
              : target * ((ms - step.startMs) / 1000).clamp(0.0, 1.0)
        : 0.0;
    final high = force != null && target != null && force > target;
    final cue = switch (step.phase) {
      WarmupPhase.prepare => '手指开合，活动手腕',
      WarmupPhase.pull => high ? '超过目标，请减力' : '平稳加力',
      WarmupPhase.rest => '卸力休息',
      WarmupPhase.recover => '放松，确认手指无不适',
    };
    final remaining = ((step.endMs - ms) / 1000).ceil();
    return CupertinoPageScaffold(
      backgroundColor: mist,
      navigationBar: CupertinoNavigationBar(
        middle: const Text('专项热身'),
        trailing: _Badge(
          manual
              ? '手动模拟'
              : widget.input == null
              ? '模拟拉力'
              : '蓝牙实测',
        ),
      ),
      child: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(18),
          children: [
            Text(widget.condition, style: heading),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                color: ink,
                borderRadius: BorderRadius.circular(24),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    done
                        ? '热身完成'
                        : '${step.hand} · ${step.rep == 0 ? "准备" : "第 ${step.rep} / ${plan.count} 次"}',
                    style: const TextStyle(color: mint, fontSize: 17),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    done ? '确认无不适后开始训练' : paused ?? cue,
                    style: TextStyle(
                      color: high ? const Color(0xffffbc92) : paper,
                      fontSize: 23,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  if (!done) ...[
                    Text(
                      '$remaining 秒',
                      style: const TextStyle(
                        color: paper,
                        fontSize: 54,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: Container(
                        color: teal,
                        alignment: Alignment.centerLeft,
                        child: FractionallySizedBox(
                          widthFactor:
                              ((step.endMs - ms) / (step.endMs - step.startMs))
                                  .clamp(0.0, 1.0),
                          child: Container(height: 6, color: mint),
                        ),
                      ),
                    ),
                    const SizedBox(height: 20),
                    if (paused == null) ...[
                      Text(
                        '当前 ${force?.toStringAsFixed(1) ?? "—"} N',
                        style: const TextStyle(color: paper, fontSize: 25),
                      ),
                      Text(
                        !pulling
                            ? '保持放松'
                            : target == null
                            ? '无同条件基准，按节奏轻拉，不做最大拉'
                            : '目标 ${target.toStringAsFixed(1)} N · ${plan.short ? "MVC" : "正式目标"} 的 ${step.percent}%',
                        style: const TextStyle(color: mint, fontSize: 16),
                      ),
                    ],
                  ],
                ],
              ),
            ),
            const SizedBox(height: 16),
            if (manual && !done && paused == null)
              _ManualForceBar(manualN, (n) => setState(() => manualN = n)),
            if (next != null)
              Text(
                '下一步 · ${next.hand} ${switch (next.phase) {
                  WarmupPhase.prepare => "准备",
                  WarmupPhase.pull => "拉力",
                  WarmupPhase.rest => "休息",
                  WarmupPhase.recover => "放松",
                }} ${(next.endMs - next.startMs) ~/ 1000} 秒${next.targetN == null ? "" : " · ${next.targetN!.toStringAsFixed(1)} N"}',
                style: heading,
              ),
            const SizedBox(height: 12),
            const Text('热身不计入训练成绩和 PB。如有疼痛或麻木，请停止。', style: caption),
            const SizedBox(height: 20),
            if (!ready && (paused != null || done))
              Text(widget.input!.status, style: caption),
            CupertinoButton.filled(
              onPressed: done
                  ? ready
                        ? () => Navigator.pop(context, true)
                        : null
                  : paused == null
                  ? () => pause('热身已暂停，请卸力')
                  : ready
                  ? () {
                      clock.start();
                      setState(() => paused = null);
                    }
                  : null,
              child: Text(
                done
                    ? '开始正式训练'
                    : paused == null
                    ? '暂停热身'
                    : '继续热身',
              ),
            ),
            if (!done) ...[
              CupertinoButton(
                onPressed: ready ? () => Navigator.pop(context, true) : null,
                child: Text(ready ? '跳过热身，开始正式训练' : '卸力稳定后可跳过热身'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
