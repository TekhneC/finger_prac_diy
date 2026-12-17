typedef Peak = ({
  String hand,
  String grip,
  int edge,
  double force,
  double? previous,
  double? previousWeek,
  bool lifetime,
});

const trainingProtocols = {'short', 'F80-platform-v1', 'F60-platform-v1'};

/// A session can contribute at most one peak per hand.
Map<String, double> sessionPeaks(Map<String, dynamic> row) {
  if (row['interruption'] != null) return {};
  if (row['source'] == 'ble' && row['report']?['pulls'] is List) {
    row = {
      ...row,
      'attempts': row['report']['pulls'],
      'pulls': row['report']['pulls'],
    };
  }
  final task = row['task'] as Map;
  final protocol = task['protocol'];
  final peaks = <String, double>{};
  void add(Object? hand, Object? value) {
    if (hand is! String ||
        !const ['右手', '左手'].contains(hand) ||
        value is! num ||
        !value.isFinite ||
        value <= 0) {
      return;
    }
    final force = double.parse(value.toStringAsFixed(1));
    if (force > (peaks[hand] ?? 0)) peaks[hand] = force;
  }

  if (protocol == 'mvc' && row['mvcComplete'] == true) {
    add(task['hand'], row['peakN']);
  } else if (trainingProtocols.contains(protocol)) {
    final pulls = row[protocol == 'short' ? 'attempts' : 'pulls'];
    if (pulls is List) {
      for (final p in pulls.whereType<Map>()) {
        add(p['hand'] ?? task['hand'], p['peakN']);
      }
    }
  }
  return peaks;
}

/// PB and prescription eligibility are independent. Compute the rolling window
/// from original sessions so importing a backup never renews a stale peak.
class ForceMark {
  const ForceMark(this.force, this.at, this.origin, {this.sessionId});
  final double force;
  final DateTime at;
  final String origin;
  final int? sessionId;

  bool newerOrStronger(ForceMark? other) =>
      other == null ||
      force > other.force ||
      (force == other.force && at.isAfter(other.at));

  Map<String, Object> snapshot(String kind) => {
    'kind': kind,
    'forceN': force,
    'measuredAt': at.toUtc().toIso8601String(),
    'origin': origin,
    'sessionId': ?sessionId,
  };
}

class HandRecords {
  ForceMark? history, week, eligibleHistory, eligibleWeek, manual;
  ForceMark? get training => eligibleWeek ?? eligibleHistory ?? manual;
  bool get fallback => eligibleWeek == null && eligibleHistory != null;
  String get kind => eligibleWeek != null
      ? 'weekPB'
      : fallback
      ? 'historyPB'
      : 'manual';
  void add(ForceMark mark, DateTime now, {required bool eligible}) {
    if (mark.at.isAfter(now)) return;
    final recent = now.difference(mark.at) <= const Duration(days: 7);
    if (mark.newerOrStronger(history)) history = mark;
    if (recent && mark.newerOrStronger(week)) week = mark;
    if (!eligible) return;
    if (mark.newerOrStronger(eligibleHistory)) eligibleHistory = mark;
    if (recent && mark.newerOrStronger(eligibleWeek)) eligibleWeek = mark;
  }
}
