/** Local API v1. Trusted automation only. Expose MCP stdio to agents. */
import { spawnSync } from 'node:child_process';
import { isAbsolute } from 'node:path';

export interface Draft {
  id: string;
  account: 'x' | 'threads';
  body: string;
}

export interface Revision {
  id: string;
  rev: number;
}

export interface LocalTime {
  zone: string;
  wall: string;
  /** Signed seconds east of UTC. Required for a repeated wall time. */
  offsetSeconds?: number;
}

export type Schedule = Revision &
  ({ at: number; local?: never } | { local: LocalTime; at?: never });

export type BulkItem = ({ op: 'draft' } & Draft) | ({ op: 'schedule' } & Schedule);

export type LocalOperation =
  | 'edit'
  | 'approve'
  | 'schedule'
  | 'reschedule'
  | 'cancel'
  | 'reopen'
  | 'bulk';

export type State =
  | 'draft'
  | 'approved'
  | 'scheduled'
  | 'claimed'
  | 'simulated'
  | 'missed'
  | 'uncertain'
  | 'canceled';

export interface Post extends Draft {
  brand: string;
  at: number;
  local?: Required<LocalTime>;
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
  allowOperations?: readonly LocalOperation[];
}

export class AmbiguousTimeError extends Error {
  readonly offsetChoices: readonly [number, number];

  constructor(first: number, second: number) {
    super(`ambiguous local time (choose offsetSeconds ${first} or ${second})`);
    this.name = 'AmbiguousTimeError';
    this.offsetChoices = [first, second];
  }
}

// Never echo arbitrary subprocess output, paths or post content in errors.
function commandError(reason: string): Error {
  const overlap = /^ambiguous local time \(choose offsetSeconds (-?\d+) or (-?\d+)\)$/.exec(reason);
  if (overlap) return new AmbiguousTimeError(Number(overlap[1]), Number(overlap[2]));
  const known = [
    'conflict',
    'busy',
    'invalid',
    'invalid zone',
    'invalid date',
    'nonexistent local time',
    'offset mismatch',
    'input too large',
    'unsupported database',
    'invalid database',
    'incomplete database',
    'storage error',
    'migration mismatch',
  ];
  return new Error(known.includes(reason) ? reason : 'Local command failed');
}

export function localClient(options: Options) {
  const { executable, database, brand, allowDraft } = options;
  if (
    typeof executable !== 'string' ||
    !isAbsolute(executable) ||
    typeof database !== 'string' ||
    !isAbsolute(database) ||
    typeof brand !== 'string' ||
    !/^[a-z0-9_.-]{1,100}$/i.test(brand)
  ) {
    throw new Error('Provide absolute paths and a brand ID');
  }

  const allowed = new Set(options.allowOperations);

  function requireGrant(op: LocalOperation | 'draft') {
    if (op === 'draft') {
      if (allowDraft !== true) throw new Error('Drafts disabled');
    } else if (!allowed.has(op)) {
      throw new Error(`${op} disabled`);
    }
  }

  function request<T>(
    op: 'snapshot' | 'history' | 'draft' | LocalOperation,
    fields: object = {}
  ): T {
    const input = JSON.stringify({ ...fields, op, brand });
    if (Buffer.byteLength(input) > 1_048_576) throw new Error('input too large');
    const child = spawnSync(executable, ['--db', database, 'json'], {
      input,
      shell: false,
      windowsHide: true,
      encoding: 'utf8',
      timeout: 15_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    if (child.error && 'code' in child.error && child.error.code === 'ETIMEDOUT') {
      throw new Error('Local command timed out');
    }
    if (child.error || child.status !== 0) throw commandError(child.stderr?.trim() ?? '');
    try {
      return JSON.parse(child.stdout) as T;
    } catch {
      throw new Error('Invalid local response');
    }
  }

  function checkScope(input: object) {
    if ('brand' in input && input.brand !== brand) throw new Error('Brand mismatch');
  }

  // Only serialize the fields for this operation. Never forward caller-supplied
  // op or brand, including inside the native bulk transaction.
  function draftFields(input: Draft) {
    requireGrant('draft');
    checkScope(input);
    const { id, account, body } = input;
    return { id, account, body };
  }

  function scheduleFields(op: 'schedule' | 'reschedule', input: Schedule) {
    requireGrant(op);
    checkScope(input);
    const { id, rev, at, local } = input;
    return { id, rev, at, local };
  }

  function acknowledge(post: Post, id: string): Post {
    if (post?.brand !== brand || post.id !== id) {
      throw new Error('Unexpected post acknowledgement');
    }
    return post;
  }

  function transition(op: 'approve' | 'cancel' | 'reopen', input: Revision): Post {
    requireGrant(op);
    checkScope(input);
    const { id, rev } = input;
    return acknowledge(request(op, { id, rev }), id);
  }

  return Object.freeze({
    snapshot(): Snapshot {
      const result = request<Snapshot>('snapshot');
      if (
        result.brands.length !== 1 ||
        result.brands[0].id !== brand ||
        !result.posts.every((post) => post.brand === brand)
      ) {
        throw new Error('Brand unavailable');
      }
      return result;
    },
    history(id: string): AuditEvent[] {
      return request('history', { id });
    },
    draft(input: Draft): Post {
      const fields = draftFields(input);
      return acknowledge(request('draft', fields), fields.id);
    },
    edit(input: Revision & { body: string }): Post {
      requireGrant('edit');
      checkScope(input);
      const { id, rev, body } = input;
      return acknowledge(request('edit', { id, rev, body }), id);
    },
    approve(input: Revision): Post {
      return transition('approve', input);
    },
    schedule(input: Schedule): Post {
      const fields = scheduleFields('schedule', input);
      return acknowledge(request('schedule', fields), fields.id);
    },
    reschedule(input: Schedule): Post {
      const fields = scheduleFields('reschedule', input);
      return acknowledge(request('reschedule', fields), fields.id);
    },
    cancel(input: Revision): Post {
      return transition('cancel', input);
    },
    reopen(input: Revision): Post {
      return transition('reopen', input);
    },
    bulk(batch: readonly BulkItem[]): Post[] {
      requireGrant('bulk');
      if (!Array.isArray(batch) || !batch.length || batch.length > 500) {
        throw new Error('invalid');
      }
      const items = Array.from(batch, (item: BulkItem) => {
        switch (item.op) {
          case 'draft':
            return { ...draftFields(item), op: 'draft', brand };
          case 'schedule':
            return { ...scheduleFields('schedule', item), op: 'schedule', brand };
          default:
            throw new Error('invalid');
        }
      });
      const posts = request<Post[]>('bulk', { items });
      if (!Array.isArray(posts) || posts.length !== items.length) {
        throw new Error('Unexpected bulk acknowledgement');
      }
      return posts.map((post, i) => acknowledge(post, items[i].id));
    },
  });
}
