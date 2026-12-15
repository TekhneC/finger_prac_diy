import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_application/training/demo.dart';

void main() {
  test('Simulated protocols finish on their last sample', () {
    for (final (mode, ms, count) in [
      ('critical', 240000, 24),
      ('light', 580000, 20),
      ('mvc', 6000, 0),
      ('rfd', 3000, 0),
      ('hold', 23000, 0),
    ]) {
      final d = Demo(mode, 180, '右手')..advance(ms - 1);
      expect(d.done, isFalse, reason: mode);
      d.advance(ms);
      expect(d.done, isTrue, reason: mode);
      expect(d.pulls.length, count);
    }
  });
}
