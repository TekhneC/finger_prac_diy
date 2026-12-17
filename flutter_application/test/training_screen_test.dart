import 'package:flutter_test/flutter_test.dart';
import 'package:cupertino_ui/cupertino_ui.dart';

import 'package:flutter_application/training_app.dart';

void main() {
  testWidgets('opens a real task and updates its target from the baseline', (
    tester,
  ) async {
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('力量耐力间歇').first);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('右手')), '250');
    await tester.pump();
    expect(find.text('目标 200 N'), findsOneWidget);
    expect(find.text('187.5–212.5 N'), findsOneWidget);
    await tester.ensureVisible(find.text('开始模拟训练'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('开始模拟训练'));
    await tester.pump();
    expect(find.text('发力'), findsOneWidget);
    expect(find.text('187.5–212.5 N · 起力'), findsOneWidget);
    expect(find.text('掉力提醒线 175 N'), findsOneWidget);
    await tester.tap(find.text('提前结束本组'));
    await tester.pump();
    expect(find.text('换至左手'), findsOneWidget);
    expect(find.text('掉力提醒线 210 N'), findsOneWidget);
    await tester.ensureVisible(find.text('暂停'));
    await tester.tap(find.text('暂停'));
    await tester.pump();
    expect(find.text('已暂停'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('left-first keeps each baseline when toggling single hand', (
    tester,
  ) async {
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('力量耐力间歇'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('左手')), '220');
    await tester.tap(find.text('左手先练'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('单手'));
    await tester.pumpAndSettle();
    expect(find.text('目标 176 N'), findsOneWidget);
    expect(find.text('目标 240 N'), findsNothing);
    await tester.tap(find.text('按组交替'));
    await tester.pumpAndSettle();
    expect(find.text('目标 240 N'), findsOneWidget);
    await tester.ensureVisible(find.text('开始模拟训练'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('开始模拟训练'));
    await tester.pump();
    expect(find.text('掉力提醒线 154 N'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
