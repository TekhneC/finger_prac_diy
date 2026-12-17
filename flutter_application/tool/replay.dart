import 'dart:convert';
import 'dart:io';

import 'package:flutter_application/training/interval_protocol.dart';
import 'package:flutter_application/training/session_report.dart';
import 'package:flutter_application/training/force_csv.dart';
import 'package:flutter_application/training/flow.dart';

Fields fixtureReport(Fields data) {
  final id = data['id'];
  final task = TrainingTask({
    if (data['csv'] == true) 'source': 'csv',
    ...jsonDecode(File('../shared/tasks/$id.json').readAsStringSync())
        as Fields,
    ...?data['task'] as Fields?,
  });
  final actions = (data['actions'] as List? ?? []).cast<Fields>();
  final int? stop = data['stopMs'];
  final last = task.schedule(actions).last;
  final int end = stop ?? last['startMs'] + last['durationMs'];
  Iterable<Reading> generated() sync* {
    for (int t = 0; t <= end; t += 100) {
      num? force = data['forceN'];
      for (final range in data['segments'] ?? []) {
        if (t >= range[0] && t < range[1]) force = range[2];
      }
      if (force != null) yield (t, force.toDouble());
    }
  }

  final samples = data['csv'] == true
      ? ForceCsv(File(ForceCsv.demo).readAsStringSync()).readings
      : generated();
  return task.replay(samples, actions: actions, stopMs: stop);
}

void main() {
  IntervalProtocol.load(File(IntervalProtocol.asset).readAsStringSync());
  final cases = jsonDecode(
    File('../shared/replays/sessions.json').readAsStringSync(),
  );
  final reports = {for (final c in cases) c['name']: fixtureReport(c)};
  final flows = jsonDecode(
    File('../shared/replays/flows.json').readAsStringSync(),
  );
  for (final f in flows) {
    reports[f['name']] = trainingFlow(reports[f['session']]!, f);
  }
  stdout.writeln(jsonEncode(reports));
}
