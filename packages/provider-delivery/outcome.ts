export type TemporaryFailure =
  | { status: 'reconnect' }
  | { status: 'rate-limited'; retryAt: number }
  | { status: 'unavailable' };

export type Final =
  | { status: 'completed'; postId: string; releaseURL: string }
  | { status: 'rejected'; code: number }
  | { status: 'unknown' };

export type Outcome = TemporaryFailure | Final;
