import 'interval_protocol.dart';

/// A force-only interval task. Times are monotonic session milliseconds,
/// force values are newtons. A caller supplies timestamped measurements.
enum TrainingPhase { pull, recovery, sharedRest, betweenSets, finished }

class IntervalTask {
  IntervalTask({
    required this.hand,
    required this.grip,
    required this.edgeMm,
    required this.maximumN,
    this.otherMaximumN,
    double intensity = .8,
    int? pullMs,
    int? restMs,
    int? setRestMs,
    int? repetitions,
    int? sets,
  }) : rules = intensity == .6 ? IntervalProtocol.f60 : IntervalProtocol.f80 {
    this.setRestMs = setRestMs ?? rules.setRestMs;
    this.repetitions = repetitions ?? rules.repetitions;
    this.sets = sets ?? rules.sets;
    this.pullMs = pullMs ?? rules.pullMs;
    this.restMs = restMs ?? rules.restMs;
    if (otherMaximumN != null &&
        (!otherMaximumN!.isFinite ||
            otherMaximumN! <= 0 ||
            !['右手', '左手'].contains(hand))) {
      throw ArgumentError('Invalid alternating task');
    }
    if (!maximumN.isFinite ||
        maximumN <= 0 ||
        edgeMm <= 0 ||
        (intensity != .6 && intensity != .8) ||
        this.pullMs <= 0 ||
        this.restMs < 0 ||
        this.setRestMs < 0 ||
        this.repetitions < 1 ||
        this.sets < 1) {
      throw ArgumentError('Invalid interval task parameters');
    }
  }

  int get sharedRestMs => alternating ? rules.sharedRestMs : 0;
  int get switchMs => rules.switchMs;
  final double? otherMaximumN;
  bool get alternating => otherMaximumN != null;
  String get otherHand => hand == '右手' ? '左手' : '右手';
  String get label => alternating ? '$hand → $otherHand' : hand;
  final String hand, grip;
  late final int pullMs, restMs;
  final IntervalProtocol rules;
  final int edgeMm;
  late final int setRestMs, repetitions, sets;
  final double maximumN;
  double get targetN => rules.band(maximumN).target;
  double? get fatigueFloorN => rules.band(maximumN).floor;

  Map<String, Object> toJson({int? gapMs}) => {
    'protocol': '${rules.id}-platform-v1',
    'evaluation': {
      ...rules.snapshot(),
      'maxGapMs': ?gapMs,
      'pullMs': pullMs,
      'restMs': restMs,
    },
    'hand': label,
    if (alternating) ...{
      'firstHand': hand,
      'otherMaximumN': otherMaximumN!,
      'switchMs': switchMs,
      'sharedRestMs': sharedRestMs,
      'alternating': true,
      'targetsN': {hand: targetN, otherHand: rules.band(otherMaximumN!).target},
    },
    'grip': grip,
    'edgeMm': edgeMm,
    'maximumN': maximumN,
    'targetN': targetN,
    'pullMs': pullMs,
    'restMs': restMs,
    'setRestMs': setRestMs,
    'repetitions': repetitions,
    'sets': sets,
  };
}

class IntervalSession {
  IntervalSession(this.task, {this.gapMs});
  final int? gapMs;
  final IntervalTask task;
  TrainingPhase phase = TrainingPhase.pull;
  int phaseStart = 0, now = 0, set = 1, rep = 1;
  final pulls = <Map<String, Object?>>[];
  String? endReason;
  double _sum = 0, _peak = 0;
  int _count = 0;
  late PullEvaluation _evaluation = PullEvaluation(gapMs: gapMs);
  bool lowForce = false;

  bool _second = false;
  final _readyAt = <String, int>{};
  int _wait = 0;
  int _requiredRest = 0;
  bool get canSkipSharedRest =>
      phase == TrainingPhase.sharedRest && _wait > _requiredRest;
  int get skippableMs =>
      canSkipSharedRest ? remainingMs.clamp(0, _wait - _requiredRest) : 0;
  String get hand => _second ? task.otherHand : task.hand;
  double get maximumN => _second ? task.otherMaximumN! : task.maximumN;
  ForceBand get band => task.rules.band(maximumN);
  ForceBand? get activeBand => phase == TrainingPhase.pull ? band : null;
  double get targetN => band.target;
  double? get floorN => band.floor;
  bool get switching =>
      task.alternating &&
      phase == TrainingPhase.betweenSets &&
      remainingMs <= task.switchMs;
  int get duration => switch (phase) {
    TrainingPhase.pull => task.pullMs,
    TrainingPhase.recovery => task.restMs,
    TrainingPhase.sharedRest => _wait,
    TrainingPhase.betweenSets => _wait,
    TrainingPhase.finished => 0,
  };
  int get remainingMs =>
      phase == TrainingPhase.finished ? 0 : duration - (now - phaseStart);

