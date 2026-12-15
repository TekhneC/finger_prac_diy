import 'dart:io';

import 'package:flutter_application/training_app.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('save, reopen, ignore damaged file and retry failed write', () async {
    final root = await Directory.systemTemp.createTemp('grip-test');
    final original = TrainingLog.documents;
    addTearDown(() async {
      TrainingLog.documents = original;
      await root.delete(recursive: true);
    });
    TrainingLog.documents = () async => root;
    final record = {
      'task': {'protocol': 'live'},
      'startedAt': DateTime.now().toIso8601String(),
      'recentSamplesN': [20, 30],
    };
    await TrainingLog.save(record, 1);
    final dir = await TrainingLog.directory;
    await File('${dir.path}/bad.json').writeAsString('{');
    expect(
      (await TrainingLog.readAll()).single,
      containsPair("startedAt", record["startedAt"]),
    );
    TrainingLog.documents = () async => throw FileSystemException();
    await expectLater(
      TrainingLog.save(record, 2),
      throwsA(isA<FileSystemException>()),
    );
    await TrainingLog.pending;
    TrainingLog.documents = () async => root;
    await TrainingLog.save(TrainingLog.failed[2]!, 2);
    await TrainingLog.pending;
    expect(TrainingLog.failed, isEmpty);
    expect(await TrainingLog.readAll(), hasLength(2));
  });

  testWidgets('live measurement is visible in history after saving', (
    tester,
  ) async {
    Future<void> waitForIo(Finder target) async {
      for (var i = 0; i < 100 && target.evaluate().isEmpty; i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 10)),
        );
        await tester.pump();
      }
    }

    final root = (await tester.runAsync(
      () => Directory.systemTemp.createTemp('grip-ui'),
    ))!;
    final original = TrainingLog.documents;
    addTearDown(() async {
      TrainingLog.documents = original;
      await root.delete(recursive: true);
    });
    TrainingLog.documents = () async => root;
    await tester.pumpWidget(const TrainingApp());
    await tester.tap(find.text('实时测力'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('保存本次测力'));

    await tester.pump();
    await waitForIo(find.text("演示记录已保存到本机"));
    await tester.pumpAndSettle();
    expect(find.text('演示记录已保存到本机'), findsOneWidget);
    await tester.tap(find.text('返回列表'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('记录'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    await waitForIo(find.textContaining("末次"));
    await tester.pumpAndSettle();
    expect(find.textContaining('末次'), findsOneWidget);
  });
}
