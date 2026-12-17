import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_application/storage.dart';
import 'package:flutter_application/training_app.dart';
import 'package:flutter_application/review.dart';
import 'package:flutter_application/training/force_csv.dart';
import 'package:flutter_application/training/session_report.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('review reads the frozen band and supports playback', (
    tester,
  ) async {
    final samples = Samples()
      ..add(0, 1)
      ..add(100000, 44)
      ..add(200000, 70);
    final row = <String, dynamic>{
      'id': 1,
      'startedAt': '2026-12-16T12:00:00',
      'source': 'ble',
      'task': {
        'protocol': 'F80-platform-v1',
        'hand': '左手',
        'grip': '四指半扣',
        'edgeMm': 20,
      },
      'report': {
        'pulls': [
          {
            'hand': '左手',
            'set': 1,
            'rep': 1,
            'startMs': 0,
            'durationMs': 300,
            'lowerN': 75,
            'upperN': 85,
            'targetN': 80,
            'peakN': 70,
          },
        ],
      },
      '_bytes': samples.bytes(),
    };
    await tester.runAsync(() => TrainingLog.use((s) => s.insert(1, row)));
    await tester.pumpWidget(CupertinoApp(home: CurvePage(row)));
    for (int i = 0; i < 20 && find.text('播放').evaluate().isEmpty; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 10)),
      );
      await tester.pump();
    }
    expect(find.textContaining('目标 80.0 N'), findsOneWidget);
    await tester.tap(find.text('播放'));
    await tester.pump();
    expect(find.text('暂停'), findsOneWidget);
    await tester.tap(find.text('暂停'));
    await tester.pump();
    expect(find.text('播放'), findsOneWidget);

    await tester.tap(find.text('播放'));
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.text('播放'), findsOneWidget);
    expect(
      tester.widget<CupertinoSlider>(find.byType(CupertinoSlider)).value,
      200000,
    );
    await tester.tap(find.text('播放'));
    await tester.pump();
    expect(find.text('暂停'), findsOneWidget);
    expect(
      tester.widget<CupertinoSlider>(find.byType(CupertinoSlider)).value,
      0,
    );
    await tester.tap(find.text('暂停'));
  });
  test('history keeps hands, source, and conditions separate', () {
    Fields row(String source, String hand, int n) => {
      'source': source,
      'mvcComplete': true,
      'peakN': n,
      'task': {'protocol': 'mvc', 'hand': hand, 'grip': '四指半扣', 'edgeMm': 20},
    };
    final rows = [
      row('ble', '右手', 300),
      row('ble', '左手', 290),
      row('simulated', '右手', 400),
      row('ble', '右手', 280),
    ];
    expect(mvcTrends(rows).single, contains('280.0 → 300.0'));
    expect(
      matchesHistory(row('ble', '右手 → 左手', 300), {
        '来源': '蓝牙实测',
        '手别': '左手',
        '边深': '20 mm',
      }),
      isTrue,
    );
    expect(matchesHistory(rows.first, {'来源': '模拟拉力'}), isFalse);
  });
  test('group ratios weight valid time, compare complete pulls only', () {
    Fields p(String hand, int hit, int peak) => {
      'hand': hand,
      'set': 1,
      'inBandMs': hit,
      'aboveMs': 100,
      'peakN': peak,
      'reason': 'complete',
    };
    final lines = setSummaries([
      p('右手', 100, 200),
      p('左手', 100, 150),
      p('右手', 700, 180),
    ]);
    expect(lines.first, contains('80.0%'));
    expect(lines.first, contains('-10.0%'));
    expect(lines.last, isNot(contains('变化')));
  });
  test('CSV exports original microseconds and signed force', () {
    final csv = ForceCsv(
      curveCsv([(0, -9.80665), (5001, 19.6133), (500010, 0)]),
    );
    expect(csv.points, [(0, -1.0), (5001, 2.0), (500010, 0.0)]);
    expect(csv.gaps, [(5001, 500010)]);
  });
}
