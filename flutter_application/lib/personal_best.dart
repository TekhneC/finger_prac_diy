typedef Peak = ({
  String hand,
  String grip,
  int edge,
  double force,
  double? previous,
});

const trainingProtocols = {'short', 'F80-platform-v1', 'F60-platform-v1'};

/// A session can contribute at most one peak per hand.
Map<String, double> sessionPeaks(Map<String, dynamic> row) {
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
