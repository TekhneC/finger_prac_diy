import 'dart:math' as math;

import 'interval_protocol.dart';

/// Each sample represents the following 100 ms of simulated effort.
class ShortPull {
  ShortPull([Map<String, double> baselines = const {}])
    : maxima = Map.unmodifiable(baselines);
  final Map<String, double> maxima;
  double? get lowerN =>
      maxima[hand] == null ? null : OneSidedRules.lower(maxima[hand]!);
  String get limitFeedback => lowerN == null
      ? ''
      : ' · ${peak >= lowerN! ? "已达" : "未达"}下限 ${lowerN!.toStringAsFixed(1)} N';
  static const step = 100;
  static final Map<String, dynamic> rules = IntervalProtocol.catalog['short'];
  static final int period = rules['periodMs'],
      offset = rules['leftOffsetMs'],
      pullMs = rules['pullMs'],
      breakMs = rules['setRestMs'],
      rounds = rules['repetitions'],
      sets = rules['sets'];
  final attempts = <Map<String, Object>>[];
  int set = 1, round = 1, anchor = 0, start = 0, elapsed = 0;
  bool isLeft = false, pulling = true, done = false, between = false;
  double peak = 0;
  String get hand => isLeft ? '左手' : '右手';
  String get label => '第 $set 组 · 第 $round 轮';
  String get phase {
    if (done) return '完成';
    final next = between
        ? '组间休息'
        : isLeft
        ? '换手至左手'
        : '休息 · 下一轮右手';
    return pulling
        ? '$hand发力 · ${((pullMs - elapsed) / 1000).ceil()} 秒'
        : '$next · ${((start - now) / 1000).ceil()} 秒';
  }

  int now = 0;
  String get feedback =>
      pulling ? '本次峰值 ${peak.round()} N$limitFeedback' : lastResult;
  String lastResult = '';
  Map<String, Object> get parameters => {
    'version': 3,
    'rulesVersion': OneSidedRules.version,
    'lowerPct': OneSidedRules.shortLowerPct,
    'maximaN': maxima,
    'pullMs': pullMs,
    'periodMs': period,
    'leftOffsetMs': offset,
    'breakMs': breakMs,
    'rounds': rounds,
    'sets': sets,
  };
  Map<String, Object> get current => {
    'set': set,
    'round': round,
    'hand': hand,
    'peakN': peak,
    if (lowerN case final double limit) ...{
      'lowerN': limit,
      'met': peak >= limit,
    },
    'durationMs': elapsed,
    'startMs': start,
  };
  double tick(double Function(String hand, int elapsed) read) {
    if (done) return 0;
    double force = 0;
    if (pulling) {
      force = read(hand, elapsed);
      peak = math.max(peak, force);
      elapsed += step;
    }
    now += step;
    if (pulling && elapsed >= pullMs) {
      attempts.add(current);
      lastResult = '$hand · 峰值 ${peak.round()} N$limitFeedback';
      pulling = false;
      if (!isLeft) {
        isLeft = true;
        start = anchor + offset;
      } else if (round < rounds) {
        isLeft = false;
        start = anchor + period;
      } else if (set < sets) {
        between = true;
        isLeft = false;
        start = now + breakMs;
      } else {
        done = true;
      }
    }
    if (!pulling && !done && now == start) {
      if (!isLeft) {
        anchor = start;
        if (between) {
          set++;
          round = 1;
          between = false;
        } else {
          round++;
        }
      }
      pulling = true;
      elapsed = 0;
      peak = 0;
    }
    return force;
  }
}
