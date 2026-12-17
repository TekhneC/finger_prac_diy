import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:path_provider/path_provider.dart';
import 'package:sqlite3/sqlite3.dart';

import 'personal_best.dart';

typedef Json = Map<String, dynamic>;

// CQ01, then little-endian elapsed microseconds and force in newtons.
class Samples {
  final _data = BytesBuilder()..add(ascii.encode('CQ01'));
  void add(int us, double force) {
    final b = ByteData(16)
      ..setInt64(0, us, Endian.little)
      ..setFloat64(8, force, Endian.little);
    _data.add(b.buffer.asUint8List());
  }

  Uint8List bytes() => _data.toBytes();
  // Keep the first reading per millisecond, as in live evaluation and CSV.
  // Raw samples retain their original microsecond timestamps.
  static Iterable<(int, double)> reportReadings(Uint8List bytes) sync* {
    int last = -1;
    for (final (us, force) in decode(bytes)) {
      final ms = us ~/ 1000;
      if (ms == last) continue;
      yield (ms, force);
      last = ms;
    }
  }

  static Iterable<(int, double)> decode(Uint8List bytes) sync* {
    if (bytes.length % 16 != 4 || ascii.decode(bytes.sublist(0, 4)) != 'CQ01') {
      throw const FormatException('曲线格式错误');
    }
    final data = ByteData.sublistView(bytes);
    int last = -1;
    for (int i = 4; i < bytes.length; i += 16) {
      final t = data.getInt64(i, Endian.little),
          f = data.getFloat64(i + 8, Endian.little);
      if (t < 0 || t < last || !f.isFinite) throw const FormatException('采样无效');
      yield (t, f);
      last = t;
    }
  }
}

class TrainingLog {
  static Future<Directory> Function() documents =
      getApplicationDocumentsDirectory;
  static Future<Directory> get directory async =>
      Directory('${(await documents()).path}/CrimpQuest/training');
  static final failed = <int, Json>{};
  static Future<void>? _pending;
  static Future<void> get pending => _pending ?? Future.value();
  static Future<void> save(Json record, int id) {
    final write = pending.then((_) => use((s) => s.insert(id, record)));
    final queued = write.then<void>(
      (_) {
        failed.remove(id);
      },
      onError: (Object error) {
        failed[id] = record;
      },
    );
    _pending = queued;
    queued.then((_) {
      if (identical(_pending, queued)) _pending = null;
    });
    return write;
  }

  static Future<T> use<T>(T Function(Store) fn) async {
    final dir = await directory;
    dir.createSync(recursive: true);
    final db = sqlite3.open('${dir.path}/sessions.sqlite');
    try {
      final store = Store(db, dir);
      return fn(store);
    } finally {
      db.dispose();
    }
  }

  static Future<List<Json>> readAll() => use((s) => s.rows());

  static Future<int> clearLocalData() async {
    await pending;
    final leftovers = await use((s) => s.clearLocalData());
    failed.clear();
    return leftovers;
  }
}

class Store {
  Store(this.db, this.dir) {
    final version = db.userVersion;
    if (version > 1) throw StateError('数据库版本较新');
    if (version == 0) {
      db.execute('''
 BEGIN;
 CREATE TABLE sessions(id INTEGER PRIMARY KEY, started TEXT NOT NULL, protocol TEXT, hand TEXT, grip TEXT, edge INTEGER, source TEXT, elapsed INTEGER, target REAL, summary TEXT NOT NULL, samples INTEGER NOT NULL);
 CREATE INDEX conditions ON sessions(hand,grip,edge,protocol,started);
 CREATE TABLE profile(id INTEGER PRIMARY KEY CHECK(id=1),name TEXT,kg REAL);
 CREATE TABLE baselines(hand TEXT,grip TEXT,edge INTEGER,measured INTEGER,force REAL CHECK(force>0),PRIMARY KEY(hand,grip,edge,measured));
 CREATE TABLE plans(protocol TEXT PRIMARY KEY,parameters TEXT NOT NULL);
 PRAGMA user_version=1;
 COMMIT;
 ''');
    }
    db.execute(
      'CREATE INDEX IF NOT EXISTS best_conditions ON sessions(source,grip,edge,protocol)',
    );
    // Mark only after all readable legacy files have been processed.
    if (db
        .select(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='legacy_imported'",
        )
        .isEmpty) {
      migrate();
      db.execute('CREATE TABLE legacy_imported(completed INTEGER)');
    }
  }
  final Database db;
  final Directory dir;
  File curve(int id) => File('${dir.path}/$id.cq');
  int clearLocalData() {
    // Keep the migration marker so a leftover legacy file cannot reappear.
    db.execute('BEGIN IMMEDIATE');
    try {
      for (final table in ['sessions', 'baselines', 'plans', 'profile']) {
        db.execute('DELETE FROM $table');
      }
      db.execute('COMMIT');
    } catch (_) {
      db.execute('ROLLBACK');
      rethrow;
    }
    final owned = RegExp(r'^-?\d+\.(cq(\.tmp)?|json)$');
    var leftovers = 0;
    for (final file in dir.listSync(followLinks: false).whereType<File>()) {
      if (!owned.hasMatch(file.uri.pathSegments.last)) continue;
      try {
        file.deleteSync();
      } on FileSystemException {
        leftovers++;
      }
    }
    return leftovers;
  }

