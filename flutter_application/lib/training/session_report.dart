import 'dart:math' as math;

import 'interval_protocol.dart';
import 'interval_task.dart';
import 'light.dart';

typedef Fields = Map<String, dynamic>;
typedef Reading = (int, double); // active session ms, newtons

/// A task instance references one version of the shared catalog. The resolved
/// settings travel with the report, including the baseline for each hand.
class TrainingTask {
  TrainingTask(Fields task) {
    final c = IntervalProtocol.catalog;
    id = task['id'];
    source = task['source'] ?? 'simulated';
    if (source != 'ble' && source != 'csv' && source != 'simulated') {
      throw const FormatException('未知数据来源');
    }
    if (task['schema'] != c['schema'] ||
        task['version'] != c['version'] ||
        !['short', 'light', 'F80', 'F60'].contains(id)) {
      throw const FormatException('任务版本或类型不匹配');
    }
    final Fields defaults = c[id];
    first = task['first'] ?? defaults['first'];
    dual = task['dual'] ?? defaults['dual'];
    grip = task['grip'];
    edge = task['edgeMm'];
    if (!['左手', '右手'].contains(first) ||
        grip.isEmpty ||
        edge <= 0 ||
        (id == 'short' && (!dual || first != '右手')) ||
        (id == 'light' && grip != '四指半扣')) {
      throw const FormatException('训练条件错误');
    }
    final values = task['mvcN'] as Map;
    for (final hand in hands) {
      final n = values[hand];
      if (n == null && !interval) continue;
      if (n is! num || !n.isFinite || n <= 0) {
        throw FormatException('$hand 缺少有效基准');
      }
      mvc[hand] = n.toDouble();
    }
    sets = interval ? task['sets'] ?? defaults['sets'] : defaults['sets'] ?? 1;
    reps = interval
        ? task['repetitions'] ?? defaults['repetitions']
        : defaults['repetitions'] ?? LightPlan.reps;
    if (sets < 1 || sets > 6 || reps < 1 || reps > 24) {
      throw const FormatException('组次超出范围');
    }
    pullMs = defaults['pullMs'];
    rules = {
      ...defaults,
      'first': first,
      'dual': dual,
      'sets': sets,
      'repetitions': reps,
      'maxGapMs': source != 'simulated'
          ? (c['csvGapUs'] as int) ~/ 1000
          : c['maxGapMs'],
    };
  }
  late final String id, first, grip, source;
  late final bool dual;
  late final int edge, sets, reps, pullMs;
  late final Fields rules;
  final mvc = <String, double>{};
  bool get interval => id == 'F80' || id == 'F60';
  List<String> get hands => [first, if (dual) first == '右手' ? '左手' : '右手'];
  int get count => sets * reps * hands.length;
  Fields get snapshot => {
    'schema': 'cq.task/1',
    'source': source,
    'version': IntervalProtocol.f80.version,
    'id': id,
    'grip': grip,
    'edgeMm': edge,
    'mvcN': mvc,
    'first': first,
    'dual': dual,
    'sets': sets,
    'repetitions': reps,
    'rules': rules,
  };

  // Drive the same state machine used by the app, including recovery deadlines.
  List<Fields> schedule(List<Fields> actions) {
    if (interval) {
      final s = IntervalSession(
        IntervalTask(
          hand: first,
          grip: grip,
          edgeMm: edge,
          maximumN: mvc[first]!,
          otherMaximumN: dual ? mvc[hands.last] : null,
          intensity: id == 'F80' ? .8 : .6,
          sets: sets,
          repetitions: reps,
        ),
      );
      for (final action in actions) {
        final int at = action['atMs'];
        if (at < s.now) throw const FormatException('操作时间逆序');
        s.advance(at);
        if (action['type'] == 'endSet' && s.phase == TrainingPhase.pull) {
          s.endSet();
        } else if (action['type'] == 'skipRest' && s.canSkipSharedRest) {
          s.skipSharedRest();
        } else {
          throw FormatException('该阶段无法执行 $action');
        }
      }
      while (s.phase != TrainingPhase.finished) {
        s.advance(s.phaseStart + s.duration);
      }
      return [
        for (final p in s.pulls)
          {
            for (final k in ['set', 'rep', 'hand', 'startMs', 'durationMs'])
              k: p[k],
            'grip': grip,
            'reason': p['reason'] == '完成' ? 'complete' : 'endSet',
          },
      ];
    }
    if (actions.isNotEmpty) throw const FormatException('该任务不支持组操作');
    final rows = <Fields>[];
    int start = 0;
    for (int set = 1; set <= sets; set++) {
      for (int rep = 1; rep <= reps; rep++) {
        for (final hand in hands) {
          final isShort = id == 'short';
          final offset = isShort && hand != first
              ? rules['leftOffsetMs'] as int
              : 0;
          rows.add({
            'startMs': start + offset,
            'durationMs': pullMs,
            'hand': hand,
            'set': set,
            'rep': rep,
            'grip': isShort ? grip : LightPlan.gripAt(rep),
            'reason': 'complete',
          });
          if (!isShort) {
            start += pullMs + (rules[dual ? 'switchMs' : 'restMs'] as int);
          }
        }
        if (id == 'short') {
          start += rep == reps
              ? (rules['leftOffsetMs'] as int) +
                    pullMs +
                    (rules['setRestMs'] as int)
              : rules['periodMs'] as int;
        }
      }
    }
    return rows;
  }

