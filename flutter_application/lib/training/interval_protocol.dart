import 'dart:convert';
import 'dart:math' as math;

/// Shared with the web replay adapter. Percentages refer to this hand's baseline.
class IntervalProtocol {
  static late final Map<String, dynamic> catalog;
  static const asset = 'assets/interval_protocol.json';
  static late final IntervalProtocol f80, f60;

  static void load(String source) {
    final json = jsonDecode(source) as Map<String, dynamic>;
    catalog = json;
    OneSidedRules.load(json);
    f80 = IntervalProtocol._(json, 'F80');
    f60 = IntervalProtocol._(json, 'F60');
  }

  IntervalProtocol._(Map<String, dynamic> root, this.id)
    : sets = root[id]['sets'],
      repetitions = root[id]['repetitions'],
      setRestMs = root[id]['setRestMs'],
      switchMs = root[id]['switchMs'],
      sharedRestMs = root[id]['sharedRestMs'],
      version = root['version'],
      status = root['status'],
      maxGapMs = root['maxGapMs'],
      targetPct = root[id]['targetPct'],
      lowerPct = root[id]['lowerPct'],
      upperPct = root[id]['upperPct'],
      rampMs = root[id]['rampMs'],
      floorPct = root[id]['floorPct'],
      warningMs = root[id]['warningMs'],
      pullMs = root[id]['pullMs'],
      restMs = root[id]['restMs'] {
    if (sets < 1 ||
        repetitions < 1 ||
        setRestMs < 0 ||
        switchMs < 0 ||
        sharedRestMs < 0 ||
        version.isEmpty ||
        maxGapMs <= 0 ||
        lowerPct <= 0 ||
        lowerPct > targetPct ||
        targetPct > upperPct ||
        upperPct > 100 ||
        rampMs < 0 ||
        rampMs >= pullMs ||
        restMs < 0 ||
        (floorPct == null) != (warningMs == null) ||
        (floorPct != null &&
            (floorPct! <= 0 || floorPct! > lowerPct || warningMs! <= 0))) {
      throw FormatException('Invalid interval protocol $id');
    }
  }

  final String version, status, id;
  final int sets, repetitions, setRestMs, switchMs, sharedRestMs;
  final int maxGapMs, rampMs, pullMs, restMs;
  final num targetPct, lowerPct, upperPct;
  final num? floorPct;
  final int? warningMs;

  ForceBand band(double mvc) => ForceBand(
    mvc * lowerPct / 100,
    mvc * targetPct / 100,
    mvc * upperPct / 100,
    floorPct == null ? null : mvc * floorPct! / 100,
  );

  Map<String, Object> snapshot() => {
    'id': id,
    'version': version,
    'status': status,
    'maxGapMs': maxGapMs,
    'targetPct': targetPct,
    'lowerPct': lowerPct,
    'upperPct': upperPct,
    'rampMs': rampMs,
    'pullMs': pullMs,
    'restMs': restMs,
    if (floorPct != null) ...{'floorPct': floorPct!, 'warningMs': warningMs!},
  };
}

class ForceBand {
  const ForceBand(this.lower, this.target, this.upper, this.floor);
  final double lower, target, upper;
  final double? floor;
  String get range =>
      '${lower.toStringAsFixed(1)}–${upper.toStringAsFixed(1)} N';
  String classify(double force) => force < lower
      ? 'below'
      : force > upper
      ? 'above'
      : 'inBand';
}

/// Only consecutive, close samples define a measured interval. The last
/// sample may extend to the pull boundary but never across a long gap.
class PullEvaluation {
  PullEvaluation({this.gapMs});
  final int? gapMs;
  int? lastMs, lowSince, firstWarningMs;
  double? lastForce;
  final times = {'below': 0, 'above': 0, 'inBand': 0};

  void account(int end, int start, IntervalProtocol rules, ForceBand band) {
    final last = lastMs;
    if (last == null || end - last > (gapMs ?? rules.maxGapMs)) return;
    final dt = end - math.max<int>(start + rules.rampMs, last);
    if (dt > 0) times.update(band.classify(lastForce!), (value) => value + dt);
  }

  bool sample(
    int t,
    double force,
    int start,
    IntervalProtocol rules,
    ForceBand band,
  ) {
    account(t, start, rules, band);
    if (lastMs == null || t - lastMs! > (gapMs ?? rules.maxGapMs)) {
      lowSince = null;
    }
    lastMs = t;
    lastForce = force;
    if (band.floor == null ||
        t - start < rules.rampMs ||
        force >= band.floor!) {
      lowSince = null;
      return false;
    }
    lowSince ??= t;
    if (t - lowSince! < rules.warningMs!) return false;
    firstWarningMs ??= t;
    return true;
  }

  Map<String, Object?> finish(
    int end,
    int start,
    IntervalProtocol rules,
    ForceBand band,
  ) {
    account(end, start, rules, band);
    final measured = times.values.reduce((a, b) => a + b);
    return {
      'lowerN': band.lower,
      'upperN': band.upper,
      for (final entry in times.entries) '${entry.key}Ms': entry.value,
      'missingMs': math.max(0, end - start - rules.rampMs) - measured,
      'inBandRatio': measured == 0 ? null : times['inBand']! / measured,
      'firstWarningMs': firstWarningMs,
    };
  }
}

class OneSidedRules {
  static late final String version;
  static late final num shortLowerPct, lightUpperPct, lightReferencePct;

  static void load(Map<String, dynamic> json) {
    version = json['version'];
    shortLowerPct = json['short']['lowerPct'];
    lightUpperPct = json['light']['upperPct'];
    lightReferencePct = json['light']['referencePct'];
    if (shortLowerPct <= 0 ||
        shortLowerPct > 100 ||
        lightReferencePct <= 0 ||
        lightReferencePct >= lightUpperPct ||
        lightUpperPct > 100) {
      throw const FormatException('Invalid one-sided reference limits');
    }
  }

  static double lower(double mvc) => mvc * shortLowerPct / 100;
  static double upper(double mvc) => mvc * lightUpperPct / 100;
  static double reference(double mvc) => mvc * lightReferencePct / 100;
}
