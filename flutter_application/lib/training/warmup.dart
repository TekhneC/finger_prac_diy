import 'interval_protocol.dart';

enum WarmupPhase { prepare, pull, rest, recover }

class WarmupStep {
  const WarmupStep(
    this.hand,
    this.phase,
    this.startMs,
    this.endMs,
    this.rep,
    this.percent,
    this.targetN,
  );
  final String hand;
  final WarmupPhase phase;
  final int startMs, endMs, rep;
  final num? percent;
  final double? targetN;
}

class WarmupPlan {
  WarmupPlan(Map<String, double?> references, {required this.short}) {
    final config = IntervalProtocol.catalog['warmup'];
    final List steps = config['steps'];
    if (references.isEmpty || steps.isEmpty) {
      throw const FormatException('热身缺少手别或步骤');
    }
    count = steps.length;
    for (final entry in references.entries) {
      void add(WarmupPhase phase, int seconds, int rep, [num? pct]) {
        if (seconds < 0 || (phase == WarmupPhase.pull && seconds == 0)) {
          throw const FormatException('热身时长无效');
        }
        if (seconds == 0) return;
        final start = durationMs;
        final target = entry.value;
        timeline.add(
          WarmupStep(
            entry.key,
            phase,
            start,
            start + seconds * 1000,
            rep,
            pct,
            target == null || pct == null ? null : target * pct / 100,
          ),
        );
      }

      add(WarmupPhase.prepare, config['prepareSec'], 0);
      num previous = 0;
      for (final (i, step) in steps.indexed) {
        final num pct = step[short ? 'shortMvcPct' : 'targetPct'];
        if (pct <= 0 || pct < previous || pct > 100 || (short && pct == 100)) {
          throw const FormatException('热身力度应逐步增加，短拉不得达到最大力');
        }
        previous = pct;
        add(WarmupPhase.pull, step['pullSec'], i + 1, pct);
        add(
          i + 1 == count ? WarmupPhase.recover : WarmupPhase.rest,
          step['restSec'],
          i + 1,
        );
      }
    }
  }

  final bool short;
  late final int count;
  final timeline = <WarmupStep>[];
  int get durationMs => timeline.isEmpty ? 0 : timeline.last.endMs;
  String get durationLabel => durationMs % 60000 == 0
      ? '${durationMs ~/ 60000} 分钟'
      : '${durationMs ~/ 1000} 秒';
}
