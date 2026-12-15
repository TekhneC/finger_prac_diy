import 'package:flutter_application/training_app.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:cupertino_ui/cupertino_ui.dart';

void main() {
  testWidgets('All seven visible projects fit and swipe left to return', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const TrainingApp());
    expect(find.text("力量发展速率"), findsNothing);
    expect(find.text("临界力"), findsNothing);
    for (final p in const [
      Project.mvc,
      Project.hold,
      Project.live,
      Project.short,
      Project.f80,
      Project.f60,
      Project.light,
    ]) {
      final tile = find.text(p.label);
      expect(tile.hitTestable(), findsOneWidget);
      expect(tester.getBottomLeft(tile).dy, lessThan(788));
      await tester.tap(tile);
      await tester.pumpAndSettle();
      expect(find.text('模拟拉力'), findsOneWidget);
      await tester.dragFrom(const Offset(280, 510), const Offset(-200, 0));
      await tester.pumpAndSettle();
      expect(find.text('测试与训练'), findsOneWidget);
    }
    await tester.tap(find.text("记录"));
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pump(const Duration(milliseconds: 500));
    await tester.dragFrom(const Offset(280, 510), const Offset(-200, 0));
    await tester.pumpAndSettle();
    expect(find.text("测试与训练"), findsOneWidget);
  });

  testWidgets(
    'compact iPhone keeps the final project and primary action visible',
    (tester) async {
      tester.view.physicalSize = const Size(375, 667);
      tester.view.devicePixelRatio = 1;
      tester.view.padding = const FakeViewPadding(top: 20);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(const TrainingApp());
      await tester.pumpAndSettle();
      final light = find.text('轻负荷练习').hitTestable();
      expect(light, findsOneWidget);
      await tester.tap(light);
      await tester.pumpAndSettle();
      expect(find.text('开始模拟训练').hitTestable(), findsOneWidget);
    },
  );
}
