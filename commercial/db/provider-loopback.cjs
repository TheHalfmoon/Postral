'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');

// Replay one due, approved, consented job inside disposable transactions.
// Each outcome reaches the normal receipt, history and integration tables.
// Only this test transport can contact the ephemeral IPv4 listener. It never
// accepts a destination, Host or redirect supplied by a request or response.
module.exports = async function providerLoopback({
  db, controller, org, owner, deliverNext, unlock, integrationId, job, postId, account, token, content,
}) {
  const profile = '/api/v1/accounts/verify_credentials';
  const publish = '/api/v1/statuses';
  const receipt = { id: '84501731233332', visibility: 'public', account: { id: account } };
  const cases = [
    { name: 'expired', profileCode: 401, reconnect: true },
    { name: 'different account', profileId: '14', reconnect: true },
    { name: 'reconnected while reading', profileCode: 401, replace: true },
    { name: 'permission refused', postCode: 403, reconnect: true },
    { name: 'unaccepted content', postCode: 422 },
    { name: 'busy account', postCode: 429, paused: true },
    { name: 'server error', postCode: 503, status: 'uncertain' },
    { name: 'wrong author receipt', postCode: 201, wrong: true, status: 'uncertain' },
    { name: 'delayed receipt', postCode: 201, status: 'confirmed' },
  ];
  for (const scenario of cases) {
    const rollback = new Error('discard provider fixture');
    await assert.rejects(db.$transaction(async tx => {
      const calls = [];
      const history = async () => (await controller(tx).history(org, owner)).items.find(r => r.id === job);
      let failure;
      const server = http.createServer(async (request, response) => {
        try {
          const { method, url, headers } = request;
          calls.push([method, url]);
          assert.equal(headers.authorization, 'Bearer ' + token);
          response.setHeader('Content-Type', 'application/json');
          if (method === 'GET') {
            assert.equal(url, profile);
            if (scenario.replace) {
              // Reconnect with identical credentials while the old GET is pending.
              await tx.$executeRaw`UPDATE "Integration" SET token=token WHERE id=${integrationId}`;
              await tx.$executeRaw`INSERT INTO postral.mastodon_grant(
                org,channel,account,origin,scopes,token_hash,stored_hash)
                SELECT "organizationId",id,"internalId",'https://mastodon.social',scopes,
                sha256(convert_to(token,'UTF8')),sha256(convert_to(token,'UTF8'))
                FROM "Integration" WHERE id=${integrationId}`;
            }
            response.statusCode = scenario.profileCode || 200;
            response.end(JSON.stringify({ id: scenario.profileId || account }));
            return;
          }
          assert.equal(method, 'POST');
          assert.equal(url, publish);
          assert.equal(headers['idempotency-key'], job);
          const data = await new Response(request, { headers: { 'Content-Type': headers['content-type'] } }).formData();
          assert.deepEqual([...data], [['status',content],['visibility','public']]);
          if (scenario.status === 'confirmed') {
            // Withhold the acknowledgement until a customer read and another
            // worker poll have completed. Neither can invent a receipt or retry.
            const pending = await history();
            assert.equal(pending.status, 'sending');
            assert.equal(pending.confirmedAt, null);
            assert.equal(await deliverNext(tx, unlock, send), false);
          }
          response.statusCode = scenario.postCode;
          if (scenario.paused) response.setHeader('Retry-After', '120');
          response.end(JSON.stringify(scenario.wrong ? { ...receipt, account: { id: '14' } } : receipt));
        } catch (error) {
          failure = error;
          response.destroy();
        }
      });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const port = server.address().port;
      const send = async request => {
        const url = new URL(request.url);
        assert.equal(url.origin, 'https://mastodon.social');
        assert.equal(request.redirect, 'manual');
        assert([profile, publish].includes(url.pathname));
        const payload = Buffer.from(await request.arrayBuffer());
        return new Promise((resolve, reject) => {
          const outgoing = http.request({
            hostname: '127.0.0.1', port, agent: false, method: request.method, path: url.pathname,
            headers: Object.fromEntries(request.headers), signal: request.signal,
          }, response => resolve(new Response(response, { status: response.statusCode, headers: response.headers })));
          outgoing.on('error', reject);
          outgoing.end(payload);
        });
      };
      try {
        assert.equal(await deliverNext(tx, unlock, send), true);
        assert.equal(await deliverNext(tx, unlock, send), false);
        if (failure) throw failure;
        const expected = scenario.status || 'rejected';
        const event = await history();
        assert.equal(event.status, expected, scenario.name);
        assert.equal(event.confirmedAt !== null, expected === 'confirmed');
        assert.deepEqual(calls, scenario.postCode ? [['GET',profile],['POST',publish]] : [['GET',profile]]);
        const stored = await tx.post.findUniqueOrThrow({ where: { id: postId } });
        assert.equal(stored.state, { confirmed:'PUBLISHED', rejected:'DRAFT', uncertain:'QUEUE' }[expected]);
        assert.equal(stored.releaseId, expected === 'confirmed' ? receipt.id : null);
        const channel = await tx.integration.findUniqueOrThrow({
          where: { id: integrationId }, select: { refreshNeeded: true },
        });
        assert.equal(channel.refreshNeeded, !!scenario.reconnect, scenario.name);
        const [pause] = await tx.$queryRaw`SELECT resume_at > now()+interval '1 minute' AS active
          FROM postral.delivery_pause WHERE account=${account}`;
        assert.equal(!!pause?.active, !!scenario.paused);
      } finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
      }
      throw rollback;
    }, { timeout: 20000 }), error => error === rollback);
  }
  console.log('PASS worker loopback HTTP · grant replacement, reconnect, rejection, throttle, ambiguous and delayed receipts with scoped customer history');
};
