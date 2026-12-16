import 'package:flutter_test/flutter_test.dart';
import 'package:cupertino_ui/cupertino_ui.dart';

import 'package:flutter_application/training_app.dart';

void main() {
  testWidgets('early MVC result omits the repetition count', (tester) async {
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('最大指力测试').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('开始模拟评估'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await tester.ensureVisible(find.text('结束并保存'));
    await tester.tap(find.text('结束并保存'));
    await tester.pumpAndSettle();
    expect(find.text('提前结束'), findsOneWidget);
    expect(find.textContaining('已完成 0 次'), findsNothing);
  });

  testWidgets('requires both targets without MVC and uses each directly', (
    tester,
  ) async {
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('力量耐力间歇').first);
    await tester.pumpAndSettle();
    expect(find.text('暂无基准'), findsNWidgets(2));
    expect(find.textContaining('目标带'), findsNothing);
    for (final field in tester.widgetList<EditableText>(
      find.byType(EditableText),
    )) {
      expect(field.controller.text, isEmpty);
    }
    await tester.enterText(find.byKey(const ValueKey('右手')), '200.5');
    await tester.pump();
    await tester.tap(find.text('开始模拟训练'));
    await tester.pump();
    expect(find.text('专项热身'), findsNothing);
    await tester.enterText(find.byKey(const ValueKey('左手')), '240');
    await tester.pump();
    expect(find.textContaining('–'), findsNothing);
    expect(find.textContaining('掉力提醒线'), findsNothing);
    await tester.ensureVisible(find.text('开始模拟训练'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('include-warmup')));
    await tester.pump();
    await tester.tap(find.text('开始模拟训练'));
    await tester.pump();
    expect(find.text('发力'), findsOneWidget);
    expect(find.text('188.0–213.0 N · 起力'), findsOneWidget);
    expect(find.text('目标 200.5 N'), findsOneWidget);
    await tester.tap(find.text('提前结束本组'));
    await tester.pump();
    expect(find.text('换至左手'), findsOneWidget);
    expect(find.text('目标 240 N'), findsOneWidget);
    expect(find.text('掉力提醒线 210 N'), findsOneWidget);
    await tester.ensureVisible(find.text('暂停'));
    await tester.tap(find.text('暂停'));
    await tester.pump();
    expect(find.text('已暂停'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('left-first keeps each target when toggling single hand', (
    tester,
  ) async {
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('力量耐力间歇'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('右手')), '240');
    await tester.enterText(find.byKey(const ValueKey('左手')), '220');
    await tester.tap(find.text('左手先练'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('单手'));
    await tester.pumpAndSettle();
    expect(find.text('220'), findsOneWidget);
    expect(find.text('240'), findsNothing);
    await tester.tap(find.text('按组交替'));
    await tester.pumpAndSettle();
    expect(find.text('240'), findsOneWidget);
    expect(find.textContaining('–'), findsNothing);
    expect(find.textContaining('掉力提醒线'), findsNothing);
    await tester.ensureVisible(find.text('开始模拟训练'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('include-warmup')));
    await tester.pump();
    await tester.tap(find.text('开始模拟训练'));
    await tester.pump();
    expect(find.text('目标 220 N'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
