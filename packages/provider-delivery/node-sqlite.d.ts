// The workspace uses @types/node 18. Only these Node 22 SQLite calls are used.
declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): {
      get(...params: (string | number)[]): Record<string, unknown> | undefined;
      run(...params: (string | number)[]): { changes: number | bigint };
    };
    close(): void;
  }
}
