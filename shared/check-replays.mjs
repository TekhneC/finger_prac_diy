// Check the Dart implementation against the shared fixtures, without a web client.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const reports = JSON.parse(execFileSync('dart', ['tool/replay.dart'], {
  cwd: new URL('../flutter_application/', import.meta.url),
  encoding: 'utf8',
  maxBuffer: 8 * 1024 * 1024,
}));
const sessions = read('replays/sessions.json');
const flows = read('replays/flows.json');
assert.deepEqual(Object.keys(reports).sort(), [...sessions, ...flows].map(c => c.name).sort());

function check(actual, expected, name) {
  for (const [key, value] of Object.entries(expected)) {
    assert.deepEqual(actual[key], value, name + '.' + key);
  }
}

for (const {name, expect, checks} of sessions) {
  const report = reports[name];
  assert.equal(report.schema, 'cq.report/1', name);
  check(report, expect, name);
  for (const [i, fields] of Object.entries(checks ?? {})) {
    check(report.pulls[i], fields, name + '.pulls.' + i);
  }
}
console.log('Dart session fixtures passed:', sessions.length);

for (const {name, session, expect} of flows) {
  const flow = reports[name];
  assert.equal(flow.schema, 'cq.flow/1', name);
  assert.deepEqual(flow.report, reports[session], name);
  const {mainStartMs: start, mainEndMs: end, endMs} = flow;
  assert.deepEqual([start, end - start, endMs - end], expect, name);
}
console.log('Dart flow fixtures passed:', flows.length);
