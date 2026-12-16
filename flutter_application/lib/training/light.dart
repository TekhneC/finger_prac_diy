import 'interval_protocol.dart';

class LightPlan {
  static final Map<String, dynamic> rules = IntervalProtocol.catalog['light'];
  static final stages = [
    for (final row in rules['stages']) (row[0] as String, row[1] as int),
  ];
  static final int reps = stages.fold<int>(0, (n, row) => n + row.$2);
  static final int pullTicks = (rules['pullMs'] as int) ~/ 100;
  LightPlan(this.first, this.dual, Map<String, double> values)
    : maxima = Map.unmodifiable(values);
  final String first;
  final bool dual;

  final Map<String, double> maxima;
  final records = <Map<String, Object?>>[];
  int get cycle =>
      pullTicks + ((dual ? rules['switchMs'] : rules['restMs']) as int) ~/ 100;
  int get total => reps * (dual ? 2 : 1);
  int index = 0;
  bool resting = false;
  String get side => !dual || index.isEven
      ? first
      : first == '右手'
      ? '左手'
      : '右手';
  int get rep => index ~/ (dual ? 2 : 1) + 1;
  String get grip => gripAt(rep);
  static String gripAt(int rep) {
    var n = rep;
    for (final (label, count) in stages) {
      if (n <= count) return label;
      n -= count;
    }
    throw StateError('Unknown repetition');
  }

  double? get reference =>
      maxima[side] == null ? null : OneSidedRules.reference(maxima[side]!);
  double? get upperN =>
      maxima[side] == null ? null : OneSidedRules.upper(maxima[side]!);
  int aboveMs = 0;
  bool overLimit = false;
  String get cue => reference == null
      ? '前臂轻微用力 · 无匹配基准'
      : '四指半扣参考约 ${reference!.toStringAsFixed(1)} N · 上限 ${upperN!.toStringAsFixed(1)} N';
  String phase = '准备';
  double sum = 0;
  int count = 0;
  bool done = false;
  double tick(int i, double wave, {double? forceN}) {
    if (done) return 0;
    if (i >= (total - 1) * cycle + pullTicks) {
      done = true;
      return 0;
    }
    final pos = i % cycle;
    resting = pos >= pullTicks;
    index = i ~/ cycle + (resting ? 1 : 0);
    final seconds = (((resting ? cycle : pullTicks) - pos) / 10).ceil();
    phase = '${resting ? (dual ? "换手" : "休息") : "轻拉"} · $seconds 秒';
    overLimit = false;
    if (resting) return 0;
    final f = forceN ?? (reference ?? 50) * (1 + .03 * wave);
    overLimit = upperN != null && f > upperN!;
    if (overLimit) aboveMs += 100;
    sum += f;
    count++;
    if (pos == pullTicks - 1) {
      _record();
      done = index == total - 1;
    }
    return f;
  }

  void finish() {
    if (count > 0) _record();
    done = true;
  }

  void _record() {
    records.add({
      'hand': side,
      'grip': grip,
      'rep': rep,
      'startMs': index * cycle * 100,
      'durationMs': count * 100,
      if (count < pullTicks) 'interrupted': true,
      'meanN': sum / count,
      'referenceN': reference,
      if (upperN != null) ...{'upperN': upperN, 'aboveMs': aboveMs},
    });
    sum = 0;
    aboveMs = 0;
    count = 0;
  }

  Map<String, Object> get snapshot => {
    'hand': dual ? '$first → ${first == "右手" ? "左手" : "右手"}' : first,
    'grip': '六段换握',
    'dual': dual,
    'pullMs': rules['pullMs'],
    'restMs': rules['restMs'],
    if (dual) 'switchMs': rules['switchMs'],
    'rulesVersion': OneSidedRules.version,
    'upperPct': OneSidedRules.lightUpperPct,
    'ratio': OneSidedRules.lightReferencePct / 100,
    'fourFingerMaxN': maxima,
    'version': 2,
  };
}
