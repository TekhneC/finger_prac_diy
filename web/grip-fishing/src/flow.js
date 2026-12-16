// Presentation timeline only. The main training report keeps its own clock.
import {catalog} from './interval.js';
import {resolveTask} from './session.js';

export function warmupTimeline(input, {warmup = false, recentMvcN = {}} = {}) {
  const {id, first, dual, mvcN, rules} = resolveTask(input);
  if (!warmup || id === 'light') return [];
  const {prepareSec, steps} = catalog.warmup;
  const hands = dual ? [first, first === '右手' ? '左手' : '右手'] : [first];
  const rows = [];
  let startMs = 0;
  for (const hand of hands) {
    const base = id === 'short' ? recentMvcN[hand] : mvcN[hand] * rules.targetPct / 100;
    function add(phase, sec, rep, pct = null) {
      if (!sec) return;
      const endMs = startMs + sec * 1000;
      const targetN = pct != null && base != null ? base * pct / 100 : null;
      rows.push({hand, phase, rep, startMs, endMs, targetN});
      startMs = endMs;
    }
    add('prepare', prepareSec, 0);
    for (const [i, step] of steps.entries()) {
      add('pull', step.pullSec, i + 1, id === 'short' ? step.shortMvcPct : step.targetPct);
      add(i + 1 === steps.length ? 'recover' : 'rest', step.restSec, i + 1);
    }
  }
  return rows;
}

export function trainingFlow(report, options = {}) {
  const warmup = warmupTimeline(report.task, options);
  const mainStartMs = warmup.at(-1)?.endMs ?? 0;
  const mainEndMs = mainStartMs + report.elapsedMs;
  const interrupted = options.interrupted ?? false;
  const stretchMs = interrupted ? 0 : options.stretchUsedMs ?? catalog.stretchSec * 1000;
  if (!Number.isSafeInteger(stretchMs) || stretchMs < 0 || stretchMs > catalog.stretchSec * 1000) {
    throw Error('Invalid stretch duration');
  }
  return {schema:'cq.flow/1', warmup, mainStartMs, mainEndMs, interrupted,
    endMs:mainEndMs + stretchMs, report};
}
