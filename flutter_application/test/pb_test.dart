import 'dart:io';

import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_application/storage.dart';
import 'package:flutter_application/training_app.dart';
import 'package:flutter_test/flutter_test.dart';

const grip = '四指半扣';
Json record(String protocol, {String hand = '右手', double peak = 300}) => {
  'source': 'simulated',
  'startedAt': '2026-12-15T10:00:00',
  'task': {'hand': hand, 'grip': grip, 'edgeMm': 20, 'protocol': protocol},
  if (protocol == 'mvc') ...{
    'mvcComplete': true,
    'peakN': peak,
  } else
    (protocol == 'short' ? 'attempts' : 'pulls'): [
      {'hand': '右手', 'peakN': 301},
      {'hand': '左手', 'peakN': 270},
      {'hand': '右手', 'peakN': 320},
    ],
};
void main() {
  final original = TrainingLog.documents;
  test('PB follows valid tests and confirmed peaks only; restore preserves choices', () async {
    final root = await Directory.systemTemp.createTemp('cq-pb');
    addTearDown(() async {
      TrainingLog.documents = original;
      await root.delete(recursive: true);
    });
    TrainingLog.documents = () async => root;
    final backup = await TrainingLog.use((s) {
      s.insert(1, record('mvc'));
      s.insert(2, record('mvc', peak: 290));
      s.insert(3, record('mvc', peak: 400)..['mvcComplete'] = false);
      s.insert(4, record('mvc', hand: '左手', peak: 240));
      s.remember('右手', grip, 20, 350);
      expect(s.bests(grip, 20), {'右手': 300, '左手': 240});
      expect(s.bests(grip, 15), isEmpty);
      expect(s.bests('四指开放握', 20), isEmpty);
      expect(s.bests(grip, 20, source: 'device'), isEmpty);
      int id = 4;
      for (final protocol in [
        'light',
        'live',
        'hold',
        'short',
        'F60-platform-v1',
        'F80-platform-v1',
      ]) {
        s.insert(++id, record(protocol));
        if (id <= 7) {
          expect(s.candidates(id), isEmpty);
          continue;
        }
        expect(s.candidates(id).map((p) => p.force), [320, 270]);
      }
      s.decide(id, '右手', true);
      s.decide(id, '左手', false);
      expect(s.candidates(id), isEmpty);
      return s.backup();
    });
    TrainingLog.documents = () async => Directory('${root.path}/target');
    await TrainingLog.use((s) {
      s.restore(backup);
      expect(s.bests(grip, 20), {'右手': 320, '左手': 240});
    });
  });
  test('legacy complete MVC uses intact raw curve', () async {
    final root = await Directory.systemTemp.createTemp('cq-old');
    addTearDown(() async {
      TrainingLog.documents = original;
      await root.delete(recursive: true);
    });
    TrainingLog.documents = () async => root;
    final samples = Samples();
    for (int i = 0; i < 60; i++) {
      samples.add(i * 100000, i.toDouble());
    }
    await TrainingLog.save(
      record('mvc')
        ..remove('mvcComplete')
        ..remove('peakN')
        ..addAll({
          'reason': '峰值 59 N',
          'elapsedMs': 6000,
          'samplePeriodMs': 100,
          '_bytes': samples.bytes(),
        }),
      10,
    );
    expect(await TrainingLog.use((s) => s.bests(grip, 20)), {'右手': 59});
  });
  testWidgets('training PB approval and rejection feed separate F80 targets', (
    tester,
  ) async {
    final root = (await tester.runAsync(
      () => Directory.systemTemp.createTemp('cq-dialog'),
    ))!;
    addTearDown(() async {
      TrainingLog.documents = original;
      await root.delete(recursive: true);
    });
    TrainingLog.documents = () async => root;
    await tester.runAsync(
      () => TrainingLog.use((s) {
        s.insert(1, record('mvc'));
        s.insert(2, record('mvc', hand: '左手', peak: 240));
        s.insert(3, record('short'));
      }),
    );
    await tester.pumpWidget(const TrainingApp());
    final nav = tester.state<NavigatorState>(find.byType(Navigator));
    final future = reviewPB(nav, 3);
    await tester.pumpAndSettle();
    expect(find.text('右手 · 突破 PB'), findsOneWidget);
    await tester.tap(find.text('记录 PB'));
    await tester.pumpAndSettle();
    expect(find.text('左手 · 突破 PB'), findsOneWidget);
    await tester.tap(find.text('仅保存训练'));
    await tester.pumpAndSettle();
    expect(await future, contains('320'));
    await tester.tap(find.text('力量耐力间歇'));
    await tester.pumpAndSettle();
    expect(find.text('目标 256 N'), findsOneWidget);
    expect(find.text('目标 192 N'), findsOneWidget);

    Future<void> select(String field, String choice) async {
      await tester.tap(find.text(field).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text(choice).last);
      await tester.pumpAndSettle();
    }

    await select('边缘深度', '15');
    expect(find.text('目标 256 N'), findsNothing);
    await select('边缘深度', '20');
    expect(find.text('目标 256 N'), findsOneWidget);
    await select('握法', '四指开放握');
    expect(find.text('目标 256 N'), findsNothing);
    await select('握法', '四指半扣');
    expect(find.text('目标 256 N'), findsOneWidget);
    for (final (name, right, left) in [
      ('持续耐力间歇', '目标 192 N', '目标 144 N'),
      ('轻负荷练习', '参考约 128.0 N', '参考约 96.0 N'),
    ]) {
      nav.pop();
      await tester.pumpAndSettle();
      await tester.tap(find.text(name));
      await tester.pumpAndSettle();
      expect(find.text(right), findsOneWidget);
      expect(find.text(left), findsOneWidget);
    }
  });
}
