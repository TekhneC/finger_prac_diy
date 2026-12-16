import 'interval_protocol.dart';
import 'session_report.dart';
import 'warmup.dart';

int stretchSeconds({required bool interrupted}) =>
    interrupted ? 0 : IntervalProtocol.catalog['stretchSec'] as int;

/// Active time excludes pauses, confirmation dialogs and saving.
Fields trainingFlow(Fields report, Fields options) {
  final task = TrainingTask(report['task']);
  final short = task.id == 'short';
  final plan = options['warmup'] == true && task.id != 'light'
      ? WarmupPlan({
          for (final hand in task.hands)
            hand: short
                ? (options['recentMvcN']?[hand] as num?)?.toDouble()
                : task.mvc[hand]! * task.rules['targetPct'] / 100,
        }, short: short)
      : null;
  final start = plan?.durationMs ?? 0;
  final end = start + (report['elapsedMs'] as int);
  final bool interrupted = options['interrupted'] ?? false;
  final limit = stretchSeconds(interrupted: interrupted) * 1000;
  final int stretch = interrupted ? 0 : options['stretchUsedMs'] ?? limit;
  if (stretch < 0 || stretch > limit) throw const FormatException('拉伸时长无效');
  return {
    'schema': 'cq.flow/1',
    'warmup': [
      if (plan != null)
        for (final step in plan.timeline)
          {
            'hand': step.hand,
            'phase': step.phase.name,
            'rep': step.rep,
            'startMs': step.startMs,
            'endMs': step.endMs,
            'targetN': step.targetN,
          },
    ],
    'mainStartMs': start,
    'mainEndMs': end,
    'endMs': end + stretch,
    'interrupted': interrupted,
    'report': report,
  };
}
