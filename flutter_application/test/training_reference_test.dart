import 'dart:io';

import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_application/storage.dart';
import 'package:flutter_application/training_app.dart';
import 'package:flutter_test/flutter_test.dart';

const grip = '四指半扣';
Json measured(
  DateTime at,
  double value, {
  String hand = '右手',
  int edge = 20,
  String source = 'simulated',
  String hold = grip,
}) => {
  'startedAt': at.toIso8601String(),
  'source': source,
  'task': {'protocol': 'mvc', 'hand': hand, 'grip': hold, 'edgeMm': edge},
  'peakN': value,
  'mvcComplete': true,
};

void main() {
  testWidgets('MVC bests follow selected hand', (tester) async {
    final now = DateTime.now();
    await tester.runAsync(
      () => TrainingLog.use((s) {
        s.insert(1, measured(now.subtract(const Duration(days: 8)), 400));
        s.insert(2, measured(now, 280));
        s.insert(3, measured(now, 250, hand: '左手'));
      }),
    );
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('最大指力测试'));
    await tester.pumpAndSettle();
    expect(find.text('近 7 天最佳'), findsOneWidget);
    expect(find.text('280 N'), findsOneWidget);
    expect(find.text('400 N'), findsOneWidget);
    await tester.tap(find.text('左手'));
    await tester.pumpAndSettle();
    expect(find.text('250 N'), findsNWidgets(2));
    expect(find.text('400 N'), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  test(
    'rolling seven days, latest tie, expiry, future data and hand conditions',
    () async {
      final now = DateTime.utc(2026, 12, 16, 13);
      final boundary = now.subtract(const Duration(days: 7));
      await TrainingLog.use((s) {
        s.insert(
          1,
          measured(boundary.subtract(const Duration(microseconds: 1)), 400),
        );
        s.insert(2, measured(boundary, 320));
        s.insert(3, measured(now, 305));
        s.insert(4, measured(boundary.toLocal(), 320, hand: '左手'));
        s.insert(5, measured(now, 320, hand: '左手'));
        s.insert(6, measured(now, 700, source: 'device'));
        s.insert(7, measured(now, 600, edge: 15));
        s.insert(8, measured(now, 500, hold: '三指开放握'));
        s.insert(9, measured(now.add(const Duration(days: 20)), 800));
        s.insert(10, measured(now, 900)..['mvcComplete'] = false);
        final refs = s.recordsFor(grip, 20, now: now);
        expect(refs['右手']!.history!.force, 400);
        expect(refs['右手']!.training!.force, 320);
        expect(refs['右手']!.fallback, false);
        expect(refs['左手']!.training!.sessionId, 5);
        expect(
          s
              .recordsFor(
                grip,
                20,
                now: now.add(const Duration(microseconds: 1)),
              )['右手']!
              .training!
              .force,
          305,
        );
        final stale = s.recordsFor(
          grip,
          20,
          now: now.add(const Duration(days: 8)),
        )['右手']!;
        expect(stale.week, isNull);
        expect(stale.fallback, true);
        expect(stale.training!.force, 400);
      });
    },
  );
  test('weekly training high can be accepted without changing historical best or prescription', () async {
    final now = DateTime.now().subtract(const Duration(minutes: 1));
    final backup = await TrainingLog.use((s) {
      s.insert(1, measured(now.subtract(const Duration(days: 9)), 400));
      s.insert(2, measured(now, 270));
      s.insert(
        3,
        measured(now, 320)
          ..['task']['protocol'] = 'short'
          ..['attempts'] = [
            {'hand': '右手', 'peakN': 320},
          ],
      );
      final choice = s.candidates(3).single;
      expect(choice.lifetime, false);
      expect(choice.previousWeek, 270);
      s.decide(3, '右手', true, useForTraining: false);
      expect(s.candidates(3), isEmpty);
      return s.backup();
    });
    final dir = await TrainingLog.documents();
    TrainingLog.documents = () async => Directory('${dir.path}/copy');
    await TrainingLog.use((s) {
      s.restore(backup);
      final right = s.recordsFor(grip, 20)['右手']!;
      expect(right.history!.force, 400);
      expect(right.week!.force, 320);
      expect(right.training!.force, 270);
      s.includeMvc(2, false);
      expect(s.recordsFor(grip, 20)['右手']!.fallback, true);
      s.includeMvc(2, true);
      expect(s.recordsFor(grip, 20)['右手']!.training!.force, 270);
    });
  });
  test(
    'manual fallback stays separate from device and record-only peaks',
    () async {
      await TrainingLog.use((s) {
        s.remember('右手', grip, 20, 199);
        s.insert(1, measured(DateTime.now(), 300));
        s.includeMvc(1, false);
        final record = s.recordsFor(grip, 20)['右手']!;
        expect(record.kind, 'manual');
        expect(record.training!.force, 199);
        expect(record.history!.force, 300);
        expect(
          s.recordsFor(grip, 20, source: 'device')['右手']!.training,
          isNull,
        );
      });
    },
  );
  testWidgets(
    'only stale hand warned, editing removes notice and snapshot survives save',
    (tester) async {
      tester.view.physicalSize = const Size(375, 667);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final now = DateTime.now();
      await tester.runAsync(
        () => TrainingLog.use((s) {
          s.insert(1, measured(now.subtract(const Duration(days: 9)), 400));
          s.insert(2, measured(now.subtract(const Duration(days: 1)), 280));
          s.insert(
            3,
            measured(now.subtract(const Duration(days: 10)), 250, hand: '左手'),
          );
        }),
      );
      await tester.pumpWidget(const TrainingApp());
      await tester.tap(find.text('力量耐力间歇'));
      await tester.pumpAndSettle();
      expect(find.textContaining('左手近 7 天无可用基准').hitTestable(), findsOneWidget);
      expect(find.text('224'), findsOneWidget);
      expect(find.text('200'), findsOneWidget);
      await tester.enterText(find.byKey(const ValueKey('左手')), '210');
      await tester.pump();
      expect(find.textContaining('左手近 7 天无可用基准'), findsNothing);
      expect(find.text('MVC 250 N'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('include-warmup')));
      await tester.pump();
      await tester.tap(find.text('开始模拟训练'));
      await tester.pump();
      await tester.dragFrom(const Offset(340, 290), const Offset(-210, 0));
      await tester.pumpAndSettle();
      await tester.tap(find.text('保存并返回'));
      await tester.pumpAndSettle();
      final row = (await TrainingLog.readAll()).first;
      expect(row['trainingReferences']['右手']['kind'], 'weekPB');
      expect(row['trainingReferences']['右手']['sessionId'], 2);
      expect(row['trainingReferences']['左手']['kind'], 'targetOverride');
      expect(row['trainingReferences']['左手']['targetN'], 210);
    },
  );

  testWidgets(
    'historical fallback is visible for all four tasks and ignores the inactive hand',
    (tester) async {
      tester.view.physicalSize = const Size(375, 667);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final now = DateTime.now();
      await tester.runAsync(
        () => TrainingLog.use((s) {
          s.insert(
            1,
            measured(now.subtract(const Duration(days: 8)), 340, hand: '左手'),
          );
          s.insert(2, measured(now, 260));
        }),
      );
      await tester.pumpWidget(const TrainingApp());
      final nav = tester.state<NavigatorState>(find.byType(Navigator));
      for (final name in ['最大力量短拉', '力量耐力间歇', '持续耐力间歇', '轻负荷练习']) {
        await tester.tap(find.text(name));
        await tester.pumpAndSettle();
        final notice = find.textContaining('左手近 7 天无可用基准');
        expect(notice.hitTestable(), findsOneWidget, reason: name);
        if (name != '最大力量短拉') {
          await tester.tap(find.text('单手'));
          await tester.pumpAndSettle();
          expect(notice, findsNothing);
        }
        nav.pop();
        await tester.pumpAndSettle();
      }
    },
  );
  test(
    'confirmed weekly peak below historical updates reference until it expires',
    () async {
      final now = DateTime.now().subtract(const Duration(hours: 1));
      await TrainingLog.use((s) {
        s.insert(1, measured(now.subtract(const Duration(days: 14)), 400));
        s.insert(
          2,
          measured(now, 300)
            ..['task']['protocol'] = 'F80-platform-v1'
            ..['pulls'] = [
              {'hand': '右手', 'peakN': 300},
            ],
        );
        s.decide(2, '右手', true);
        final today = s.recordsFor(grip, 20)['右手']!;
        expect(today.training!.force, 300);
        expect(today.training!.origin, 'training');
        expect(today.history!.force, 400);
        final later = s.recordsFor(
          grip,
          20,
          now: now.add(const Duration(days: 8)),
        )['右手']!;
        expect(later.fallback, true);
        expect(later.training!.force, 400);
      });
    },
  );
}
