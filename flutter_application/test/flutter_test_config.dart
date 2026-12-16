import 'dart:async';
import 'dart:io';

import 'package:flutter_application/storage.dart';
import 'package:flutter_application/training/interval_protocol.dart';
import 'package:flutter_test/flutter_test.dart';

Future<void> testExecutable(FutureOr<void> Function() testMain) async {
  IntervalProtocol.load(File(IntervalProtocol.asset).readAsStringSync());
  final original = TrainingLog.documents;
  late Directory root;
  setUp(() {
    root = Directory.systemTemp.createTempSync('cq-suite');
    TrainingLog.documents = () async => root;
  });
  tearDown(() {
    TrainingLog.documents = original;
    root.deleteSync(recursive: true);
  });
  await testMain();
}
