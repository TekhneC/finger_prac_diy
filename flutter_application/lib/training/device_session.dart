import 'dart:math' as math;

import 'demo.dart';
import 'force_input.dart';
import 'force_csv.dart';

/// Active time follows the device. Paused notifications are discarded.
/// Raw points go to storage independently of the 100 ms display ticks.
class DeviceSession {
  int elapsedUs = 0;
  int? previous;
  bool _started = false;
  double? _peak, _last;
  int _holdStart = -1, _below = 0;
  int get ms => elapsedUs ~/ 1000;
  void pause() {
    previous = null;
  }

  bool accept(ForcePoint point) {
    if (previous != null) {
      final delta = point.$1 - previous!;
      if (delta <= 0 || delta > ForceCsv.gapUs) return false;
      elapsedUs += delta;
    } else if (_started) {
      elapsedUs += 1000;
    }
    _started = true;
    previous = point.$1;
    return true;
  }

  void update(Demo d, double n) {
    // Close the previous window before admitting the boundary sample.
    while (d.n < ms ~/ 100 && !d.done) {
      final value = _last!;
      final peak = _peak ?? value;
      _peak = null;
      advanceWindow(d, value, peak);
    }
    if (d.done) return;
    _last = n;
    _peak = math.max(_peak ?? n, n);
    d.force = n;
  }

  void advanceWindow(Demo d, double value, double peak) {
    if (d.mode == 'hold') {
      final tick = d.n++;
      if (_holdStart < 0 && value >= d.target) _holdStart = tick;
      _below = _holdStart >= 0 && value < d.target * .9 ? _below + 1 : 0;
      d.phase = _holdStart < 0
          ? '建立拉力'
          : _below > 0
          ? '低于下限'
          : '维持目标';
      if (_below >= 20) {
        d.done = true;
        d.result =
            '维持 ${((tick + 1 - _below - _holdStart) / 10).toStringAsFixed(1)} 秒 · 目标 ${d.target.round()} N';
      }
      d.force = value;
      d.trace.add(value);
      if (d.trace.length > 160) d.trace.removeAt(0);
    } else {
      d.advance(
        (d.n + 1) * 100,
        measured: d.mode == 'mvc' || d.mode == 'short' ? peak : value,
      );
    }
  }
}
