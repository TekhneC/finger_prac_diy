import 'package:flutter_test/flutter_test.dart';

import 'package:flutter_application/training/interval_task.dart';

void main() {
  // Shared replay in docs/TRAINING_TASK_AND_IOS.md#f80.
  test('F80 handoff replay with confirmed early set end', () {
    final s = IntervalSession(
      IntervalTask(
        hand: '右手',
        grip: '四指半扣',
        edgeMm: 20,
        maximumN: 300,
        repetitions: 3,
        sets: 1,
      ),
    );
    expect(s.targetN, 240);
    expect(s.floorN, 210);
    var t = 0;
    for (final (end, force, phase) in [
      (5000, 230.0, TrainingPhase.pull),
      (10000, 250.0, TrainingPhase.pull),
      (16000, 0.0, TrainingPhase.recovery),
      (18600, 200.0, TrainingPhase.pull),
    ]) {
      for (; t < end; t += 100) {
        s.sample(t, force);
        expect(s.phase, phase, reason: 't=$t');
        expect(s.lowForce, t == 18500, reason: 't=$t');
      }
    }
    s.endSet();
    expect(s.phase, TrainingPhase.finished);
    expect(s.endReason, '训练结束');
    expect(s.pulls, hasLength(2));
    expect(s.pulls.first['reason'], '完成');
    expect(s.pulls.first['meanN'], 240);
    expect(s.pulls.first['peakN'], 250);
    expect(s.pulls.last['startMs'], 16000);
    expect(s.pulls.last['durationMs'], 2500);
    expect(s.pulls.last['meanN'], 200);
    expect(s.pulls.last['peakN'], 200);
    expect(s.pulls.last['reason'], '提前结束本组');
  });

  IntervalSession session({double intensity = .8}) => IntervalSession(
    IntervalTask(
      hand: '右手',
      grip: '四指半扣',
      edgeMm: 20,
      maximumN: 300,
      intensity: intensity,
      repetitions: 2,
      sets: 2,
      setRestMs: 1000,
    ),
  );
  test('manual actions account for time since last sample and preserve phase boundaries', () {
    final early = session()
      ..sample(1500, 240)
      ..endSet(atMs: 1599);
    expect(early.pulls.single['durationMs'], 1599);
    final stopped = session()
      ..sample(9990, 240)
      ..finish(atMs: 10020);
    expect(stopped.now, 10020);
    expect(stopped.pulls.single['reason'], '完成');
    final delayed = session()
      ..sample(9900, 240)
      ..endSet(atMs: 16020);
    expect(delayed.rep, 2);
    expect(delayed.phase, TrainingPhase.pull);
    expect(delayed.pulls, hasLength(1));
  });

  test('work/rest boundaries, missing measurements, and final rest', () {
    final s = session();
    s.sample(100, 230);
    s.sample(200, 250);
    s.advance(10000);
    expect(s.pulls.single['meanN'], 240);
    expect(s.phase, TrainingPhase.recovery);
    s.advance(16000);
    expect(s.rep, 2);
    s.advance(26000);
    expect(s.phase, TrainingPhase.betweenSets);
    expect(s.pulls.last['meanN'], isNull);
    s.advance(53000);
    expect(s.phase, TrainingPhase.finished);
    expect(s.pulls, hasLength(4));
  });

  test('F80 prompts after sustained low force; F60 continues', () {
    for (final intensity in [.8, .6]) {
      final s = session(intensity: intensity);
      for (int t = 0; t <= 3000; t += 200) {
        s.sample(t, 160);
      }
      expect(s.lowForce, intensity == .8);
      s.endSet();
      expect(s.phase, TrainingPhase.betweenSets);
      expect(s.pulls.single['reason'], '提前结束本组');
    }
  });

  IntervalSession pair() => IntervalSession(
    IntervalTask(
      hand: '右手',
      grip: '四指半扣',
      edgeMm: 20,
      maximumN: 300,
      otherMaximumN: 250,
    ),
  );
  test('F80 individual targets, rest and final boundary', () {
    final s = pair();
    expect(s.targetN, 240);
    expect(s.floorN, 210);
    s.advance(186000);
    expect(s.switching, true);
    expect(s.remainingMs, 15000);
    expect(s.hand, '左手');
    expect(s.targetN, 200);
    expect(s.floorN, 175);
    s.advance(201000);
    for (int i = 203000; i <= 204000; i += 100) {
      s.sample(i, 190);
    }
    expect(s.lowForce, false);
    s.advance(387000);
    expect(s.remainingMs, 279000);
    s.advance(666000);
    expect(s.hand, '右手');
    expect(s.set, 2);
    s.advance(1719000);
    expect(s.phase, TrainingPhase.finished);
    expect(s.pulls.length, 72);
    expect(s.pulls[12]['hand'], '左手');
    expect(s.pulls[12]['targetN'], 200);
  });
  test('early finishes preserve the other hand recovery deadline', () {
    final s = pair()
      ..advance(3000)
      ..endSet();
    s.advance(18000);
    expect(s.phase, TrainingPhase.pull);
    s.advance(204000);
    expect(s.remainingMs, 279000);
    s.advance(485000);
    s.endSet();
    expect(s.hand, '左手');
    expect(s.remainingMs, 199000);
    s.advance(684000);
    expect(s.phase, TrainingPhase.pull);
    expect(s.set, 2);
  });

  IntervalSession endurance() => IntervalSession(
    IntervalTask(
      hand: '左手',
      grip: '四指半扣',
      edgeMm: 20,
      maximumN: 250,
      otherMaximumN: 300,
      intensity: .6,
      repetitions: 24,
      sets: 2,
      setRestMs: 360000,
    ),
  );
  test('F60 switches targets and rests once per pair except the last', () {
    final s = endurance();
    expect(s.targetN, 150);
    s.advance(378000);
    expect(s.switching, true);
    expect(s.targetN, 180);
    expect(s.floorN, isNull);
    s.advance(771000);
    expect(s.phase, TrainingPhase.sharedRest);
    expect(s.remainingMs, 60000);
    s.advance(831000);
    expect(s.phase, TrainingPhase.pull);
    expect(s.phaseStart, 831000);
    expect(s.targetN, 150);
    expect(s.set, 2);
    s.advance(1602000);
    expect(s.phase, TrainingPhase.finished);
    expect(s.pulls.length, 96);
  });
  test('skip starts the next pull immediately when recovered', () {
    final s = endurance()
      ..advance(781000)
      ..skipSharedRest();
    expect(s.remainingMs, 10000);
    expect(s.skippedRests, [781000]);
    s.skipSharedRest();

    expect(s.phase, TrainingPhase.pull);
    expect(s.hand, '左手');
    expect(s.phaseStart, 781000);
  });
  test('skipping after early ends preserves the six minute minimum', () {
    final s = endurance()
      ..advance(2000)
      ..endSet()
      ..advance(19000)
      ..endSet()
      ..skipSharedRest();
    expect(s.remainingMs, 343000);
    expect(s.phase, TrainingPhase.sharedRest);
    expect(s.skippedRests, isEmpty);
    s.advance(340000);
    expect(s.canSkipSharedRest, false);
    s.advance(362000);
    expect(s.phase, TrainingPhase.pull);
    expect(s.phaseStart, 362000);
  });

  // Use a 4 s rep rest so the exact 60 s boundary falls inside a pull.
  for (final gap in [60000, 61000, 340000]) {
    test('F60 mandatory shared rest stays locked for $gap ms', () {
      final t = 720000 - gap;
      final s =
          IntervalSession(
              IntervalTask(
                hand: '左手',
                grip: '四指半扣',
                edgeMm: 20,
                maximumN: 250,
                otherMaximumN: 300,
                intensity: .6,
                repetitions: 26,
                restMs: 4000,
                sets: 2,
                setRestMs: 360000,
              ),
            )
            ..advance(t)
            ..endSet();
      expect(s.phase, TrainingPhase.sharedRest);
      expect(s.remainingMs, gap);
      expect(s.canSkipSharedRest, false);
      s.advance(719000);
      s.skipSharedRest();
      expect(s.remainingMs, 1000);
      expect(s.skippedRests, isEmpty);
      s.advance(720000);
      expect(s.phase, TrainingPhase.pull);
    });
  }
  test('F60 short gap keeps only the required part after skip', () {
    final s = endurance()
      ..advance(698000)
      ..endSet();
    expect(s.remainingMs, 60000);
    expect(s.skippableMs, 20000);
    s.advance(703000);
    s.skipSharedRest();
    expect(s.phase, TrainingPhase.sharedRest);
    expect(s.remainingMs, 35000);
    expect(s.canSkipSharedRest, false);
    s.advance(738000);
    expect(s.phase, TrainingPhase.pull);
  });
}
