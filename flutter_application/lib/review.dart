import 'training/session_report.dart';

String sourceLabel(Object? source) => switch (source) {
  'ble' => '蓝牙实测',
  'simulated' => '模拟拉力',
  'csv' => 'CSV',
  _ => '来源未知',
};

Map<String, String> dimensions(Fields row) {
  final task = row['task'];
  return {
    '项目': row['project'] ?? task['protocol'],
    '来源': sourceLabel(row['source']),
    '手别': '${task["hand"]}',
    '握法': '${task["grip"]}',
    '边深': '${task["edgeMm"]} mm',
  };
}

bool matchesHistory(Fields row, Map<String, String> filters) {
  final values = dimensions(row);
  return filters.entries.every(
    (e) => e.key == '手别'
        ? values[e.key]!.contains(e.value)
        : values[e.key] == e.value,
  );
}

// Compare only complete MVC tests of one hand under identical conditions.
List<String> mvcTrends(List<Fields> rows) {
  final groups = <(String, String, String, String), List<Fields>>{};
  for (final r in rows) {
    final t = r['task'];
    if (t['protocol'] != 'mvc' ||
        r['mvcComplete'] != true ||
        r['peakN'] is! num ||
        r['peakN'] <= 0) {
      continue;
    }
    final key = (
      sourceLabel(r['source']),
      '${t["hand"]}',
      '${t["grip"]}',
      '${t["edgeMm"]} mm',
    );
    (groups[key] ??= []).add(r);
  }
  final lines = <String>[];
  for (final e in groups.entries) {
    if (e.value.length < 2) continue;
    final (source, hand, grip, depth) = e.key;
    final recent = e.value.take(5).toList().reversed;
    lines.add(
      '$source · $hand · $grip · $depth\n${recent.map((r) => r["peakN"].toStringAsFixed(1)).join(" → ")} N',
    );
  }
  return lines;
}

List<String> setSummaries(List<Fields> pulls) {
  final groups = <(String, int), List<Fields>>{};
  for (final p in pulls) {
    if (p['set'] == null) continue;
    (groups[(p['hand'] as String, p['set'] as int)] ??= []).add(p);
  }
  return [for (final e in groups.entries) _setLine(e.key, e.value)];
}

String _setLine((String, int) key, List<Fields> rows) {
  int sum(String field) =>
      rows.fold<int>(0, (n, r) => n + (r[field] as int? ?? 0));
  final hit = sum('inBandMs'), valid = hit + sum('aboveMs') + sum('belowMs');
  final peaks = [
    for (final r in rows)
      if (r['reason'] == 'complete' && r['peakN'] is num) r['peakN'] as num,
  ];
  return [
    '${key.$1} · 第 ${key.$2} 组',
    if (valid > 0) '达标 ${(100 * hit / valid).toStringAsFixed(1)}%',
    if (peaks.length > 1 && peaks.first > 0)
      '首末次峰值变化 ${((peaks.last / peaks.first - 1) * 100).toStringAsFixed(1)}%',
    if (sum('missingMs') > 0) '缺失 ${sum("missingMs")} ms',
  ].join(' · ');
}

String curveCsv(List<(int, double)> points) {
  final csv = StringBuffer('t_us,force_kg\n');
  for (final (us, n) in points) {
    csv.writeln('$us,${n / 9.80665}');
  }
  return csv.toString();
}
