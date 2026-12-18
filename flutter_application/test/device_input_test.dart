import 'dart:typed_data' show Endian;

import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_application/storage.dart';
import 'package:flutter_application/training/demo.dart';
import 'package:flutter_application/training/device_session.dart';
import 'package:flutter_application/training/force_input.dart';
import 'package:flutter_application/training_app.dart';
import 'package:flutter_test/flutter_test.dart';

Uint8List packet(List<ForcePoint> values) {
  final b = ByteData(values.length * 8 + 2)
    ..setUint8(0, 1)
    ..setUint8(1, values.length * 8);
  for (final (i, (us, kg)) in values.indexed) {
    b.setFloat32(2 + i * 8, kg, Endian.little);
    b.setUint32(6 + i * 8, us, Endian.little);
  }
  return b.buffer.asUint8List();
}

void main() {
  testWidgets('scan displays short keys and truncates long keys', (
    tester,
  ) async {
    final input = DynoInput()
      ..selected = true
      ..scanning = true;
    input.devices.addAll({'abc': '短', '12345678': '长'});
    await tester.pumpWidget(CupertinoApp(home: DevicePage(input)));
    expect(find.text('短 · abc'), findsOneWidget);
    expect(find.text('长 · 123456'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    input.dispose();
  });

  for (final action in ['lost', 'close', 'tare']) {
    testWidgets('synchronous $action stops the current BLE packet', (
      tester,
    ) async {
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        DynoInput.channel,
        (_) async => true,
      );
      final input = DynoInput()
        ..selected = true
        ..name = '测试设备';
      addTearDown(input.dispose);
      var count = 0;
      final subscription = input.readings.listen((_) {
        if (++count != 1) return;
        switch (action) {
          case 'lost':
            input.lost('连接中断');
          case 'close':
            input.close();
          case 'tare':
            input.tare();
        }
      });
      addTearDown(subscription.cancel);
      await input.handle(
        MethodCall('packet', packet([(0, 1.0), (100000, 2.0)])),
      );
      expect(count, 1);
      expect(input.connected, action == 'tare');
      expect(input.selected, action != 'close');
      expect(input.status, switch (action) {
        'lost' => '连接中断',
        'close' => '模拟模式',
        _ => '正在去皮，请保持空载',
      });
      if (action != 'tare') expect(input.force, isNull);
      await input.close();
    });
  }

  testWidgets('volume follows external resets and accumulates rapid presses', (
    tester,
  ) async {
    late MockStreamHandlerEventSink keys;
    tester.binding.defaultBinaryMessenger.setMockStreamHandler(
      const EventChannel('crimpquest/volume'),
      MockStreamHandler.inline(
        onListen: (_, sink) {
          keys = sink;
        },
      ),
    );
    final force = ValueNotifier<double>(100);
    addTearDown(force.dispose);
    await tester.pumpWidget(
      CupertinoApp(
        home: ValueListenableBuilder<double>(
          valueListenable: force,
          builder: (_, n, _) =>
              ManualForceBar(n, (value) => force.value = value),
        ),
      ),
    );
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    keys.success(1);
    keys.success(1);
    await tester.pump();
    expect(force.value, 150);
    force.value = 0;
    await tester.pump();
    keys.success(1);
    await tester.pump();
    expect(force.value, 25);
    for (final (external, displayed) in [(600.0, 500.0), (-1.0, 0.0)]) {
      force.value = external;
      await tester.pump();
      expect(
        tester.widget<CupertinoSlider>(find.byType(CupertinoSlider)).value,
        displayed,
      );
    }
    await tester.pumpWidget(const SizedBox());
  }, variant: TargetPlatformVariant.only(TargetPlatform.iOS));

  testWidgets('ignore stale device taps after loss, rescan and double tap', (
    tester,
  ) async {
    final calls = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      DynoInput.channel,
      (call) async {
        calls.add(call.method);
        return true;
      },
    );
    final input = DynoInput();
    await input.scan();
    await input.handle(const MethodCall('found', ['old', '旧设备']));
    await input.handle(const MethodCall('lost', '连接已失效'));
    await input.connect('old');
    expect(input.status, '连接已失效');
    await input.scan();
    await input.connect('old');
    expect(input.scanning, isTrue);
    await input.handle(const MethodCall('found', ['new', '新设备']));
    await input.connect('new');
    await input.connect('new');
    expect(input.name, '新设备');
    expect(calls.where((op) => op == 'connect'), hasLength(1));
    input.dispose();
  });

  testWidgets(
    'F80 skips simulator defaults, freezes two real targets and excludes interrupted PB',
    (tester) async {
      final input = DynoInput()
        ..selected = true
        ..connected = true
        ..stable = true
        ..name = 'test';
      await tester.pumpWidget(
        CupertinoApp(
          home: TrainingPage(project: Project.f80, input: input),
        ),
      );
      await tester.pumpAndSettle();
      for (final side in ['右手', '左手']) {
        final field = find.byKey(ValueKey(side));
        expect(
          tester
              .widget<EditableText>(
                find.byType(EditableText).at(side == '右手' ? 0 : 1),
              )
              .controller
              .text,
          isEmpty,
        );
        await tester.enterText(field, side == '右手' ? '200' : '160');
      }
      await tester.pump();
      await tester.tap(find.byKey(const ValueKey('include-warmup')));
      await tester.pump();
      await tester.tap(find.text('开始实测训练'));
      await tester.pump();
      expect(find.text('发力'), findsOneWidget);
      for (int i = 0; i <= 20; i++) {
        if (i == 10) {
          await tester.tap(find.text('暂停'));
          await tester.pump();
          await tester.tap(find.text('继续'));
          await tester.pump();
          // Even a gap below 250 ms must not count as active time.
          await input.handle(MethodCall('packet', packet([(950000, 20)])));
        }
        final us = i * 100000 + (i >= 10 ? 49000 : 0);
        await input.handle(MethodCall('packet', packet([(us, 20)])));
      }
      await input.handle(const MethodCall('lost', '指力计已断连'));
      await tester.pump();
      await tester.runAsync(() async {
        await TrainingLog.pending;
        final row = (await TrainingLog.readAll()).single;
        expect(row['samples'], 22);
        final data = await TrainingLog.use(
          (s) => Samples.decode(s.curve(row['id']).readAsBytesSync()).toList(),
        );
        expect(data[10].$1, 901000);
        expect(row['task']['targetsN'], {'右手': 200, '左手': 160});
        expect(row['task']['evaluation']['maxGapMs'], 250);
        expect(row['report']['task']['source'], 'ble');
        expect(row['report']['inBandMs'], 500);
        expect(await TrainingLog.use((s) => s.candidates(row['id'])), isEmpty);
      });
      await tester.pumpAndSettle();
      expect(find.text('训练后拉伸'), findsNothing);
      expect(find.text('训练结果'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      input.dispose();
    },
  );
  test(
    'signed kgf, little endian, wrap, reject corrupt packets atomically',
    () {
      final d = ProgressorDecoder();
      final result = d.decode(packet([(0xfffffff0, -1), (42, 2)]));
      expect(result, [(0xfffffff0, -9.80665), (0x10000002a, 19.6133)]);
      expect(() => d.decode(packet([(40, 1)])), throwsFormatException);
      expect(
        () => d.decode(packet([(43, 1), (44, double.nan)])),
        throwsFormatException,
      );
      expect(() => d.decode(Uint8List.fromList([1, 8])), throwsFormatException);
      expect(d.decode(packet([(43, 1)])).single.$1, 0x10000002b);
    },
  );
  test('pause excludes idle time and gap stops acquisition', () {
    final session = DeviceSession();
    expect(session.accept((30, 0)), isTrue);
    session.pause();
    expect(session.accept((30000000, 1)), isTrue);
    expect(session.elapsedUs, 1000);
    expect(session.accept((30250001, 1)), isFalse);
  });
  test('MVC and short pull keep sub-tick peaks and exclude end boundary', () {
    for (final mode in ['mvc', 'short']) {
      final s = DeviceSession();
      final d = Demo(mode, 1, '右手');
      for (int i = 0; i <= 1200; i++) {
        final f = i == 1200
            ? 700.0
            : i == 21
            ? 388.0
            : 40.0;
        s.accept((i * 5000, f));
        s.update(d, f);
      }
      if (mode == 'mvc') {
        expect(d.result, '峰值 388 N');
      } else {
        expect(d.short!.attempts.single['peakN'], 388);
      }
    }
  });
  test('light and hold use real input, not demo waveform', () {
    for (final mode in ['light', 'hold']) {
      final s = DeviceSession();
      final d = Demo(mode, 100, '右手');
      for (int i = 0; i <= 100; i++) {
        final f = i < 20 ? 120.0 : 11.0;
        s.accept((i * 100000, f));
        s.update(d, f);
      }
      if (mode == 'light') {
        expect(d.light!.records.single['meanN'], 32.8);
      } else {
        expect(d.result, contains('维持 2.0 秒'));
      }
    }
  });
  testWidgets(
    'device stream stable gate, tare, live disconnect preserves only measured samples',
    (tester) async {
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      final calls = <String>[];
      messenger.setMockMethodCallHandler(DynoInput.channel, (c) async {
        calls.add(c.method);
        return true;
      });
      final input = DynoInput();
      await input.scan();
      await input.handle(const MethodCall('found', ['123456', '测试设备']));
      await input.connect('123456');
      Future<void> send(int t, double kg) =>
          input.handle(MethodCall('packet', packet([(t, kg)])));
      for (int i = 0; i <= 10; i++) {
        await send(100000 * i, 0);
      }
      expect(input.ready, isTrue);
      await input.tare();
      expect(input.ready, isFalse);
      for (int i = 11; i <= 21; i++) {
        await send(100000 * i, 0);
        if (i < 19) expect(input.status, '正在去皮，请保持空载');
      }
      expect(input.status, '空载稳定');
      await tester.pumpWidget(
        CupertinoApp(
          home: TrainingPage(project: Project.live, input: input),
        ),
      );
      await send(2200000, 2);
      await send(2205000, -1);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await send(2705000, 1);
      await send(2710000, 2);
      await input.handle(const MethodCall('lost', '指力计已断连'));
      await tester.pump();
      await tester.runAsync(() async {
        await TrainingLog.pending;
        final row = (await TrainingLog.readAll()).single;
        expect(row['source'], 'ble');
        expect(row['interruption'], '指力计已断连');
        final data = await TrainingLog.use(
          (s) => Samples.decode(s.curve(row['id']).readAsBytesSync()).toList(),
        );
        expect(data, [
          (0, 19.6133),
          (5000, -9.80665),
          (6000, 9.80665),
          (11000, 19.6133),
        ]);
      });
      expect(calls, containsAllInOrder(['scan', 'connect', 'tare', 'close']));
      await tester.pumpWidget(const SizedBox());
      input.dispose();
      messenger.setMockMethodCallHandler(DynoInput.channel, null);
    },
  );
}
