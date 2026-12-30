import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { deliveryLedger } from './ledger.ts';
import type { Receipt } from './ledger.ts';
import { mastodonApi, origins, remoteId } from './mastodon.ts';
import type { Analytics, Transport } from './mastodon.ts';

export type { Receipt, Analytics, Transport };
export type { Metric } from './mastodon.ts';

export interface Revision {
  brand: string;
  account: string;
  draftId: string;
  revision: number;
}

export interface Publication extends Revision {
  message: string;
  visibility: 'public';
  attempt: number;
}

export type Approval = Readonly<{
  version: 1;
  provider: 'mastodon';
  origin: (typeof origins)[keyof typeof origins];
} & (
  | (Publication & { operation: 'publish' })
  | (Revision & { operation: 'analytics'; postId: string })
)>;

export type Options = {
  brand: string;
  account: string;
  ledger: string;
  approve: (request: Approval) => boolean | Promise<boolean>;
  accessToken?: () => string | Promise<string>;
} & (
  | { mode: 'mock'; transport: Transport; now?: () => number }
  | { mode: 'live'; transport?: never; now?: never }
);

function localId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9_.-]{1,100}$/i.test(value);
}

function positive(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

const readKeys = ['brand', 'account', 'draftId', 'revision'];
const publishKeys = [...readKeys, 'message', 'visibility', 'attempt'];
type Refusal = { status: 'invalid' | 'denied' | 'conflict' | 'legacy-hold' };

/** A trusted owner configures one brand and one Mastodon account per client. */
export function createMastodonClient(options: Options) {
  const { brand, account, ledger, mode, approve, accessToken } = options;
  if (!localId(brand) || !remoteId(account) || !isAbsolute(ledger)
    || (mode !== 'live' && mode !== 'mock')
    || (mode === 'live' && (options.transport !== undefined || options.now !== undefined))
    || (mode === 'mock' && typeof options.transport !== 'function')) {
    throw new Error('Invalid Mastodon client configuration');
  }
  const origin = origins[mode];
  const now = options.now ?? Date.now;
  const api = mastodonApi(mode, account, mode === 'live' ? req => globalThis.fetch(req) : options.transport, now);
  const history = deliveryLedger(ledger, now);

  function valid(input: Revision, keys: string[]) {
    return input.brand === brand && input.account === account && localId(input.draftId)
      && positive(input.revision) && Object.keys(input).every(key => keys.includes(key));
  }

  function identity(input: Revision) {
    const scope = ['mastodon', 1, mode, origin, brand, account, input.draftId];
    return {
      draft: digest(JSON.stringify(scope)),
      job: digest(JSON.stringify([...scope, input.revision])),
      revision: input.revision,
    };
  }

  async function allowed(input: Approval) {
    try {
      return await approve(Object.freeze(input)) === true;
    } catch {
      return false;
    }
  }

  const provider = { version: 1, provider: 'mastodon', origin } as const;
  return Object.freeze({
    receipt(input: Revision): Receipt | null {
      const snapshot = { ...input };
      return valid(snapshot, readKeys) ? history.lookup(identity(snapshot)) : null;
    },

    async publish(input: Publication): Promise<Receipt | Refusal> {
      const snapshot = { ...input };
      const { message, visibility, attempt } = snapshot;
      if (!valid(snapshot, publishKeys) || visibility !== 'public' || !positive(attempt)
        || typeof message !== 'string' || !message.trim() || message.length > 500
        || message.includes('\0') || Buffer.from(message).toString() !== message) {
        return { status: 'invalid' };
      }
      if (!await allowed({ ...provider, ...snapshot, operation: 'publish' })) {
        return { status: 'denied' };
      }

      const id = identity(snapshot);
      const saved = history.claim(id, digest(message), attempt);
      if (saved) return saved;

      let token: string | undefined;
      try {
        token = await accessToken?.();
      } catch {
        // No provider request has been made. Never surface a vault error or token.
      }
      const outcome = typeof token === 'string' && /^[a-z0-9._~-]{1,512}$/i.test(token)
        ? await api.publish(token, message, id.job)
        : { status: 'reconnect' } as const;
      try {
        return history.finish(id.job, attempt, outcome);
      } catch {
        // The durable claim is still unknown if saving the receipt failed.
        return { status: 'unknown', attempt };
      }
    },

    async analytics(input: Revision): Promise<Analytics | Refusal> {
      const snapshot = { ...input };
      if (!valid(snapshot, readKeys)) return { status: 'invalid' };
      const saved = history.lookup(identity(snapshot));
      if (saved?.status !== 'completed' || !remoteId(saved.postId)) return { status: 'conflict' };
      if (!await allowed({ ...provider, ...snapshot, operation: 'analytics', postId: saved.postId })) {
        return { status: 'denied' };
      }
      return api.analytics(saved.postId);
    },
  });
}
