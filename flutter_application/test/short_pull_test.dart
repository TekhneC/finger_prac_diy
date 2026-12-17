import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_application/training/short_pull.dart';
import 'package:flutter_application/training/demo.dart';

void main() {
  test('85% is inclusive for a single peak and never shortens an attempt', () {
    final p = ShortPull({'右手': 200, '左手': 300});
    expect(p.parameters['lowerPct'], 85);
    for (int i = 0; i < 260; i++) {
      p.tick((_, ms) => ms == 100 ? 170 : 0);
    }
    expect(p.attempts.first['lowerN'], 170);
    expect(p.attempts.first['met'], true);
    expect(p.attempts.first['durationMs'], 6000);
    expect(p.attempts.last['lowerN'], 255);
    expect(p.attempts.last['met'], false);
    expect(p.attempts.last.containsKey('upperN'), false);
    expect(p.attempts.last['startMs'], 20000);
  });
  test('no baseline, even zero force lasts six seconds', () {
    final p = ShortPull();
    for (int i = 0; i < 59; i++) {
      p.tick((_, _) => 0);
    }
    expect(p.pulling, true);
    p.tick((_, _) => 0);
    expect(p.attempts.single['peakN'], 0);
    expect(p.attempts.single.containsKey('met'), false);
    expect(p.start - p.now, 14000);
  });
  test('varying effort leaves both starts anchored; 5 min between sets', () {
    final p = ShortPull();
    while (!p.done && p.now < 2200000) {
      p.tick(
        (hand, t) => hand == '左手'
            ? 180
            : p.round.isOdd
            ? 260
            : 300,
      );
    }
    expect(p.attempts.length, 24);
    for (final (i, a) in p.attempts.indexed) {
      final base = i < 12 ? 0 : 1226000;
      expect(
        a['startMs'],
        base + (i % 12 ~/ 2) * 180000 + (i.isOdd ? 20000 : 0),
      );
      expect(a['durationMs'], 6000);
    }
    expect(p.now, 2152000);
  });
  test('fixed duration demo, no extra final rest', () {
    final d = Demo('short', 0, '双手')..advance(2152000);
    expect(d.done, true);
    expect(d.n, 21520);
    expect(d.pulls.length, 24);
  });
}
