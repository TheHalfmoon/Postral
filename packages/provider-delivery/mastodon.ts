import type { Outcome, TemporaryFailure } from './outcome.ts';

export const origins = Object.freeze({ live: 'https://mastodon.social', mock: 'https://mastodon.invalid' });
export type Transport = (request: Request) => Promise<Response>;

const labels = {
  favourites_count: 'Favorites',
  reblogs_count: 'Boosts',
  replies_count: 'Replies',
  quotes_count: 'Quotes',
} as const;

export interface Metric {
  label: (typeof labels)[keyof typeof labels];
  percentageChange?: number;
  data: [{ total: string; date: string }];
}

export type Analytics =
  | Exclude<TemporaryFailure, { status: 'reconnect' }>
  | { status: 'completed'; postId: string; observedAt: string; aggregation: 'latest'; metrics: Metric[] };

export function remoteId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value);
}

function retryAt(headers: Headers, now: number): number {
  const delay = headers.get('retry-after');
  if (delay && /^\d+$/.test(delay)) {
    const deadline = now + Number(delay) * 1_000;
    return Number.isSafeInteger(deadline) ? deadline : Number.MAX_SAFE_INTEGER;
  }
  for (const value of [delay, headers.get('x-ratelimit-reset')]) {
    const reset = Date.parse(value || '');
    if (Number.isFinite(reset) && reset > now) return reset;
  }
  return now + 60_000;
}

type Payload = Record<string, unknown>;

async function readObject(response: Response): Promise<Payload> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty body');
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '';
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 256 * 1024) throw new Error('Oversized body');
      text += decoder.decode(value, { stream: true });
    }
    const data = JSON.parse(text + decoder.decode());
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid body');
    return data;
  } finally {
    reader.releaseLock();
  }
}

function matches(data: Payload, account: string) {
  const author = data.account as Payload | undefined;
  return remoteId(data.id) && author?.id === account && data.visibility === 'public';
}

export function mastodonApi(mode: keyof typeof origins, account: string, send: Transport, now: () => number) {
  const origin = origins[mode];
  async function exchange(path: string, init: RequestInit = {}) {
    const response = await send(new Request(origin + '/api/v1/' + path, {
      ...init,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'manual',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(15_000),
    }));
    try {
      const code = response.status;
      if (code === 429) return { status: 'rate-limited', retryAt: retryAt(response.headers, now()) } as const;
      if (code === 401 || code === 403) return { status: 'reconnect' } as const;
      if (code !== 200 && !(init.method === 'POST' && code === 201)) {
        return { status: 'failed', code } as const;
      }
      return { status: 'ok', data: await readObject(response) } as const;
    } finally {
      await response.body?.cancel().catch(() => {});
    }
  }

  return {
    async publish(
      token: string, message: string, job: string, beforePost?: () => Promise<boolean>
    ): Promise<Outcome> {
      const headers = { Authorization: 'Bearer ' + token };
      // Verify the token belongs to this remote account before disclosing the draft.
      const profile = await exchange('accounts/verify_credentials', { headers })
        .catch(() => ({ status: 'unavailable' } as const));
      if (profile.status === 'failed') return { status: 'unavailable' };
      if (profile.status !== 'ok') return profile;
      if (profile.data.id !== account) return { status: 'reconnect' };

      // A successful account lookup does not establish continued local consent.
      // Run the Cloud check after that network round trip and before sending text.
      if (beforePost && !await beforePost()) return { status: 'unavailable' };
      const form = new FormData();
      form.append('status', message);
      form.append('visibility', 'public');
      const response = await exchange('statuses', {
        method: 'POST',
        headers: { ...headers, 'Idempotency-Key': job },
        body: form,
      }).catch(() => ({ status: 'unknown' } as const));
      if (response.status === 'failed') {
        return [400, 404, 413, 422].includes(response.code)
          ? { status: 'rejected', code: response.code }
          : { status: 'unknown' };
      }
      if (response.status !== 'ok') return response;
      const postId = response.data.id;
      if (!remoteId(postId) || !matches(response.data, account)) return { status: 'unknown' };
      return { status: 'completed', postId, releaseURL: origin + '/statuses/' + postId };
    },

    async analytics(postId: string): Promise<Analytics> {
      if (!remoteId(postId)) return { status: 'unavailable' };
      // Public status reads require no token, even when a publish grant exists.
      const response = await exchange('statuses/' + postId)
        .catch(() => ({ status: 'unavailable' } as const));
      if (response.status === 'rate-limited') return response;
      if (response.status !== 'ok' || response.data.id !== postId || !matches(response.data, account)) {
        return { status: 'unavailable' };
      }
      const observedAt = new Date(now()).toISOString();
      const date = observedAt.slice(0, 10);
      const metrics: Metric[] = [];
      for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
        const count = response.data[key];
        if (count === undefined || count === null) continue;
        if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
          return { status: 'unavailable' };
        }
        // A single status snapshot has no prior observation to compare against.
        metrics.push({ label: labels[key], data: [{ total: String(count), date }] });
      }
      if (!metrics.length) return { status: 'unavailable' };
      return { status: 'completed', postId, observedAt, aggregation: 'latest', metrics };
    },
  };
}
