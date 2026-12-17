import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_application/training/light.dart';
import 'package:flutter_application/training/demo.dart';
import 'package:flutter_application/training_app.dart';
import 'package:cupertino_ui/cupertino_ui.dart';

void main() {
  test('manual stop keeps partial above-limit time only once', () {
    final plan = LightPlan('右手', false, {'右手': 200});
    plan.tick(0, 0, forceN: 110);
    plan.tick(1, 0, forceN: 100);
    plan.finish();
    plan.finish();
    expect(plan.records.single['aboveMs'], 100);
    expect(plan.records.single['durationMs'], 200);
    expect(plan.records.single['meanN'], 105);
    expect(plan.records.single['interrupted'], true);
  });
  test('light has only a strict upper alert and keeps the 40% cue', () {
    final plan = LightPlan('右手', true, {'右手': 200});
    expect(plan.reference, 80);
    expect(plan.upperN, 100);
    expect(plan.snapshot['upperPct'], 50);
    for (int i = 0; i < 100; i++) {
      plan.tick(
        i,
        0,
        forceN: i < 2
            ? 101
            : i == 2
            ? 100
            : 0,
      );
      expect(plan.overLimit, i < 2);
    }
    expect(plan.records.single['aboveMs'], 200);
    expect(plan.records.single.containsKey('lowerN'), false);
    for (int i = 100; i < 250; i++) {
      plan.tick(i, 0, forceN: 200);
      expect(plan.overLimit, false);
    }
    expect(plan.upperN, isNull);
    expect(plan.records.last.containsKey('aboveMs'), false);
  });
  test('final light pull freezes grip and exposes separate switch timing', () {
    for (final dual in [false, true]) {
      final plan = LightPlan('右手', dual, {});
      expect(plan.snapshot['switchMs'], dual ? 5000 : null);
      expect(plan.snapshot['restMs'], 20000);
      final last = (plan.total - 1) * plan.cycle + 99;
      for (var i = 0; i <= last; i++) {
        plan.tick(i, 0);
      }
      expect(plan.done, true);
      expect(plan.tick(last + 1, 0), 0);
      expect(plan.tick(last + plan.cycle, 0), 0);
      expect(plan.grip, LightPlan.stages.last.$1);
      expect(plan.records, hasLength(plan.total));
    }
  });

  testWidgets('light references stay with each hand across mode changes', (
    tester,
  ) async {
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('轻负荷练习'));
    await tester.pumpAndSettle();
    final left = find.byKey(const ValueKey('light-左手'));
    final right = find.byKey(const ValueKey('light-右手'));
    expect(tester.getCenter(left).dx, lessThan(tester.getCenter(right).dx));
    await tester.enterText(left, '250');
    await tester.enterText(right, '300');
    await tester.pumpAndSettle();
    for (final mode in ['左手先练', '单手', '双手交替']) {
      await tester.ensureVisible(find.text(mode));
      await tester.pumpAndSettle();
      await tester.tap(find.text(mode));
      await tester.pumpAndSettle();
      expect(find.text('参考约 100.0 N'), findsOneWidget);
      if (mode == '单手') {
        expect(right, findsNothing);
      } else {
        expect(tester.getCenter(left).dx, lessThan(tester.getCenter(right).dx));
        expect(find.text('参考约 120.0 N'), findsOneWidget);
      }
    }
  });
  test('alternation preserves 20 seconds idle per hand and four-finger references across grips', () {
    final plan = LightPlan('左手', true, {'左手': 200, '右手': 300});
    final d = Demo('light', 0, '左手', plan: plan);
    d.advance(10100);
    expect(plan.records.single['referenceN'], 80);
    expect(plan.resting, true);
    expect(plan.side, '右手');
    expect(plan.reference, 120);
    d.advance(176000);
    expect(plan.grip, '三指开放握');
    expect(plan.reference, 80);
    d.advance(595000);
    expect(d.done, true);
    expect(d.pulls.length, 40);
    for (final hand in ['右手', '左手']) {
      final rows = plan.records.where((r) => r['hand'] == hand).toList();
      expect(rows.length, 20);
      for (final (grip, count) in LightPlan.stages) {
        expect(rows.where((r) => r['grip'] == grip).length, count);
      }
      for (int i = 1; i < 20; i++) {
        expect(
          (rows[i]['startMs'] as int) - (rows[i - 1]['startMs'] as int),
          30000,
        );
      }
    }
  });
  testWidgets('guided light preview uses entered hand-specific reference', (
    tester,
  ) async {
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('轻负荷练习'));
    await tester.pumpAndSettle();
    expect(find.text('固定握法'), findsNothing);
    expect(find.byType(CupertinoTextField), findsNWidgets(2));
    await tester.enterText(find.byKey(const ValueKey('右手')), '300');
    await tester.pump();
    expect(find.textContaining('参考约 120.0 N'), findsOneWidget);
    await tester.ensureVisible(find.text('开始模拟训练'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('开始模拟训练'));
    await tester.pump();
    expect(find.textContaining('参考约 120.0 N'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
