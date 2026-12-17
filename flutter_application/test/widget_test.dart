import 'package:flutter_application/training_app.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:cupertino_ui/cupertino_ui.dart';

void main() {
  testWidgets(
    'horizontal control drags stay on hold and target survives condition changes',
    (tester) async {
      await tester.pumpWidget(const TrainingApp());
      await tester.tap(find.text('定力耐力测试'));
      await tester.pumpAndSettle();
      final input = find.byType(CupertinoTextField);
      await tester.enterText(input, '215');
      for (final control in [input, find.text('右手')]) {
        await tester.ensureVisible(control);
        await tester.pumpAndSettle();
        await tester.drag(control, const Offset(-160, 0));
        await tester.pumpAndSettle();
        expect(input, findsOneWidget);
      }
      for (final (field, choice) in [('边缘深度', '15'), ('握法', '四指开放握')]) {
        await tester.tap(find.text(field).first);
        await tester.pumpAndSettle();
        await tester.tap(find.text(choice).last);
        await tester.pumpAndSettle();
        expect(
          tester.widget<CupertinoTextField>(input).controller!.text,
          '215',
        );
      }
    },
  );

  testWidgets('left swipe cannot silently end a paused or active session', (
    tester,
  ) async {
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('轻负荷练习'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('开始模拟训练'));
    await tester.pump();
    for (final label in ['暂停', '继续']) {
      await tester.dragFrom(const Offset(350, 280), const Offset(-200, 0));
      await tester.pumpAndSettle();
      expect(find.text('保存并返回'), findsOneWidget);
      await tester.tap(find.text('留在本页'));
      await tester.pumpAndSettle();
      expect(find.text(label), findsOneWidget);
      if (label == '暂停') {
        await tester.ensureVisible(find.text(label));
        await tester.tap(find.text(label));
        await tester.pump();
      }
    }
    await tester.dragFrom(const Offset(350, 280), const Offset(-200, 0));
    await tester.pumpAndSettle();
    await tester.tap(find.text('保存并返回'));
    await tester.pumpAndSettle();
    expect(find.text('训练后拉伸'), findsOneWidget);
    final before = (await TrainingLog.readAll()).single;
    await tester.tap(find.text('跳过拉伸'));
    await tester.pumpAndSettle();
    expect(find.text('测试与训练'), findsOneWidget);
    final saved = (await TrainingLog.readAll()).single;
    expect(saved, before);
    expect(saved['task']['protocol'], 'light');
    expect(saved['report']['schema'], 'cq.report/1');
    expect(saved['report']['task']['id'], 'light');
    expect(saved['report']['status'], 'partial');
    expect(saved['report']['elapsedMs'], saved['elapsedMs']);
  });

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
      if (p == Project.light) {
        // The original swipe started inside the right-hand maximum field.
        final right = find.byKey(const ValueKey('light-右手'));
        await tester.drag(right, const Offset(-200, 0));
        await tester.pumpAndSettle();
        expect(find.text('模拟拉力'), findsOneWidget);
      }
      await tester.dragFrom(const Offset(380, 510), const Offset(-200, 0));
      await tester.pumpAndSettle();
      expect(find.text('测试与训练'), findsOneWidget, reason: p.name);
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
