import 'dart:io';
import 'dart:convert';

import 'package:flutter_application/storage.dart';
import 'package:flutter_application/training/demo.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late Directory root;
  final original = TrainingLog.documents;
  setUp(() async {
    root = await Directory.systemTemp.createTemp('cq-archive');
    TrainingLog.documents = () async => root;
  });
  tearDown(() async {
    TrainingLog.documents = original;
    await root.delete(recursive: true);
  });
  final record = {
    'startedAt': '2026-12-14T15:00:00',
    'task': {
      'protocol': 'critical',
      'hand': '右手',
      'edgeMm': 20,
      'grip': '四指半扣',
    },
  };
  test('old records migrate once without deleting originals', () async {
    final dir = await (await TrainingLog.directory).create(recursive: true);
    final old = File('${dir.path}/123.json');
    await old.writeAsString(
      jsonEncode({
        ...record,
        'recentSamplesN': [30, 50],
        'elapsedMs': 5000,
      }),
    );
    await File('${dir.path}/124.json').writeAsString('{');
    expect((await TrainingLog.readAll()).single['legacy'], true);
    expect((await TrainingLog.readAll()).single['samples'], 2);
    expect(old.existsSync(), true);
  });
  test(
    'full curve, profile, keyed baselines and plans survive export and merge',
    () async {
      final samples = Samples();
      final demo = Demo('critical', 0, '右手')
        ..advance(240000, onSample: samples.add);
      expect(demo.trace.length, 160);
      await TrainingLog.save({...record, '_bytes': samples.bytes()}, 100);
      final backup = await TrainingLog.use((s) {
        s.setProfile('A', 65);
        s.remember('右手', '四指半扣', 20, 275);
        s.setPlan('f80', {'sets': 2, 'reps': 8});
        return s.backup();
      });
      TrainingLog.documents = () async => Directory('${root.path}/second');
      await TrainingLog.use((s) {
        expect(s.restore(backup), 1);
        s.setProfile('B', 70);
        expect(s.restore(backup), 0);
        expect(s.profile['name'], 'B');
        expect(s.baseline('左手', '四指半扣', 20), null);
        expect(s.baseline('右手', '四指半扣', 20), 275);
        expect(s.plan('f80')?['sets'], 2);
        expect(s.rows().single['samples'], 2400);
        expect(s.curve(100).readAsBytesSync(), samples.bytes());
        expect(
          Samples.decode(s.curve(100).readAsBytesSync()).last.$1,
          239900000,
        );
      });
    },
  );
  test(
    'backup keeps summaries and healthy curves when other files fail',
    () async {
      final bytes = (Samples()..add(0, 120)).bytes();
      for (final id in [1, 2, 3, 4]) {
        await TrainingLog.save({...record, '_bytes': bytes}, id);
      }
      final skipped = <int>[];
      final backup = await TrainingLog.use((s) {
        s.curve(1).deleteSync();
        s.curve(2).writeAsBytesSync([0, 1]);
        s.curve(3).writeAsBytesSync(Samples().bytes());
        final content = s.backup(onCurveSkipped: skipped.add);
        expect(s.rows().every((r) => r['samples'] == 1), isTrue);
        return content;
      });
      expect(skipped, unorderedEquals([1, 2, 3]));
      TrainingLog.documents = () async => Directory('${root.path}/restored');
      await TrainingLog.use((s) {
        expect(s.restore(backup), 4);
        expect(s.rows().map((r) => r['samples']), [1, 0, 0, 0]);
        expect(s.curve(4).readAsBytesSync(), bytes);
      });
    },
  );

  test('non-positive profile weights roll back imported sessions', () async {
    await TrainingLog.use((s) {
      for (final weight in [0, -2]) {
        final data = jsonDecode(s.backup());
        data['profile'] = {'name': 'A', 'kg': weight};
        data['records'] = [
          {...record, 'id': 1, 'samples': 0},
        ];
        expect(() => s.restore(jsonEncode(data)), throwsFormatException);
        expect(s.rows(), isEmpty);
      }
    });
  });
  test('invalid import rolls back sessions', () async {
    await TrainingLog.use((s) {
      final invalid = jsonEncode({
        'format': 'CrimpQuest-1',
        'records': [
          {
            ...record,
            'id': 1,
            'samples': 1,
            'curve': base64Encode((Samples()..add(0, 30)).bytes()),
          },
          {...record, 'id': 2, 'samples': 1, 'curve': 'AAAA'},
        ],
      });
      expect(() => s.restore(invalid), throwsFormatException);
      expect(s.rows(), isEmpty);
      expect(s.curve(1).existsSync(), false);
    });
  });
}
