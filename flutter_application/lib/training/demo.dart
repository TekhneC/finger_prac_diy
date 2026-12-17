import 'light.dart';
import 'short_pull.dart';

import 'dart:math' as math;

// 100 ms display ticks. Hardware provides measured values for each tick.
class Demo {
  Demo(
    this.mode,
    this.target,
    this.hand, {
    LightPlan? plan,
    Map<String, double> shortMaxima = const {},
  }) : light = mode == "light" ? plan ?? LightPlan(hand, false, {}) : null,
       short = mode == 'short' ? ShortPull(shortMaxima) : null;
  final LightPlan? light;
  final ShortPull? short;
  final String mode, hand;
  final double target;
  final trace = <double>[];
  final pulls = <double>[];
  int n = 0;
  bool done = false;
  String phase = '发力', result = '';
  double force = 0;
  void advance(
    int ms, {
    double? measured,
    void Function(int, double)? onSample,
  }) {
    while (!done && n < ms ~/ 100) {
      final i = n++;
      final wave = math.sin(i / 5);
      switch (mode) {
        case 'live':
          phase = '实时测力';
          force = measured ?? (120 + 80 * wave);
        case 'mvc':
          force = measured ?? (math.min(300.0, i * 8.0) + wave * 3);
          if (n == 60) {
            result = '峰值 ${math.max(force, trace.reduce(math.max)).round()} N';
          }
        case 'rfd':
          phase = i < 10 ? '稳定预拉' : '快速发力';
          force = 20 + math.min(260.0, math.max(0, i - 10) * 90.0);
          if (n == 30) {
            final delta = trace[12] - trace[10];
            result =
                '前 200 ms 增量 ${delta.round()} N · 平均 ${(delta / .2).round()} N/s';
          }
        case 'hold':
          force =
              target *
              (i < 10
                  ? i / 10
                  : i < 210
                  ? 1.02 + .02 * wave
                  : .8);
          phase = i < 10
              ? '建立拉力'
              : i < 210
              ? '维持目标'
              : '低于下限';
          if (n == 230) result = '维持 20 秒 · 目标 ${target.round()} N';
        case 'light':
          final l = light!;
          if (i % l.cycle == 0) trace.clear();
          force = l.tick(i, wave, forceN: measured);
          phase = l.phase;
          if (l.records.length > pulls.length) {
            pulls.add(l.records.last['meanN'] as double);
          }
          if (l.done) {
            result = l.dual ? '左右手各完成 20 次' : '完成 20 次轻负荷练习';
          }
        case 'critical':
          const cycle = 100, length = 70;
          final pos = i % cycle;
          final rep = i ~/ cycle + 1;
          phase =
              '第 $rep 次 · ${pos < length ? "发力" : "放松"} ${(((pos < length ? length : cycle) - pos) / 10).ceil()} 秒';
          force = pos < length ? (300 - 6.0 * rep) + 3 * wave : 0;
          if (pos == length - 1) {
            pulls.add(
              (trace.reversed.take(length - 1).fold(force, (a, b) => a + b)) /
                  length,
            );
          }
          if (n == 2400) {
            result =
                '临界力 ${(pulls.skip(21).reduce((a, b) => a + b) / 3).round()} N · 末 3 轮均值';
          }

        case 'short':
          final p = short!;
          if (i * 100 == p.start) trace.clear();
          force = p.tick(
            (hand, t) =>
                measured ??
                (hand == '右手' ? 290 : 280) * math.min(1.0, (t + 100) / 1000) +
                    wave * 3,
          );
          phase = '${p.label} · ${p.phase}';
          if (p.attempts.length > pulls.length) pulls.add(p.peak);
          if (p.done) {
            result = '完成 2 组 · 左右手各 12 次';
          }
      }
      onSample?.call(i * 100000, force);
      trace.add(force);
      if (trace.length > 160) trace.removeAt(0);
      done = result.isNotEmpty;
    }
  }
}
