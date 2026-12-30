'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const compare = require('./pg-roundtrip.compare.cjs');
const recorded = require('../evidence/P05/roundtrip.json');

function environment(node, postgres) {
  const copy = structuredClone(recorded);
  for (const side of [copy.reference, copy.current]) {
    Object.assign(side.legacy.version, {node, postgres});
  }
  return copy;
}

test('The hosted Linux versions preserve the same paired behavior and provenance', () => {
  const local = environment('v22.22.1', '180007');
  const runner = environment('v22.24.0', '160016');
  compare(local, runner);
  assert.equal(local.reference.legacy.version.node, 'v22.22.1');
  assert.equal(runner.current.legacy.version.postgres, '160016');
});

test('Portable comparison still rejects divergent environments, dependencies, sources and behavior', () => {
  for (const change of [
    report => { report.current.legacy.version.node = 'v22.1.2'; },
    report => { delete report.reference.legacy.version.postgres; },
    report => { for (const side of [report.reference, report.current]) side.legacy.version.typescript = 'changed'; },
    report => { Object.values(report.sources)[0].current = 'changed'; },
    report => { report.current.legacy.observed.otherOwner = 1; },
    report => { report.current.guardedChecks.race.successes = 2; },
  ]) {
    const runner = environment('v22.24.0', '160016');
    change(runner);
    assert.throws(() => compare(recorded, runner), assert.AssertionError);
  }
});
