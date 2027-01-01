'use strict';
// Observe the packed CLI talking to the real isolated API. Never log URLs,
// headers, request bodies or responses. A second call is unexpected.
const assert = require('node:assert/strict');
const fetch = globalThis.fetch;
let calls = 0;
globalThis.fetch = async (input, init) => {
  assert.equal(++calls, 1);
  const url = new URL(input);
  assert.equal(url.origin, 'http://127.0.0.1:3000');
  assert(url.pathname.startsWith('/public/v1/'));
  const response = await fetch(input, init);
  assert.equal(response.status, Number(process.env.EXPECT_HTTP));
  return response;
};
process.once('exit', () => assert.equal(calls, 1));