  bool has(int id) =>
      db.select('SELECT 1 FROM sessions WHERE id=?', [id]).isNotEmpty;
  void migrate() {
    for (final file in dir.listSync().whereType<File>()) {
      final name = file.uri.pathSegments.last;
      if (!name.endsWith('.json')) continue;
      final id = int.tryParse(name.split('.').first);
      if (id == null || has(id)) continue;
      try {
        final row = jsonDecode(file.readAsStringSync());
        if (row is! Json ||
            row['task'] is! Map ||
            row['startedAt'] is! String ||
            row['startedAt'].length < 16 ||
            DateTime.tryParse('${row['startedAt']}') == null) {
          continue;
        }
        final recent = row['recentSamplesN'];
        if (recent is List &&
            recent.isNotEmpty &&
            recent.every((n) => n is num)) {
          final samples = Samples();
          final dt = (row['samplePeriodMs'] as int?) ?? 100;
          final end = (row['elapsedMs'] as int?) ?? recent.length * dt;
          if (dt <= 0 || end < 0) continue;
          for (final (i, f) in recent.indexed) {
            samples.add(
              (end - (recent.length - 1 - i) * dt).clamp(0, end) * 1000,
              (f as num).toDouble(),
            );
          }
          row['_bytes'] = samples.bytes();
          row.remove('recentSamplesN');
        }
        row['legacy'] = true;
        insert(id, row);
      } on FormatException {
        continue;
      } on TypeError {
        continue;
      }
    }
  }

  void insert(int id, Json data) {
    final row = Json.of(data);
    final bytes = row.remove('_bytes') as Uint8List?;
    final task = row['task'] as Map;
    final summary = jsonEncode(row);
    if (has(id)) return;
    try {
      if (bytes != null) {
        final file = curve(id);
        final tmp = File('${file.path}.tmp');
        tmp.writeAsBytesSync(bytes, flush: true);
        tmp.renameSync(file.path);
      }
      db.execute('INSERT INTO sessions VALUES(?,?,?,?,?,?,?,?,?,?,?)', [
        id,
        row['startedAt'],
        task['protocol'],
        task['hand'],
        task['grip'],
        task['edgeMm'],
        row['source'],
        row['elapsedMs'],
        task['targetN'],
        summary,
        bytes == null ? 0 : (bytes.length - 4) ~/ 16,
      ]);
    } catch (_) {
      if (bytes != null && !has(id)) discardCurve(id);
      rethrow;
    }
  }

  void discardCurve(int id) {
    for (final f in [curve(id), File('${curve(id).path}.tmp')]) {
      if (f.existsSync()) f.deleteSync();
    }
  }

  List<Json> rows() => [
    for (final r in db.select(
      'SELECT id,summary,samples FROM sessions ORDER BY id DESC',
    ))
      {
        ...jsonDecode(r['summary']) as Json,
        'id': r['id'],
        'samples': r['samples'],
      },
  ];
  void _recoverMvc(int id, Json row) {
    if (row['task']['protocol'] != 'mvc' ||
        row.containsKey('mvcComplete') ||
        row['elapsedMs'] != 6000 ||
        row['samplePeriodMs'] != 100 ||
        row['legacy'] == true ||
        row['reason'] is! String ||
        !row['reason'].startsWith('峰值')) {
      return;
    }
    try {
      final points = Samples.decode(curve(id).readAsBytesSync()).toList();
      if (points.length != 60 || points.last.$1 != 5900000) return;
      row['mvcComplete'] = true;
      row['peakN'] = points.map((p) => p.$2).reduce((a, b) => a > b ? a : b);
      db.execute('UPDATE sessions SET summary=? WHERE id=?', [
        jsonEncode(row),
        id,
      ]);
    } on FormatException {
      return;
    } on FileSystemException {
      return;
    }
  }

