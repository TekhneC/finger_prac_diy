import 'dart:convert';

import 'interval_protocol.dart';
import 'session_report.dart';

/// Keep original device timestamps and signed kgf. Only the evaluation view
/// converts to relative milliseconds and newtons.
class ForceCsv {
  final points = <(int, double)>[];
  final gaps = <(int, int)>[];
  int peakIndex = 0;
  static const demo = 'assets/demo.csv';
  static int get gapUs => IntervalProtocol.catalog['csvGapUs'];
  ForceCsv(String text) {
    final lines = const LineSplitter().convert(
      text.trim().replaceFirst('\uFEFF', ''),
    );
    if (lines.length < 3 || lines.first.trim() != 't_us,force_kg') {
      throw const FormatException('需要 t_us,force_kg 表头和至少两行数据');
    }
    for (int i = 1; i < lines.length; i++) {
      final parts = lines[i].split(',');
      final t = int.tryParse(parts.first.trim(), radix: 10);
      final f = double.tryParse(parts.last);
      if (parts.length != 2 ||
          t == null ||
          t < 0 ||
          t > 9007199254740991 ||
          f == null ||
          !f.isFinite ||
          !(f * 9.80665).isFinite ||
          (points.isNotEmpty && t <= points.last.$1)) {
        throw FormatException('第 ${i + 1} 行格式错误或时间没有递增');
      }
      if (points.isNotEmpty) {
        if (t - points.last.$1 > gapUs) gaps.add((points.last.$1, t));
        if (f > points[peakIndex].$2) peakIndex = points.length;
      }
      points.add((t, f));
    }
  }
  int get start => points.first.$1;
  int get duration => points.last.$1 - start;
  Reading get peak => points[peakIndex];
  int indexAt(int elapsedUs) {
    int lo = 0, hi = points.length;
    while (hi - lo > 1) {
      final mid = (hi + lo) ~/ 2;
      if (points[mid].$1 - start <= elapsedUs) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  double? at(int elapsedUs) {
    final i = indexAt(elapsedUs);
    final p = points[i];
    if (elapsedUs < 0 || elapsedUs > duration) return null;
    if (p.$1 - start < elapsedUs &&
        i + 1 < points.length &&
        points[i + 1].$1 - p.$1 > gapUs) {
      return null;
    }
    return p.$2;
  }

  Iterable<Reading> get readings sync* {
    final num factor = IntervalProtocol.catalog['newtonsPerKg'];
    int last = -1;
    for (final (us, kg) in points) {
      final ms = (us - start) ~/ 1000;
      if (ms == last) continue;
      yield (ms, kg * factor);
      last = ms;
    }
  }
}
