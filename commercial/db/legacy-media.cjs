'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');

// Only run inside storage.cjs's disposable cluster, after the private upload.
function repository(db) {
  const fileName = resolve(__dirname, '../../libraries/nestjs-libraries/src/database/prisma/media/media.repository.ts');
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, esModuleInterop: true,
    },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  compileFunction(outputText, ['exports', 'require'], { filename: fileName })(out, name => {
    assert.equal(name, '@nestjs/common');
    return require(name);
  });
  return new out.MediaRepository({ model: db });
}

module.exports = async function legacyMedia(db, org, privateId) {
  assert.equal(org.id, 'console-org');
  assert.equal(process.env.POSTRAL_CLOUD_PREVIEW, '1');
  const [{ dir }] = await db.$queryRaw`SELECT current_setting('data_directory') AS dir`;
  assert.match(dir, /^\/dev\/shm\/postral-browser\.[a-zA-Z0-9]{8}\/db$/);
  const legacy = repository(db);
  const path = '/commercial/media/' + privateId;
  assert.equal((await db.media.findUniqueOrThrow({ where: { id: privateId } })).path, path);
  assert.deepEqual(await legacy.getMedia(org.id, 1), { pages: 0, results: [] });
  assert.equal(await legacy.getMediaStatus(org.id, privateId), null);
  assert.equal(await legacy.getMediaByPath(org.id, path), null);
  assert.equal(await legacy.getMediaById(privateId), null);
  for (const edit of [
    () => legacy.startProcessing(org.id, privateId),
    () => legacy.finishProcessing(org.id, privateId, { path: '/public/file.png' }),
    () => legacy.saveMediaInformation(org.id, { id: privateId, alt: 'changed' }),
    () => legacy.deleteMedia(org.id, privateId),
  ]) await assert.rejects(edit, error => error.code === 'P2025');
  assert.throws(() => legacy.saveFile(org.id, 'duplicate', path), error => error.getStatus() === 400);

  const created = [];
  try {
    // One full page of shared files. Counting even one hidden row leaks a second page.
    for (let i = 0; i < 18; i++) {
      const name = 'ordinary-' + i + '.png';
      created.push(await legacy.saveFile(org.id, name, '/uploads/' + name, name));
    }
    const first = created[0];
    const page = await legacy.getMedia(org.id, 1);
    assert.equal(page.pages, 1);
    assert.deepEqual(page.results.map(row => row.id).sort(), created.map(row => row.id).sort());
    assert.deepEqual(await legacy.getMedia(org.id, 2), { pages: 1, results: [] });
    assert.equal((await legacy.getMedia(org.id, 1, 'ORDINARY-0')).results[0].id, first.id);
    assert.equal((await legacy.getMediaByPath(org.id, first.path)).id, first.id);
    assert.equal((await legacy.getMediaById(first.id)).path, first.path);
    assert.throws(() => legacy.finishProcessing(org.id, first.id, { path }), error => error.getStatus() === 400);
    await legacy.startProcessing(org.id, first.id);
    assert.equal((await legacy.getMediaStatus(org.id, first.id)).status, 'processing');
    await legacy.finishProcessing(org.id, first.id, {});
    assert.equal((await legacy.saveMediaInformation(org.id, { id: first.id, alt: 'label' })).alt, 'label');

    // With Cloud preview disabled the original repository has no reserved path.
    delete process.env.POSTRAL_CLOUD_PREVIEW;
    assert.equal((await legacy.getMediaStatus(org.id, privateId)).path, path);
    assert.equal((await legacy.getMediaByPath(org.id, path)).id, privateId);
    assert.equal((await legacy.getMediaById(privateId)).path, path);
    assert.equal((await legacy.getMedia(org.id, 1)).pages, 2);
    assert.equal((await legacy.getMedia(org.id, 2)).results[0].id, privateId);
    await legacy.deleteMedia(org.id, first.id);
    assert.equal((await legacy.getMedia(org.id, 1)).pages, 1);
  } finally {
    process.env.POSTRAL_CLOUD_PREVIEW = '1';
    await db.media.deleteMany({ where: { organizationId: org.id, id: { in: created.map(row => row.id) } } });
  }
  console.log('PASS legacy library · scoped Cloud counts, search, metadata, writes and original Community reads');
};