  void _savePull(int end, String reason) {
    pulls.add({
      'hand': hand,
      'startMs': phaseStart,
      'targetN': targetN,
      'floorN': floorN,
      ..._evaluation.finish(end, phaseStart, task.rules, band),
      'set': set,
      'rep': rep,
      'durationMs': end - phaseStart,
      'meanN': _count == 0 ? null : _sum / _count,
      'peakN': _count == 0 ? null : _peak,
      'reason': reason,
    });
    _sum = _peak = 0;
    _count = 0;
    _evaluation = PullEvaluation(gapMs: gapMs);
    lowForce = false;
  }

  void _endSet(int t) {
    phaseStart = t;
    if (set == task.sets && (!task.alternating || _second)) {
      phase = TrainingPhase.finished;
      endReason = '训练结束';
    } else {
      _readyAt[hand] = t + task.setRestMs;
      if (task.alternating) _second = !_second;
      if (!_second) set++;
      rep = 1;
      if (!_second && task.sharedRestMs > 0) {
        // Freeze the gap at entry: a mandatory rest never becomes skippable.
        _requiredRest = ((_readyAt[hand] ?? t) - t).clamp(0, task.setRestMs);
        _wait = _requiredRest > task.sharedRestMs
            ? _requiredRest
            : task.sharedRestMs;
        phase = TrainingPhase.sharedRest;
      } else {
        _waitForHand(t);
      }
    }
  }

  final skippedRests = <int>[];
  void skipSharedRest() {
    if (!canSkipSharedRest) return;
    skippedRests.add(now);
    _wait = _requiredRest;
    if (now >= phaseStart + _wait) {
      phaseStart = now;
      phase = TrainingPhase.pull;
    }
  }

  void _waitForHand(int t) {
    phaseStart = t;
    final minWait = task.alternating ? task.switchMs : 0;
    final recovery = (_readyAt[hand] ?? t) - t;
    _wait = recovery > minWait ? recovery : minWait;
    phase = TrainingPhase.betweenSets;
  }

  void advance(int t) {
    if (t < now || phase == TrainingPhase.finished) return;
    now = t;
    final last = _evaluation.lastMs;
    if (last != null && t - last > (gapMs ?? task.rules.maxGapMs)) {
      lowForce = false;
    }
    while (phase != TrainingPhase.finished && t >= phaseStart + duration) {
      final boundary = phaseStart + duration;
      switch (phase) {
        case TrainingPhase.pull:
          _savePull(boundary, '完成');
          if (rep == task.repetitions) {
            _endSet(boundary);
          } else {
            phase = TrainingPhase.recovery;
          }
        case TrainingPhase.recovery:
          rep++;
          phase = TrainingPhase.pull;
        case TrainingPhase.sharedRest:
        case TrainingPhase.betweenSets:
          phase = TrainingPhase.pull;
        case TrainingPhase.finished:
          return;
      }
      phaseStart = boundary;
    }
  }

  void sample(int t, double forceN) {
    if (!forceN.isFinite || t < now || t == _evaluation.lastMs) return;
    advance(t);
    if (phase != TrainingPhase.pull) return;
    _sum += forceN;
    if (_count == 0 || forceN > _peak) _peak = forceN;
    _count++;
    lowForce = _evaluation.sample(t, forceN, phaseStart, task.rules, band);
  }

  void endSet({int? atMs}) {
    // A delayed tap must not terminate the next pull or hand.
    final start = phaseStart;
    if (atMs != null) advance(atMs);
    if (phaseStart != start) return;
    if (phase != TrainingPhase.pull) return;
    _savePull(now, '提前结束本组');
    _endSet(now);
  }

  void finish({int? atMs}) {
    if (atMs != null) advance(atMs);
    if (phase == TrainingPhase.finished) return;
    if (phase == TrainingPhase.pull) _savePull(now, '提前结束');
    phase = TrainingPhase.finished;
    endReason = '提前结束';
  }
}
