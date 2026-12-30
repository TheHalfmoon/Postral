// Parse every transformed TypeScript file and check that workspace aliases
// use declared path mappings. No application code is run.
const ts = require('typescript');
const {readFileSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const files = execFileSync('git', ['diff','--name-only','--diff-filter=AM','-z',
    '6f77abbb596cc4581063bd4926987b94f358d8b0','--','apps','libraries']).toString().split('\0').filter(
  name => /\.[cm]?[jt]sx?$/.test(name) && !name.startsWith('apps/extension/')
);
const targets = ts.readConfigFile('tsconfig.base.json', ts.sys.readFile).config.compilerOptions.paths;
let count = 0;
for (const name of files) {
  const file = ts.createSourceFile(name, readFileSync(name, 'utf8'), ts.ScriptTarget.Latest, true);
  for (const diagnostic of file.parseDiagnostics) {
    const location = file.getLineAndCharacterOfPosition(diagnostic.start);
    throw Error(`${name}:${location.line+1}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText,' ')}`);
  }
  function visit(node) {
    if (ts.isStringLiteralLike(node) && node.text.startsWith('@postral/')) {
      const key = node.text.split('/').slice(0, 2).join('/') + '/*';
      assert.ok(Object.hasOwn(targets,key), `${name}: unknown alias ${key}`);
      count++;
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
}
assert.ok(files.length && count, 'Missing transformed TypeScript sources');
console.log(`Parsed ${files.length} changed files, checked ${count} workspace references`);
