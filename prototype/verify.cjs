const fs = require('node:fs')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const path = require('node:path')
const deps = path.resolve(process.env.POSTRAL_UI_DEPS || __dirname, 'node_modules')
const esbuild = require(path.join(deps, 'esbuild'))
const upstream = process.argv[2] ? fs.readFileSync(process.argv[2]) :
  require('node:child_process').execFileSync('git', ['show',
  '6f77abbb596cc4581063bd4926987b94f358d8b0:libraries/helpers/src/utils/count.length.ts'], { cwd:__dirname })
const source = fs.readFileSync(path.join(__dirname, 'count.length.ts'))
assert.deepEqual(source, upstream)
const { outputFiles } = esbuild.buildSync({absWorkingDir: __dirname, entryPoints:['count.length.ts'], bundle:true, format:'cjs', platform:'browser', write:false, nodePaths:[deps]})
const copy = {exports:{}}
require('node:vm').runInNewContext(outputFiles[0].text, {module: copy, exports:copy.exports})
const {countLength, textSlicer} = copy.exports
assert.equal(countLength('x', 'مرحبا'),5)
assert.equal(countLength('x', 'https://example.com/this_is_a_long_url'),23)
assert.equal(countLength('x', '👋🏽'),2)
assert.equal(countLength('threads', '👋🏽'),2)
assert.equal(countLength('other', '👋🏽'),4)
assert.equal(textSlicer('x', 280, 'ok').end,280)
console.log(JSON.stringify({sha256:crypto.createHash('sha256').update(source).digest('hex'), equal:true, tests:6}))