  DateTime? _measurementTime(Json row) {
    final stamp = row['startedAtUtc'];
    return (stamp is String ? DateTime.tryParse(stamp) : null) ??
        DateTime.tryParse(row['startedAt'] ?? '');
  }

  // PB decisions live with the original session so backup and restore are lossless.
  Map<String, HandRecords> recordsFor(
    String grip,
    int edge, {
    String source = 'simulated',
    DateTime? now,
  }) {
    final time = now ?? DateTime.now();
    final result = {
      for (final h in ['右手', '左手']) h: HandRecords(),
    };
    for (final r in db.select(
      "SELECT id,summary FROM sessions WHERE source=? AND grip=? AND edge=? AND (protocol='mvc' OR summary LIKE '%acceptedPB%')",
      [source, grip, edge],
    )) {
      final Json row = jsonDecode(r['summary']);
      final at = _measurementTime(row);
      if (at == null || at.isAfter(time)) continue;
      _recoverMvc(r['id'], row);
      final mvc = row['task']['protocol'] == 'mvc';
      for (final e in sessionPeaks(row).entries) {
        if (!mvc &&
            !(row['acceptedPB'] is List && row['acceptedPB'].contains(e.key))) {
          continue;
        }
        final eligible =
            !(row['recordOnly'] is List && row['recordOnly'].contains(e.key));
        result[e.key]!.add(
          ForceMark(e.value, at, mvc ? 'mvc' : 'training', sessionId: r['id']),
          time,
          eligible: eligible,
        );
      }
    }
    // Legacy manual values were entered in the simulator.
    if (source == 'simulated') {
      for (final entry in result.entries) {
        final row = db.select(
          'SELECT force,measured FROM baselines WHERE hand=? AND grip=? AND edge=? AND measured<=? ORDER BY measured DESC LIMIT 1',
          [entry.key, grip, edge, time.microsecondsSinceEpoch],
        ).firstOrNull;
        if (row != null) {
          entry.value.manual = ForceMark(
            (row['force'] as num).toDouble(),
            DateTime.fromMicrosecondsSinceEpoch(row['measured']),
            'manual',
          );
        }
      }
    }
    return result;
  }

  Map<String, double> bests(
    String grip,
    int edge, {
    String source = 'simulated',
  }) => {
    for (final e in recordsFor(grip, edge, source: source).entries)
      if (e.value.history case final mark?) e.key: mark.force,
  };

  Json _record(int id) => jsonDecode(
    db.select('SELECT summary FROM sessions WHERE id=?', [
      id,
    ]).single['summary'],
  );
  List<Peak> candidates(int id) {
    final row = _record(id);
    final task = row['task'];
    if (!trainingProtocols.contains(task['protocol'])) return [];
    final now = DateTime.now();
    final at = _measurementTime(row);
    if (at == null || at.isAfter(now)) return [];
    final records = recordsFor(
      task['grip'],
      task['edgeMm'],
      source: row['source'],
      now: now,
    );
    final results = <Peak>[];
    for (final e in sessionPeaks(row).entries) {
      if ((row['declinedPB'] as List? ?? []).contains(e.key) ||
          (row['acceptedPB'] as List? ?? []).contains(e.key)) {
        continue;
      }
      final history = records[e.key]!.history?.force;
      final week = records[e.key]!.week?.force;
      final lifetime = e.value > (history ?? 0);
      if (!lifetime &&
          (now.difference(at) > const Duration(days: 7) ||
              e.value <= (week ?? 0))) {
        continue;
      }
      results.add((
        hand: e.key,
        grip: task['grip'] as String,
        edge: task['edgeMm'] as int,
        force: e.value,
        previous: history,
        previousWeek: week,
        lifetime: lifetime,
      ));
    }
    return results;
  }

  void decide(int id, String hand, bool accept, {bool useForTraining = true}) {
    if (!candidates(id).any((p) => p.hand == hand)) return;
    final row = _record(id);
    final key = accept ? 'acceptedPB' : 'declinedPB';
    row[key] = [...?row[key] as List?, hand];
    if (accept && !useForTraining) {
      row['recordOnly'] = [...?row['recordOnly'] as List?, hand];
    }
    db.execute('UPDATE sessions SET summary=? WHERE id=?', [
      jsonEncode(row),
      id,
    ]);
  }

  void includeMvc(int id, bool include) {
    final row = _record(id);
    final task = row['task'];
    if (task['protocol'] != 'mvc' || row['mvcComplete'] != true) {
      throw StateError('需要完整 MVC 测试');
    }
    if (include) {
      row.remove('recordOnly');
    } else {
      row['recordOnly'] = [task['hand']];
    }
    db.execute('UPDATE sessions SET summary=? WHERE id=?', [
      jsonEncode(row),
      id,
    ]);
  }

