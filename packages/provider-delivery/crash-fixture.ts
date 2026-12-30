// Child process for checks.ts. Exit after accepting the synthetic form but
// before returning any receipt to the caller.
import { createMastodonClient } from './index.ts';
import type { Publication } from './index.ts';

const [, , ledger, payload] = process.argv;
const draft: Publication = JSON.parse(payload);
globalThis.fetch = async () => { throw new Error('Network disabled in tests'); };
const client = createMastodonClient({
  mode: 'mock',
  ledger,
  brand: draft.brand,
  account: draft.account,
  accessToken: () => 'synthetic-only',
  approve: () => true,
  transport: async request => {
    if (request.method === 'GET') return Response.json({ id: draft.account });
    if (request.method === 'POST' && (await request.formData()).get('status') === draft.message) {
      process.exit(72);
    }
    throw new Error('Unexpected synthetic request');
  },
});
await client.publish(draft);
process.exit(1);
