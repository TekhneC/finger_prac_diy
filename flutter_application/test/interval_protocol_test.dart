import 'dart:convert';
import 'dart:io';

import 'package:flutter_application/training/interval_task.dart';
import 'package:flutter_application/storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/services.dart';
import 'package:flutter_application/training/interval_protocol.dart';

void main() {
  testWidgets('bundled protocol matches the shared replay source', (
    tester,
  ) async {
    final asset = await rootBundle.loadString(IntervalProtocol.asset);
    expect(asset, File(IntervalProtocol.asset).readAsStringSync());
  });
  final fixtures = jsonDecode(
    File('../shared/replays/interval_v01.json').readAsStringSync(),
  ) as List;
  for (final fixture in fixtures) {
    test(fixture['name'], () {
      final s = IntervalSession(
        IntervalTask(
          hand: '右手',
          grip: '四指半扣',
          edgeMm: 20,
          maximumN: (fixture['mvcN'] as num).toDouble(),
          intensity: fixture['id'] == 'F80' ? .8 : .6,
        ),
      );
      for (final sample in fixture['samples']) {
        s.sample(sample[0], (sample[1] as num).toDouble());
      }
      s.finish(atMs: fixture['endMs']);
      final pull = s.pulls.single;
      final expected = fixture['expected'] as Map;
      expected.forEach((key, value) => expect(pull[key], value, reason: key));
      final valid =
          expected['inBandMs'] + expected['belowMs'] + expected['aboveMs'];
      expect(
        pull['inBandRatio'],
        valid == 0 ? null : expected['inBandMs'] / valid,
      );
    });
  }
  test('snapshot, hand change, rest and early stop during ramp', () {
    final s = IntervalSession(
      IntervalTask(
        hand: '右手',
        grip: '四指半扣',
        edgeMm: 20,
        maximumN: 300,
        otherMaximumN: 200,
        sets: 1,
        repetitions: 1,
      ),
    );
    final snapshot = jsonDecode(jsonEncode(s.task.toJson()))['evaluation'];
    expect(snapshot['version'], '0.1');
    expect(snapshot['lowerPct'], 75);
    expect(snapshot['warningMs'], 1000);
    expect(s.activeBand!.lower, 225);
    s.sample(500, 230);
    s.endSet(atMs: 1000);
    expect(s.activeBand, isNull);
    expect(s.pulls.first['inBandRatio'], isNull);
    expect(s.pulls.first['missingMs'], 0);
    expect(s.pulls.first['meanN'], 230);
    s.advance(16000);
    expect(s.activeBand!.upper, 170);
    for (int t = 17500; t < 26000; t += 500) {
      s.sample(t, 160);
    }
    s.advance(26000);
    expect(s.activeBand, isNull);
    expect(s.pulls.last['inBandMs'], 8500);
    expect(s.pulls.last['inBandRatio'], 1);
  });
  test('archive keeps evaluation snapshot and original samples', () async {
    final session = IntervalSession(
      IntervalTask(
        hand: '左手',
        grip: '四指半扣',
        edgeMm: 20,
        maximumN: 200,
        intensity: .6,
      ),
    );
    final raw = Samples();
    for (int t = 0; t < 10000; t += 100) {
      raw.add(t * 1000, 120);
      session.sample(t, 120);
    }
    session.finish(atMs: 10000);
    await TrainingLog.save({
      'task': session.task.toJson(),
      'startedAt': '2026-12-16T00:00:00',
      'pulls': session.pulls,
      '_bytes': raw.bytes(),
    }, 10);
    final backup = await TrainingLog.use((store) => store.backup());
    final root = await TrainingLog.documents();
    TrainingLog.documents = () async => Directory('${root.path}/new');
    await TrainingLog.use((store) {
      expect(store.restore(backup), 1);
      final record = store.rows().single;
      expect(record['task']['evaluation'], session.task.toJson()['evaluation']);
      expect(record['pulls'].single['inBandMs'], 8500);
      expect(store.curve(10).readAsBytesSync(), raw.bytes());
    });
  });
}