  Fields replay(
    Iterable<Reading> samples, {
    List<Fields> actions = const [],
    int? stopMs,
  }) {
    if (stopMs != null &&
        (stopMs < 0 || actions.any((a) => a['atMs'] > stopMs))) {
      throw const FormatException('结束时间错误');
    }
    final plan = schedule(actions);
    final int end = plan.last['startMs'] + plan.last['durationMs'];
    final until = math.min(end, stopMs ?? end);
    final pulls = <Fields>[];
    final it = samples.iterator;
    bool more = it.moveNext();
    int previous = -1;
    void next() {
      previous = it.current.$1;
      more = it.moveNext();
      if (more && it.current.$1 <= previous) {
        throw const FormatException('采样时间必须递增');
      }
    }

    for (final row in plan) {
      final int start = row['startMs'];
      if (start >= until && row['reason'] != 'endSet') break;
      if (start > until) break;
      final int boundary = start + row['durationMs'] as int;
      if (boundary > until) {
        row['durationMs'] = until - start;
        row['reason'] = 'stop';
      }
      final limit = math.min(until, boundary);
      while (more && it.current.$1 < start) {
        next();
      }
      final points = <Reading>[];
      while (more &&
          (it.current.$1 < limit ||
              (row['reason'] != 'complete' && it.current.$1 == limit))) {
        if (!it.current.$2.isFinite) throw const FormatException('无效拉力');
        points.add(it.current);
        next();
      }
      pulls.add({...row, ..._metrics(row['hand'], start, limit, points)});
      if (limit == until) break;
    }
    return report(pulls, until, actions);
  }

  Fields _metrics(String hand, int start, int end, List<Reading> points) {
    final base = mvc[hand];
    final values = points.map((e) => e.$2);
    final peak = values.isEmpty ? null : values.reduce(math.max);
    final result = <String, dynamic>{
      'peakN': peak,
      'peakAtMs': peak == null
          ? null
          : points.firstWhere((p) => p.$2 == peak).$1,
      'meanN': values.isEmpty
          ? null
          : values.reduce((a, b) => a + b) / values.length,
    };
    if (interval) {
      final protocol = id == 'F80'
          ? IntervalProtocol.f80
          : IntervalProtocol.f60;
      final band = protocol.band(base!);
      final evaluation = PullEvaluation(gapMs: rules['maxGapMs']);
      for (final (t, f) in points) {
        evaluation.sample(t, f, start, protocol, band);
      }
      return {
        ...result,
        'targetN': band.target,
        'floorN': band.floor,
        ...evaluation.finish(end, start, protocol, band),
      };
    }
    final upper = base == null ? null : OneSidedRules.upper(base);
    int valid = 0, above = 0;
    for (int i = 0; i < points.length; i++) {
      final dt =
          (i + 1 < points.length ? points[i + 1].$1 : end) - points[i].$1;
      if (dt > rules['maxGapMs']) continue;
      valid += dt;
      if (upper != null && points[i].$2 > upper) above += dt;
    }
    result['missingMs'] = end - start - valid;
    if (base != null) {
      if (id == 'short') {
        final lower = OneSidedRules.lower(base);
        result.addAll({
          'lowerN': lower,
          'met': peak == null ? null : peak >= lower,
        });
      } else {
        result.addAll({
          'referenceN': OneSidedRules.reference(base),
          'upperN': upper,
          'aboveMs': above,
        });
      }
    }
    return result;
  }

  Fields report(List<Fields> pulls, int elapsed, List<Fields> actions) {
    int total(String key) =>
        pulls.fold<int>(0, (n, p) => n + (p[key] as int? ?? 0));
    final planned = count * pullMs,
        actual = total('durationMs'),
        hit = total('inBandMs');
    final valid = hit + total('belowMs') + total('aboveMs');
    final completed = pulls.where((p) => p['reason'] == 'complete').length;
    return {
      'schema': 'cq.report/1',
      'task': snapshot,
      'actions': actions,
      'elapsedMs': elapsed,
      'status': completed == count ? 'complete' : 'partial',
      'plannedPulls': count,
      'completedPulls': completed,
      'plannedMs': planned,
      'actualMs': actual,
      'durationRatio': actual / planned,
      'missingMs': total('missingMs'),
      if (interval) ...{
        'inBandMs': hit,
        'belowMs': total('belowMs'),
        'aboveMs': total('aboveMs'),
        'inBandRatio': valid == 0 ? null : hit / valid,
        'planRatio': hit / (count * (pullMs - (rules['rampMs'] as int))),
      },
      'pulls': pulls,
    };
  }
}
