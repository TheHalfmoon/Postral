const fs = require('node:fs')
const assert = require('node:assert/strict')
const path = require('node:path')
const crypto = require('node:crypto')
const {spawnSync} = require('node:child_process')
const {JSDOM} = require('jsdom')
const read = file => fs.readFileSync(path.join(__dirname,'dist',file),'utf8')
const manifest = JSON.parse(read('manifest.json'))
assert.equal(manifest.manifest_version,3)
assert.deepEqual(Object.keys(manifest).sort(),['action','content_security_policy','description','icons','manifest_version','name','version'])
assert.match(manifest.content_security_policy.extension_pages,/connect-src 'none'/)
assert.equal(manifest.action.default_popup,'popup.html')
const {window:w} = new JSDOM(read('popup.html'), {runScripts:'outside-only'})
const doc = w.document
const get = id => doc.getElementById(id)
let copied, saved
w.crypto.randomUUID = crypto.randomUUID
w.navigator.clipboard = {writeText: async text => { copied = text }}
w.Blob = Blob
w.URL.createObjectURL = blob => { saved = blob; return 'blob:fixture' }
w.URL.revokeObjectURL = () => {}
w.HTMLAnchorElement.prototype.click = function () { assert.match(this.download,/^postral-[a-f0-9-]+\.json$/) }
w.setTimeout = fn => fn()
w.eval(read('popup.js'))
const type = (id, value) => {
  get(id).value = value
  get(id).dispatchEvent(new w.Event('input',{bubbles:true}))
}
const scratch = fs.mkdtempSync(path.resolve(__dirname,'../../evidence/P17-extension/test-'))
function cli(request) {
  const result = spawnSync(process.argv[2] || path.resolve(process.env.CARGO_TARGET_DIR || path.join(process.env.POSTRAL_WORK || path.join(__dirname,'../../.postral-work'),'target'), 'debug', process.platform==='win32'?'postral.exe':'postral'),
    ['--db',path.join(scratch,'test.db'),'json'],{input:JSON.stringify(request), encoding:'utf8'})
  if (result.error) throw result.error
  assert.equal(result.status,0,result.stderr)
  return JSON.parse(result.stdout)
}
async function test() {
  assert.ok(get('save').disabled)
  type('body','sample')
  type('brand','invalid !')
  assert.ok(get('copy').disabled)
  type('brand','a'.repeat(101))
  assert.ok(get('copy').disabled)
  const {id:brand} = cli({op:'brand', name:'Fixture'})
  type('brand',brand)
  for (const body of ['  ','a\0','a'.repeat(281),'😀'.repeat(141)]) {
    type('body',body)
    assert.ok(get('save').disabled)
  }
  type('body','a'.repeat(280))
  assert.equal(get('count').textContent,'280 / 280')
  assert.ok(!get('copy').disabled)
  type('body','https://example.org/long-article-title')
  assert.equal(get('count').textContent,'23 / 280')
  assert.equal(copied,undefined)
  assert.equal(saved,undefined)
  await get('copy').onclick()
  const x = JSON.parse(copied)
  assert.equal(x.account,'x')
  assert.equal(cli(x).state,'draft')
  doc.querySelector('[value=threads]').click()
  type('body','😀'.repeat(501))
  assert.ok(get('copy').disabled)
  type('body','😀'.repeat(500))
  assert.equal(get('count').textContent,'500 / 500')
  assert.ok(!get('copy').disabled)
  const body = 'مرحبا 🌍\n<img src="local"> & <b>hello</b>'
  type('body',body)
  assert.equal(get('preview').textContent,body)
  assert.equal(get('preview').children.length,0)
  await get('copy').onclick()
  get('language').click()
  assert.equal(doc.documentElement.dir,'rtl')
  assert.equal(get('title').textContent,'مسودة محلية')
  await get('save').onclick()
  const json = JSON.parse(await saved.text())
  assert.equal(copied,JSON.stringify(json))
  assert.notEqual(json.id,x.id)
  assert.deepEqual(json,{op:'draft',brand,id:json.id,account:'threads',body})
  assert.equal(cli(json).body,body)
  assert.equal(cli(json).rev,1)
  assert.equal(cli({op:'snapshot'}).posts.length,2)
  w.navigator.clipboard.writeText = async () => { throw Error('denied') }
  await get('copy').onclick()
  assert.match(get('feedback').textContent,/تعذّر/)
  console.log('PASS manifest, initial state, validation, X URL and weighted limits, Threads Unicode, inert preview, Arabic RTL, clipboard failure, Blob export, native draft import and retry')
}
test().finally(() => {
  w.close()
  for (const suffix of ['','-wal','-shm']) fs.rmSync(path.join(scratch,'test.db'+suffix),{force:true})
  fs.rmdirSync(scratch)
})
