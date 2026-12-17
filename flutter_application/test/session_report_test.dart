import 'dart:convert';
import 'dart:io';

import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_application/storage.dart' show Samples;
import 'package:flutter_application/training/force_csv.dart';
import 'package:flutter_application/training/session_report.dart';
import 'package:flutter_application/training_app.dart';

import '../tool/replay.dart' as suite;

void main() {
  final cases = jsonDecode(
    File('../shared/replays/sessions.json').readAsStringSync(),
  );
  for (final c in cases) {
    test(c['name'], () {
      final r = suite.fixtureReport(c);
      for (final e in (c['expect'] as Map).entries) {
        expect(r[e.key], e.value, reason: e.key);
      }
      for (final entry in ((c['checks'] ?? {}) as Map).entries) {
        final p = r['pulls'][int.parse(entry.key)];
        entry.value.forEach((k, v) => expect(p[k], v, reason: k));
      }
    });
  }
  test('report keeps first sample per ms without changing raw data', () {
    final bytes =
        (Samples()
              ..add(100000, 10)
              ..add(100000, 20)
              ..add(100999, 40)
              ..add(101000, 30))
            .bytes();
    final readings = Samples.reportReadings(bytes);
    expect(readings.toList(), [(100, 10.0), (101, 30.0)]);
    final task = TrainingTask(
      jsonDecode(File('../shared/tasks/F80.json').readAsStringSync()),
    );
    final report = task.replay(readings, stopMs: 300);
    expect(report['pulls'].first['peakN'], 30);
    expect(Samples.decode(bytes).length, 4);
    final backwards =
        (Samples()
              ..add(100999, 10)
              ..add(100000, 20))
            .bytes();
    expect(
      () => Samples.reportReadings(backwards).toList(),
      throwsFormatException,
    );
  });
  test('rejects early mandatory skip and incompatible versions', () {
    final config = jsonDecode(
      File('../shared/tasks/F60.json').readAsStringSync(),
    );
    expect(
      () => TrainingTask(config).schedule([
        {'type': 'endSet', 'atMs': 398000},
        {'type': 'skipRest', 'atMs': 400000},
      ]),
      throwsFormatException,
    );
    expect(
      () => TrainingTask({...config, 'version': '0'}),
      throwsFormatException,
    );
  });
  test(
    'csv keeps times, signs, first peak and gap; no value during dropout',
    () {
      final data = ForceCsv(File(ForceCsv.demo).readAsStringSync());
      expect(data.points.length, 6186);
      expect(data.peak, (3000000, 8.0));
      expect(data.gaps, [(14995313, 16003125)]);
      expect(data.at(15500000), isNull);
      expect(data.at(3000000), 8);
      expect(data.duration, 29995313);
      final signed = ForceCsv('t_us,force_kg\r\n100,-1\r\n101,2\r\n1100,1');
      expect(signed.readings.toList(), [(0, -9.80665), (1, 9.80665)]);
      for (final row in ['0,1', '1,NaN', '2,', '2,5,1', '-1,3']) {
        expect(
          () => ForceCsv('t_us,force_kg\n0,0\n$row'),
          throwsFormatException,
        );
      }
    },
  );
  test('csv transport gap excludes elapsed time from holds', () {
    final c = jsonDecode(File('../shared/tasks/F60.json').readAsStringSync());
    final report = TrainingTask({...c, 'source': 'csv'})
        .replay([(1500, 180.0), (1800, 180.0)], stopMs: 2000);
    expect(report['missingMs'], 300);
    expect(report['inBandMs'], 200);
  });
  testWidgets('bundle and playback: pause, inspect demo and switch tasks', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(375, 667);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const CupertinoApp(home: ReplayPage()));
    await tester.tap(find.text('加载 30 秒示例'));
    await tester.pumpAndSettle();
    expect(find.textContaining('6186'), findsOneWidget);
    expect(find.textContaining('8.00 kgf · 3.000'), findsOneWidget);
    await tester.ensureVisible(find.text('播放'));
    await tester.tap(find.text('播放'));
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.text('暂停'));
    await tester.pumpAndSettle();
    for (final id in ['short', 'light', 'F80', 'F60']) {
      expect(
        jsonDecode(await rootBundle.loadString('assets/tasks/$id.json'))['id'],
        id,
      );
    }
    await tester.scrollUntilVisible(find.text('F80'), 140);
    await tester.pumpAndSettle();
    await tester.tap(find.text('F80'));
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView), const Offset(0, -380));
    await tester.pumpAndSettle();
    expect(find.textContaining('完整发力 2/72'), findsOneWidget);
  });
}
