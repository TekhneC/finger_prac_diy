// Standalone replay adapter. The fishing demo keeps its own scoring rules.
const {default: config} = await import('../../../flutter_application/assets/interval_protocol.json', {
  with: {type: 'json'}, assert: {type: 'json'}
});

export const catalog = config;

export function intervalRules(id) {
  if (id !== 'F80' && id !== 'F60') throw Error('Unknown interval');
  const {version, status, maxGapMs} = config;
  return {id, version, status, maxGapMs, ...config[id]};
}

// tMs is relative to a pull. Rest and changeover phases have no target.
export function targetAt(rules, mvcN, tMs) {
  if (!Number.isFinite(mvcN) || mvcN <= 0) throw Error('Invalid baseline');
  if (tMs < 0 || tMs >= rules.pullMs) return null;
  const force = pct => mvcN * pct / 100;
  return {
    lowerN: force(rules.lowerPct), targetN: force(rules.targetPct),
    upperN: force(rules.upperPct), floorN: rules.floorPct == null ? null : force(rules.floorPct),
    ramp: tMs < rules.rampMs
  };
}

// Accept the saved task.evaluation snapshot when replaying an older session.
// Rows are [session milliseconds, newtons], including a last sample before a manual stop.
export function evaluatePull(rules, mvcN, samples, startMs, endMs) {
  const {pullMs, rampMs, maxGapMs, warningMs} = rules;
  if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) ||
      startMs < 0 || endMs < startMs || endMs > startMs + pullMs) throw Error('Invalid pull');
  const {lowerN, upperN, floorN} = targetAt(rules, mvcN, 0);
  const times = {inBandMs: 0, belowMs: 0, aboveMs: 0};
  let last = null, force, lowSince = null, firstWarningMs = null;
  function account(t) {
    if (last == null || t - last > maxGapMs) return;
    const key = force < lowerN ? 'belowMs' : force > upperN ? 'aboveMs' : 'inBandMs';
    times[key] += Math.max(0, t - Math.max(last, startMs + rampMs));
  }
  for (const [t, n] of samples) {
    if (!Number.isSafeInteger(t) || !Number.isFinite(n) || t < startMs ||
        t > endMs || t >= startMs + pullMs || (last != null && t <= last)) continue;
    account(t);
    if (last == null || t - last > maxGapMs) lowSince = null;
    last = t;
    force = n;
    if (floorN == null || t < startMs + rampMs || n >= floorN) lowSince = null;
    else {
      lowSince ??= t;
      if (t - lowSince >= warningMs) firstWarningMs ??= t;
    }
  }
  account(endMs);
  const valid = times.inBandMs + times.belowMs + times.aboveMs;
  return {...times, firstWarningMs, missingMs: Math.max(0, endMs - startMs - rampMs) - valid,
    inBandRatio: valid ? times.inBandMs / valid : null};
}

// Compare one short-pull peak or one instantaneous light sample, in N.
// Missing baselines disable feedback. Neither signal changes the timer.
export function oneSidedFeedback(id, mvcN, forceN) {
  if (id !== 'short' && id !== 'light') throw Error('Unknown task');
  if (!Number.isFinite(mvcN) || mvcN <= 0 || !Number.isFinite(forceN)) return null;
  if (id === 'short') {
    const lowerN = mvcN * config.short.lowerPct / 100;
    return {lowerN, met: forceN >= lowerN};
  }
  const upperN = mvcN * config.light.upperPct / 100;
  const referenceN = mvcN * config.light.referencePct / 100;
  return {referenceN, upperN, overLimit: forceN > upperN};
}
