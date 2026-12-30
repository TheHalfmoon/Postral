// Test only. Exercise the checked-in provider's text-only methods with no app
// imports, constructors, real clock or network. Keep this out of the public API.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import type { Metric } from './mastodon.ts';

interface Reference {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  maxLength(): number;
  dynamicPostPending(id: string, token: string, url: string, posts: unknown[]): Promise<{ pendingData: unknown }[]>;
  checkPostStatus(token: string, pending: unknown, integration: object): Promise<{ status: string }>;
  finalizePost(token: string, pending: unknown, integration: object): Promise<{
    status: string; postId: string; releaseURL: string;
  }>;
  dynamicPostAnalytics(url: string, postId: string): Promise<Metric[]>;
}

export function referenceAdapter(today: string, fetch: Reference['fetch']): Reference {
  const file = new URL('../../libraries/nestjs-libraries/src/integrations/social/mastodon.provider.ts', import.meta.url);
  const source = ts.createSourceFile(file.pathname, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const provider = source.statements.find((node): node is ts.ClassDeclaration =>
    ts.isClassDeclaration(node) && node.name?.text === 'MastodonProvider');
  assert(provider);
  const names = ['maxLength', 'dynamicPostPending', 'checkPostStatus', 'finalizePost', 'dynamicPostAnalytics'];
  const methods = names.map(name => {
    const method = provider.members.find(item => ts.isMethodDeclaration(item) && item.name.getText() === name);
    assert(method, 'Missing reference method ' + name);
    return method.getText();
  });
  const code = ts.transpileModule(
    'class Reference {\n' + methods.join('\n') + '\n}\nnew Reference()',
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  const adapter = runInNewContext(code, {
    FormData,
    makeId: () => 'fixed',
    dayjs: () => ({ format: () => today }),
  }, { timeout: 2000 }) as Reference;
  adapter.fetch = fetch;
  return adapter;
}
