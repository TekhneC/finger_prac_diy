import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_application/storage.dart';
import 'package:flutter_application/training_app.dart';
import 'package:flutter_test/flutter_test.dart';

// Exercise the app theme and the in-flight title/back-label tween on both legs.
Future<void> frames(WidgetTester t) async {
  await t.pump();
  for (var i = 0; i < 10; i++) {
    await t.pump(const Duration(milliseconds: 50));
    expect(t.takeException(), isNull);
  }
}

Future<void> enter(WidgetTester t, Finder button, String title) async {
  await t.ensureVisible(button);
  await t.pump();
  await t.tap(button);
  await frames(t);
  expect(find.text(title), findsWidgets);
}

Future<void> back(WidgetTester t, String title) async {
  await t.binding.handlePopRoute();
  await frames(t);
  expect(find.text(title), findsWidgets);
}

void main() {
  final ios = TargetPlatformVariant.only(TargetPlatform.iOS);

  testWidgets('history to data, replay and curve in both directions', (
    t,
  ) async {
    final samples = Samples()
      ..add(0, 1)
      ..add(100000, 2);
    await TrainingLog.save({
      'startedAt': '2026-12-16T10:00:00',
      'source': 'simulated',
      'elapsedMs': 100,
      'task': {'protocol': 'live', 'hand': '右手', 'edgeMm': 20, 'grip': '四指半扣'},
      '_bytes': samples.bytes(),
    }, 123);
    await t.pumpWidget(const TrainingApp());
    await enter(t, find.text('记录'), '训练记录');
    await enter(t, find.text('数据'), '个人资料与数据');
    await enter(t, find.text('CSV 拉力回放'), '拉力回放');
    await back(t, '个人资料与数据');
    await back(t, '训练记录');
    await enter(t, find.textContaining('查看曲线'), '拉力曲线');
    await back(t, '训练记录');
    await back(t, '测试与训练');
  }, variant: ios);

  testWidgets('device and live replay in both directions', (t) async {
    await t.pumpWidget(const TrainingApp());
    await enter(t, find.textContaining('设备 ·'), '测力设备');
    await back(t, '测试与训练');
    await enter(t, find.text('实时测力'), '实时测力');
    await enter(t, find.text('CSV 拉力回放'), '拉力回放');
    await back(t, '实时测力');
    await back(t, '测试与训练');
  }, variant: ios);

  for (final p in [Project.short, Project.f80, Project.f60]) {
    testWidgets('${p.name} warmup back and skip with app theme', (t) async {
      await t.pumpWidget(const TrainingApp());
      await enter(t, find.text(p.label), p.label);
      if (p != Project.short) {
        for (final side in ['右手', '左手']) {
          await t.enterText(find.byKey(ValueKey(side)), '200');
        }
        await t.pump();
      }
      await enter(t, find.text('开始模拟训练'), '专项热身');
      await back(t, p.label);
      await enter(t, find.text('开始模拟训练'), '专项热身');
      await enter(t, find.text('跳过热身，开始正式训练'), p.label);
      expect(find.text('暂停'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
    }, variant: ios);
  }
}
