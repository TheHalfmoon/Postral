'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');

// The live runner also compares both complete legacy results after restart.
// Only the two host version fields can differ across machines. A dependency,
// source hash or observed behavior change still needs an evidence review.
function portable(report) {
  const copy = structuredClone(report);
  const a = copy.reference.legacy.version;
  const b = copy.current.legacy.version;
  assert.deepEqual(a, b, 'Both sides must use the same tools in each run');
  assert.match(a.node, /^v\d+\.\d+\.\d+$/);
  assert.match(a.postgres, /^\d{6}$/);
  for (const version of [a, b]) {
    delete version.node;
    delete version.postgres;
  }
  return copy;
}

function compare(expected, actual) {
  assert.deepEqual(portable(actual), portable(expected));
}

if (require.main === module) {
  assert.equal(process.argv.length, 4);
  const [expected, actual] = process.argv.slice(2).map(path => JSON.parse(readFileSync(path, 'utf8')));
  for (const [label, report] of [['Recorded', expected], ['Runner', actual]]) {
    const {node, postgres} = report.reference.legacy.version;
    console.log(label, 'Node', node, 'PostgreSQL server_version_num', postgres);
  }
  compare(expected, actual);
}
module.exports = compare;
