import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_application/training/force_input.dart';
import 'package:flutter_application/training_app.dart';
import 'package:flutter_application/training/session_report.dart';
import 'package:flutter_test/flutter_test.dart';

import 'device_input_test.dart' show packet;

Future<void> tap(WidgetTester t, String label) async {
  final button = find.text(label);
  await t.ensureVisible(button);
  await t.pump();
  await t.tap(button);
  await t.pump();
}

Future<void> open(WidgetTester t, Project project, [DynoInput? input]) async {
  await t.pumpWidget(
    CupertinoApp(
      home: TrainingPage(project: project, input: input),
    ),
  );
  await t.pumpAndSettle();
}

Future<void> settleRoute(WidgetTester t) async {
  await t.pump();
  await t.pump(const Duration(milliseconds: 600));
  await t.pump();
}

void main() {
  for (final (project, seconds) in [
    (Project.short, 2152),
    (Project.light, 595),
    (Project.f80, 1719),
    (Project.f60, 1602),
  ]) {
    testWidgets('${project.name} full training saves once before stretch', (
      t,
    ) async {
      await open(t, project);
      if (project == Project.f60 || project == Project.f80) {
        for (final side in ['右手', '左手']) {
          await t.enterText(find.byKey(ValueKey(side)), '200');
        }
        await t.pump();
      }
      if (project == Project.light) {
        expect(find.byKey(const ValueKey('include-warmup')), findsNothing);
        await tap(t, '开始模拟训练');
      } else {
        await tap(t, '开始模拟训练');
        await t.pump(const Duration(seconds: 21));
        expect(find.textContaining('右手 · 第 1'), findsOneWidget);
        await tap(t, '暂停热身');
        await t.pump(const Duration(seconds: 10));
        expect(find.textContaining('热身已暂停'), findsOneWidget);
        await tap(t, '继续热身');
        await t.pump(const Duration(seconds: 180));
        expect(find.textContaining('左手 · 第 1'), findsOneWidget);
        await t.pump(const Duration(seconds: 159));
        await tap(t, '开始正式训练');
      }
      await t.pump(Duration(seconds: seconds));
      await settleRoute(t);
      expect(find.text('训练后拉伸'), findsOneWidget);
      expect(find.text('03:00'), findsOneWidget);
      final before = (await TrainingLog.readAll()).single;
      expect(before['report']['status'], 'complete');
      expect(before['report']['elapsedMs'], seconds * 1000);
      await tap(t, '暂停计时');
      await t.pump(const Duration(seconds: 10));
      expect(find.text('03:00'), findsOneWidget);
      await tap(t, '继续计时');
      await t.pump(const Duration(seconds: 180));
      expect(find.text('拉伸时间到'), findsOneWidget);
      await tap(t, '完成拉伸');
      await settleRoute(t);
      expect((await TrainingLog.readAll()).single, before);
      await t.pumpWidget(const SizedBox());
    });
  }

  testWidgets('exit warmup without saving, then stop early and skip stretch', (
    t,
  ) async {
    await open(t, Project.f60);
    await t.enterText(find.byKey(const ValueKey('右手')), '180');
    await tap(t, '单手');
    await tap(t, '开始模拟训练');
    await settleRoute(t);
    await t.binding.handlePopRoute();
    await t.pumpAndSettle();
    expect(await TrainingLog.readAll(), isEmpty);
    await tap(t, '开始模拟训练');
    await settleRoute(t);
    await tap(t, '跳过热身，开始正式训练');
    await t.pump(const Duration(seconds: 4));
    await tap(t, '结束并保存');
    await settleRoute(t);
    expect(find.text('训练后拉伸'), findsOneWidget);
    await tap(t, '跳过拉伸');
    await settleRoute(t);
    expect((await TrainingLog.readAll()).single['report']['status'], 'partial');
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('light single skips warmup and supports exiting stretch', (
    t,
  ) async {
    await open(t, Project.light);
    await tap(t, '单手');
    await tap(t, '开始模拟训练');
    await t.pump(const Duration(seconds: 580));
    await settleRoute(t);
    expect(find.text('训练后拉伸'), findsOneWidget);
    await t.binding.handlePopRoute();
    await settleRoute(t);
    expect(find.text('训练后拉伸'), findsNothing);
    expect(
      (await TrainingLog.readAll()).single['report']['completedPulls'],
      20,
    );
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('F80 mock BLE warmup gap and peak stay outside report and PB', (
    t,
  ) async {
    final input = DynoInput()
      ..selected = true
      ..connected = true
      ..stable = true
      ..name = 'test';
    addTearDown(input.dispose);
    await open(t, Project.f80, input);
    await tap(t, '单手');
    await t.enterText(find.byKey(const ValueKey('右手')), '300');
    await t.pump();
    await tap(t, '开始实测训练');
    await settleRoute(t);
    Future<void> send(int ms, double kg) =>
        input.handle(MethodCall('packet', packet([(ms * 1000, kg)])));
    await send(0, 0);
    await send(300, 0);
    await t.pump();
    expect(find.textContaining('采样中断'), findsOneWidget);
    for (int i = 400; i <= 1500; i += 100) {
      await send(i, 0);
    }
    await tap(t, '继续热身');
    for (int i = 0; i <= 180000; i += 100) {
      await send(1600 + i, i == 22000 ? 100 : 0);
    }
    await t.pump(const Duration(milliseconds: 100));
    await tap(t, '开始正式训练');
    await settleRoute(t);
    for (int i = 0; i <= 5000; i += 100) {
      await send(181700 + i, 20);
    }
    await tap(t, '结束并保存');
    await settleRoute(t);
    expect(find.text('训练后拉伸'), findsOneWidget);
    await input.handle(const MethodCall('lost', '断开'));
    await t.pump();
    final row = (await TrainingLog.readAll()).single;
    expect(row['samples'], 51);
    expect(row['report']['pulls'].single['peakN'], closeTo(196.133, 0.001));
    expect(row['interruption'], isNull);
    final peaks = await TrainingLog.use((s) => s.candidates(row['id']));
    expect(peaks.single.force, 196.1);
    final direct = TrainingTask(row['report']['task']).replay([
      for (int ms = 0; ms <= 5000; ms += 100) (ms, 20 * 9.80665),
    ], stopMs: 5000);
    expect(row['report'], direct);
    await tap(t, '跳过拉伸');
    await settleRoute(t);
    expect((await TrainingLog.readAll()).single['id'], row['id']);
    await t.pumpWidget(const SizedBox());
  });
}
