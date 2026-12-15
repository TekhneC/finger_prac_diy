class LightPlan {
  static const stages = [
    ('四指半扣', 6),
    ('三指开放握', 6),
    ('食指＋中指开放握', 2),
    ('中指＋无名指开放握', 2),
    ('食指＋中指半扣', 2),
    ('中指＋无名指半扣', 2),
  ];
  LightPlan(this.first, this.dual, Map<String, double> values)
    : maxima = Map.unmodifiable(values);
  final String first;
  final bool dual;

  final Map<String, double> maxima;
  final records = <Map<String, Object?>>[];
  int get cycle => dual ? 150 : 300;
  int get total => dual ? 40 : 20;
  int index = 0;
  bool resting = false;
  String get side => !dual || index.isEven
      ? first
      : first == '右手'
      ? '左手'
      : '右手';
  int get rep => index ~/ (dual ? 2 : 1) + 1;
  String get grip {
    var n = rep;
    for (final (label, count) in stages) {
      if (n <= count) return label;
      n -= count;
    }
    throw StateError('Unknown repetition');
  }

  double? get reference => maxima[side] == null ? null : maxima[side]! * .4;
  String get cue => reference == null
      ? '前臂轻微用力 · 无匹配基准'
      : '四指半扣参考约 ${reference!.toStringAsFixed(1)} N · 以轻松为准';
  String phase = '准备';
  double sum = 0;
  bool done = false;
  double tick(int i, double wave) {
    if (done) return 0;
    if (i >= (total - 1) * cycle + 100) {
      done = true;
      return 0;
    }
    final pos = i % cycle;
    resting = pos >= 100;
    index = i ~/ cycle + (resting ? 1 : 0);
    final seconds = (((resting ? cycle : 100) - pos) / 10).ceil();
    phase = '${resting ? (dual ? "换手" : "休息") : "轻拉"} · $seconds 秒';
    if (resting) return 0;
    final f = (reference ?? 50) * (1 + .03 * wave);
    sum += f;
    if (pos == 99) {
      records.add({
        'hand': side,
        'grip': grip,
        'rep': rep,
        'startMs': index * cycle * 100,
        'meanN': sum / 100,
        'referenceN': reference,
      });
      sum = 0;
      done = index == total - 1;
    }
    return f;
  }

  Map<String, Object> get snapshot => {
    'hand': dual ? '$first → ${first == "右手" ? "左手" : "右手"}' : first,
    'grip': '六段换握',
    'dual': dual,
    'pullMs': 10000,
    'restMs': 20000,
    if (dual) 'switchMs': 5000,
    'ratio': .4,
    'fourFingerMaxN': maxima,
    'version': 2,
  };
}