  double? baseline(String hand, String grip, int edge) {
    final r = db.select(
      'SELECT force FROM baselines WHERE hand=? AND grip=? AND edge=? ORDER BY measured DESC LIMIT 1',
      [hand, grip, edge],
    );
    return r.isEmpty ? null : r.first['force'] as double;
  }

  void remember(String hand, String grip, int edge, double force) {
    db.execute('INSERT OR REPLACE INTO baselines VALUES(?,?,?,?,?)', [
      hand,
      grip,
      edge,
      DateTime.now().microsecondsSinceEpoch,
      force,
    ]);
  }

  Json? plan(String key) {
    final r = db.select('SELECT parameters FROM plans WHERE protocol=?', [key]);
    return r.isEmpty ? null : jsonDecode(r.first['parameters']);
  }

  void setPlan(String key, Json settings) => db.execute(
    'INSERT OR REPLACE INTO plans VALUES(?,?)',
    [key, jsonEncode(settings)],
  );
  Json get profile =>
      db.select('SELECT name,kg FROM profile').firstOrNull ?? {};
  void setProfile(String name, double? kg) =>
      db.execute('INSERT OR REPLACE INTO profile VALUES(1,?,?)', [name, kg]);
}

extension Backup on Store {
  String backup({void Function(int id)? onCurveSkipped}) {
    final records = rows();
    for (final r in records) {
      if (r['samples'] > 0) {
        final int id = r['id'];
        try {
          final bytes = curve(id).readAsBytesSync();
          if (Samples.decode(bytes).length != r['samples']) {
            throw const FormatException();
          }
          r['curve'] = base64Encode(bytes);
          continue;
        } on FileSystemException {
          // Keep the summary even if the file is missing or unreadable.
        } on FormatException {
          // Corrupt bytes must not invalidate the other records.
        }
        r['samples'] = 0;
        onCurveSkipped?.call(id);
      }
    }
    return jsonEncode({
      'format': 'CrimpQuest-1',
      'records': records,
      'profile': profile,
      'plans': db.select('SELECT * FROM plans').toList(),
      'baselines': db.select('SELECT * FROM baselines').toList(),
    });
  }

  int restore(String content) {
    final data = jsonDecode(content);
    if (data['format'] != 'CrimpQuest-1') throw const FormatException();
    final created = <int>[];
    var count = 0;
    db.execute('BEGIN IMMEDIATE');
    try {
      for (final Json r in data['records']) {
        final int id = r.remove('id');
        if (has(id)) continue;
        final int n = r.remove('samples');
        final String? curve = r.remove('curve');
        if (n < 0 ||
            r['startedAt'] is! String ||
            r['startedAt'].length < 16 ||
            DateTime.tryParse(r['startedAt']) == null ||
            r['task'] is! Map ||
            (r['task']['targetN'] != null && r['task']['targetN'] is! num)) {
          throw const FormatException();
        }
        r.remove('_bytes');
        if (n > 0) {
          final bytes = base64Decode(curve!);
          if (Samples.decode(bytes).length != n) throw const FormatException();
          r['_bytes'] = bytes;
        }
        insert(id, r);
        if (n > 0) created.add(id);
        count++;
      }
      for (final Json b in data['baselines']) {
        final num force = b['force'];
        if (force <= 0 || !force.isFinite) throw const FormatException();
        db.execute('INSERT OR IGNORE INTO baselines VALUES(?,?,?,?,?)', [
          b['hand'],
          b['grip'],
          b['edge'],
          b['measured'],
          force,
        ]);
      }
      for (final Json p in data['plans']) {
        final Json params = jsonDecode(p['parameters']);
        final int reps = params['reps'], sets = params['sets'];
        if (reps < 1 || reps > 24 || sets < 1 || sets > 6) {
          throw const FormatException();
        }
        db.execute('INSERT OR IGNORE INTO plans VALUES(?,?)', [
          p['protocol'],
          p['parameters'],
        ]);
      }
      final Json info = data['profile'];
      if (info.isNotEmpty) {
        final kg = info['kg'];
        if (info['name'] is! String ||
            (kg != null && (kg is! num || !kg.isFinite || kg <= 0))) {
          throw const FormatException();
        }
        if (profile.isEmpty) setProfile(info['name'], kg?.toDouble());
      }
      db.execute('COMMIT');
      return count;
    } catch (_) {
      db.execute('ROLLBACK');
      for (final id in created) {
        discardCurve(id);
      }
      rethrow;
    }
  }
}
