'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const cp = require('node:child_process')
const { createHash } = require('node:crypto')

const root = path.join(__dirname, '..')
const config = require('../native/tauri.conf.json')
const version = config.version
const dir = path.resolve(process.env.POSTRAL_PACKAGE_DIR || path.join(process.env.POSTRAL_WORK || path.join(root,'.postral-work'), 'desktop'))
const exe = path.resolve(process.argv[2] || path.join(process.env.CARGO_TARGET_DIR || path.join(process.env.POSTRAL_WORK || path.join(root,'.postral-work'), 'target'), 'debug', 'postral-desktop.exe'))
const out = path.join(dir, 'Postral-' + version + '-x64-setup.exe')
const compiler = path.join(dir, 'nsis-3.11/makensis.exe')
const run = (program, args) => cp.execFileSync(program, args, { windowsHide: true, stdio: 'inherit' })
const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const hash = file => ({ file: path.basename(file), bytes: fs.statSync(file).size, sha256: digest(file) })
const stage = path.join(root, 'native/ui/index.html')
const source = path.join(root, 'prototype/index.html')
assert.equal(digest(stage), digest(source), 'Rebuild the desktop binary after changing the UI.')
const data = fs.readFileSync(exe)
assert.equal(data.toString('ascii', 0, 2), 'MZ')
const pe = data.readUInt32LE(0x3c)
assert.equal(data.readUInt32LE(pe), 0x4550)
assert.equal(data.readUInt16LE(pe + 4), 0x8664, 'Expected Windows x64')
assert.equal(data.readUInt16LE(pe + 24 + 68), 2, 'Expected Windows GUI subsystem')
assert.match(version, /^\d+\.\d+\.\d+$/)
fs.mkdirSync(dir, { recursive: true })
if (!fs.existsSync(compiler)) {
  const zip = path.join(dir, 'nsis-3.11.zip')
  if (!fs.existsSync(zip)) {
    run('curl.exe', ['--fail', '--location', '--proto', '=https', '--retry', '2',
      'https://github.com/tauri-apps/binary-releases/releases/download/nsis-3.11/nsis-3.11.zip', '-o', zip])
  }
  assert.equal(digest(zip), 'c7d27f780ddb6cffb4730138cd1591e841f4b7edb155856901cdf5f214394fa1')
  run('tar.exe', ['-xf', zip, '-C', dir])
}
run(compiler, ['/V2', '/INPUTCHARSET', 'UTF8', '/DEXE=' + exe, '/DOUT=' + out,
  '/DVERSION=' + version, path.join(__dirname, 'desktop.nsi')])
const manifest = {
  status: 'engineering package, unsigned, installation pending',
  version, architecture: 'x64', profile: path.basename(path.dirname(exe)),
  files: [exe, out, stage, compiler].map(hash)
}
fs.writeFileSync(path.join(root, (process.env.POSTRAL_QA_REPORT === 'continuation' ? 'evidence/P11/continuation-package.json' : 'evidence/P11/package.json')), JSON.stringify(manifest, null, 2) + '\n')
console.log(manifest)
