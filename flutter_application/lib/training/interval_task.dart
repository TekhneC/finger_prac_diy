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
    this.intensity = .8,
    this.pullMs = 10000,
    this.restMs = 6000,
    this.setRestMs = 480000,
    this.repetitions = 12,
    this.sets = 3,
  }) {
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
        pullMs <= 0 ||
        restMs < 0 ||
        setRestMs < 0 ||
        repetitions < 1 ||
        sets < 1) {
      throw ArgumentError('Invalid interval task parameters');
    }
  }

  int get sharedRestMs => alternating && intensity == .6 ? 60000 : 0;
  static const switchMs = 15000;
  final double? otherMaximumN;
  bool get alternating => otherMaximumN != null;
  String get otherHand => hand == '右手' ? '左手' : '右手';
  String get label => alternating ? '$hand → $otherHand' : hand;
  final String hand, grip;
  final int edgeMm, pullMs, restMs, setRestMs, repetitions, sets;
  final double maximumN, intensity;
  double get targetN => maximumN * intensity;
  double? get fatigueFloorN => intensity == .8 ? maximumN * .7 : null;

  Map<String, Object> toJson() => {
    'protocol': intensity == .8 ? 'F80-platform-v1' : 'F60-platform-v1',
    'hand': label,
    if (alternating) ...{
      'firstHand': hand,
      'otherMaximumN': otherMaximumN!,
      'switchMs': switchMs,
      'sharedRestMs': sharedRestMs,
      'alternating': true,
      'targetsN': {hand: targetN, otherHand: otherMaximumN! * intensity},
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
  IntervalSession(this.task);
  final IntervalTask task;
  TrainingPhase phase = TrainingPhase.pull;
  int phaseStart = 0, now = 0, set = 1, rep = 1;
  final pulls = <Map<String, Object?>>[];
  String? endReason;
  double _sum = 0, _peak = 0;
  int _count = 0;
  int? _lowSince, _lastSample;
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
  double get targetN => maximumN * task.intensity;
  double? get floorN => task.intensity == .8 ? maximumN * .7 : null;
  bool get switching =>
      task.alternating &&
      phase == TrainingPhase.betweenSets &&
      remainingMs <= IntervalTask.switchMs;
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
      'set': set,
      'rep': rep,
      'durationMs': end - phaseStart,
      'meanN': _count == 0 ? null : _sum / _count,
      'peakN': _count == 0 ? null : _peak,
      'reason': reason,
    });
    _sum = _peak = 0;
    _count = 0;
    _lastSample = _lowSince = null;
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
    final minWait = task.alternating ? IntervalTask.switchMs : 0;
    final recovery = (_readyAt[hand] ?? t) - t;
    _wait = recovery > minWait ? recovery : minWait;
    phase = TrainingPhase.betweenSets;
  }

  void advance(int t) {
    if (t < now || phase == TrainingPhase.finished) return;
    now = t;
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
    if (!forceN.isFinite || t < now || t == _lastSample) return;
    advance(t);
    if (phase != TrainingPhase.pull) return;
    _sum += forceN;
    if (_count == 0 || forceN > _peak) _peak = forceN;
    _count++;
    // Ignore ramp-up. Gaps in input cannot count as sustained low force.
    final floor = floorN;
    if (floor == null || t - phaseStart < 1500 || forceN >= floor) {
      _lowSince = null;
    } else {
      if (_lastSample == null || t - _lastSample! > 500) _lowSince = null;
      _lowSince ??= t;
    }
    lowForce = _lowSince != null && t - _lowSince! >= 1000;
    _lastSample = t;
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
