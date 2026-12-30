/** Local API v1. Trusted automation only. Expose MCP stdio to agents. */
import { spawnSync } from 'node:child_process';
import { isAbsolute } from 'node:path';

export interface Draft {
  id: string;
  account: 'x' | 'threads';
  body: string;
}

export type State = 'draft' | 'approved' | 'scheduled' | 'claimed'
  | 'simulated' | 'missed' | 'uncertain' | 'canceled';

export interface Post extends Draft {
  brand: string;
  at: number;
  state: State;
  rev: number;
}

export interface Snapshot {
  brands: { id: string; name: string }[];
  posts: Post[];
}

export interface AuditEvent {
  event: string;
  at: number;
  rev: number;
}

export interface Options {
  executable: string;
  database: string;
  brand: string;
  allowDraft?: boolean;
}

export function localClient(options: Options) {
  const { executable, database, brand, allowDraft } = options;
  if (!isAbsolute(executable) || !isAbsolute(database)
    || typeof brand !== 'string' || !/^[a-z0-9_.-]{1,100}$/i.test(brand)) {
    throw new Error('Provide absolute paths and a brand ID');
  }

  function request<T>(op: 'snapshot' | 'history' | 'draft', fields: object = {}): T {
    const child = spawnSync(executable, ['--db', database, 'json'], {
      input: JSON.stringify({ ...fields, op, brand }),
      shell: false,
      windowsHide: true,
      encoding: 'utf8',
      timeout: 15_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    if (child.error || child.status !== 0) {
      const reason = child.stderr?.trim();
      throw new Error(['conflict', 'busy', 'invalid'].includes(reason)
        ? reason : 'Local command failed');
    }
    try {
      return JSON.parse(child.stdout) as T;
    } catch {
      throw new Error('Invalid local response');
    }
  }

  return Object.freeze({
    snapshot(): Snapshot {
      const result = request<Snapshot>('snapshot');
      if (result.brands.length !== 1 || result.brands[0].id !== brand
        || !result.posts.every((post) => post.brand === brand)) {
        throw new Error('Brand unavailable');
      }
      return result;
    },
    history(id: string): AuditEvent[] {
      return request('history', { id });
    },
    draft({ id, account, body }: Draft): Post {
      if (allowDraft !== true) throw new Error('Drafts disabled');
      const result = request<Post>('draft', { id, account, body });
      if (result.brand !== brand || result.id !== id) {
        throw new Error('Unexpected draft acknowledgement');
      }
      return result;
    },
  });
}
