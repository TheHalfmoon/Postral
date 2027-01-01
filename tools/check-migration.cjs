'use strict';

// Only parse local TypeScript and Compose configuration. Do not open a device,
// issue an OAuth code, load operator settings or run a container.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');
const read = path => readFileSync(path, 'utf8');

const backend = 'apps/backend/src/';
const route = backend + 'api/routes/auth.controller.ts';
const source = ts.createSourceFile(route, read(route), ts.ScriptTarget.ES2022, true);
const controller = source.statements.find(n => ts.isClassDeclaration(n) && n.name.text === 'AuthController');
const method = controller.members.find(n => n.name?.getText() === 'mobileCallback');
const validation = read(backend + 'mobile-callback.ts');
assert.match(read(backend + 'main.ts'), /validateMobileCallback\(process\.env\.MOBILE_APP_SCHEME\);[\s\n]*const app = await NestFactory\.create/);
const script = ts.transpileModule(validation + '\nexport function redirect(code,state,response)' +
  method.body.getText(), {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const helper = {};
const env = {};
runInNewContext(script, {exports:helper,process:{env},URL,URLSearchParams}, {timeout:2000});
for (const endpoint of [undefined,'','fixture://return','postiz://auth/callback',
  'studio:///callback','https://example.invalid/auth/return']) {
  env.MOBILE_APP_SCHEME = endpoint;
  helper.validateMobileCallback(endpoint);
  const redirect = (status, location) => ({status,location});
  assert.deepEqual(helper.redirect('abc +&','return?x=1', {redirect}), {
    status:302,location:(endpoint || 'postral://auth/callback')+'?code=abc+%2B%26&state=return%3Fx%3D1',
  });
}
for (const endpoint of ['relative','javascript://alert','http://example.invalid/','file:///tmp',
  'fixture://user:password@host','fixture://return?next=out','fixture://return#fragment','fixture://\nreturn']) {
  assert.throws(()=>helper.validateMobileCallback(endpoint),/MOBILE_APP_SCHEME/);
}
console.log('PASS operator-selected mobile callback, query encoding and startup rejection');

function services(profile) {
  const win = process.platform === 'win32';
  const args = ['-i','PATH=/usr/local/bin:/usr/bin:/bin','HOME=/nonexistent',
    'JWT_SECRET=synthetic-fixture-only','docker','compose','--env-file','/dev/null',
    '-p','postral-fixture','-f','-',...(profile ? ['--profile',profile] : []),'config','--services'];
  return execFileSync(win?'wsl.exe':'env', win?
    ['-d',process.env.POSTRAL_WSL_DISTRO||'Ubuntu','--','env',...args]:args,
    {input:read('docker-compose.yaml'),windowsHide:true,encoding:'utf8',timeout:30000,
      stdio:['pipe','pipe','pipe']}).trim().split(/\s+/).sort();
}
const base = services();
assert(!base.includes('spotlight'));
assert.equal(base.length,8);
assert.deepEqual(services('diagnostics'),[...base,'spotlight'].sort());
assert.match(read('docker-compose.yaml'),/^\s*- 127\.0\.0\.1:8969:8969\/tcp\s*$/m);
console.log('PASS Spotlight profile adds exactly one service with a loopback port');
