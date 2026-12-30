'use strict'
// Exercise the compiled binary on an OS-selected loopback port with a disposable profile.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { randomBytes } = require('node:crypto')
const { setTimeout: pause } = require('node:timers/promises')
const { test } = require('node:test')

const exe = path.resolve(process.env.CARGO_TARGET_DIR || path.join(__dirname, '../target'),
  'debug', 'postral-personal' + (process.platform === 'win32' ? '.exe' : ''))
const fresh = () => randomBytes(32).toString('hex')
const token = fresh()
const auth = { authorization: 'Bearer ' + token, 'content-type': 'application/json' }
let root, origin
const processes = new Set()

async function launch(owner = token, shouldFail = false) {
  const child = spawn(exe, [], { windowsHide: true, env: {
    ...process.env, POSTRAL_SERVER_PORT: '0', POSTRAL_SERVER_HOME: root,
    POSTRAL_SERVER_TOKEN: owner, POSTRAL_DB: path.join(root, 'desktop.db')
  } })
  processes.add(child)
  let output = ''
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', chunk => { output += chunk })
  }
  if (shouldFail) {
    const [code] = await once(child, 'close', {signal: AbortSignal.timeout(15000)})
    assert.ok(code > 0 && !output.includes('http://'))
    assert.ok(!owner || !output.includes(owner))
    processes.delete(child)
    return
  }
  for (let i = 0; i < 300; i++) {
    const match = output.match(/^Postral personal studio (http:\/\/127\.0\.0\.1:\d+)\r?\n/)
    if (match) {
      origin = match[1]
      child.check = () => assert.ok(!output.includes(owner) && !output.includes('مرحبا'))
      return child
    }
    if (child.exitCode !== null) break
    await pause(50)
  }
  throw Error('Loopback server failed to start')
}

async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const closed = once(child, 'close')
    child.kill()
    await closed
  }
  processes.delete(child)
  child.check?.()
}

function request(route, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(origin + route, {
      method: body === undefined ? 'GET' : 'POST', headers, agent: false,
      signal: AbortSignal.timeout(15000)
    }, res => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', chunk => { text += chunk })
      res.on('end', () => resolve({ code: res.statusCode, headers: res.headers, text }))
    })
    req.on('error', reject)
    req.end(body)
  })
}
const send = (data, header = auth) => request('/api/command', JSON.stringify(data), header)
async function command(data) {
  const response = await send(data)
  assert.equal(response.code, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.ok(!response.text.includes(token))
  return JSON.parse(response.text)
}

test('Postral personal binary', async t => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'postral-p12-'))
  t.after(async () => {
    for (const child of processes) await stop(child)
    fs.rmSync(root, {recursive:true, force:true, maxRetries:5, retryDelay:200})
  })
  await t.test('missing and malformed credentials prevent startup before storage', async () => {
    await launch('', true)
    await launch('incomplete', true)
    assert.deepEqual(fs.readdirSync(root), [])
  })
  let child = await launch()
  await t.test('exclusive profile, loopback health and local static assets', async () => {
    await launch(fresh(), true)
    assert.equal(fs.existsSync(path.join(root, 'desktop.db')), false)
    assert.ok(fs.existsSync(path.join(root, 'personal.sqlite3')))
    const health = await request('/health')
    assert.equal(health.code, 200)
    assert.equal(health.text, '')
    for (const url of ['/', '/owner.js', '/studio.js', '/license', '/notices']) {
      const response = await request(url)
      assert.equal(response.code, 200)
      assert.ok(!response.text.includes(token))
      assert.match(response.headers['content-security-policy'], /frame-ancestors 'none'/)
      assert.equal(response.headers['cache-control'], 'no-store')
      assert.equal(response.headers['access-control-allow-origin'], undefined)
      if (url === '/studio.js') {
        assert.ok(response.text.includes('Personal server rehearsal'))
        assert.ok(response.text.includes('محاكاة الخادم الشخصي'))
      }
    }
  })
  const snapshot = {op:'snapshot'}
  await t.test('owner required, same-origin boundary and bounded JSON contract', async () => {
    assert.equal((await send(snapshot, {})).code, 401)
    assert.equal((await send(snapshot, {...auth, authorization:'Bearer ' + fresh()})).code, 401)
    assert.equal((await send(snapshot, {...auth, origin:'null'})).code, 403)
    assert.equal((await send(snapshot, {...auth, origin:'http://127.0.0.1:7'})).code, 403)
    assert.equal((await send(snapshot, {...auth, 'sec-fetch-site':'cross-site'})).code, 403)
    assert.equal((await send(snapshot, {...auth, host:'localhost'})).code, 403)
    assert.equal((await send(snapshot, {...auth, origin})).code, 200)
    assert.equal((await request('/api/command?a=b', '{}', auth)).code, 403)
    assert.equal((await send(snapshot, {...auth, 'content-type':'text/plain'})).code, 415)
    assert.equal((await request('/api/command', '{', auth)).code, 400)
    assert.equal((await request('/api/command', 'x'.repeat(65537), auth)).code, 413)
    assert.equal((await send({op:'backup'})).code, 400)
    assert.deepEqual(await command(snapshot), {brands:[],posts:[]})
  })
  const a = await command({op:'brand', name:'لاغون'})
  const b = await command({op:'brand', name:'Ecra'})
  const ref = {id:'post-1',brand:a.id}
  await t.test('Arabic draft, brand separation, stale revision and approval invalidation', async () => {
    const draft = await command({...ref,op:'draft',body:'مرحبا',account:'threads'})
    assert.equal(draft.rev, 1)
    assert.deepEqual((await command({...snapshot,brand:b.id})).posts, [])
    assert.equal((await send({...ref,brand:b.id,op:'approve',rev:1})).code,409)
    assert.equal((await command({...ref,op:'approve',rev:1})).state,'approved')
    assert.equal((await send({...ref,op:'edit',body:'stale',rev:1})).code,409)
    assert.equal((await command({...ref,op:'edit',body:'مرحبا Postral',rev:2})).state,'draft')
    assert.equal((await command({...ref,op:'approve',rev:3})).rev,4)
  })
  await t.test('reschedule, cancel and reopen reapply review requirements', async () => {
    const other = {id:'post-2',brand:b.id}
    const at = Math.floor(Date.now()/1000)+120
    await command({...other,op:'draft',body:'Second brand',account:'x'})
    await command({...other,op:'approve',rev:1})
    await command({...other,op:'schedule',rev:2,at})
    assert.equal((await command({...other,op:'reschedule',rev:3,at:at+60})).at,at+60)
    assert.equal((await command({...other,op:'cancel',rev:4})).state,'canceled')
    assert.equal((await command({...other,op:'reopen',rev:5})).state,'draft')
    assert.equal((await send({...other,op:'schedule',rev:6,at})).code,409)
  })
  await t.test('server worker processes a pending schedule after restart without connected clients', async () => {
    const at = Math.floor(Date.now()/1000)+2
    assert.equal((await command({...ref,op:'schedule',rev:4,at})).state,'scheduled')
    await stop(child)
    child = await launch()
    await pause(6400)
    const scoped = {...snapshot,brand:a.id}
    assert.equal((await command(scoped)).posts[0].state,'simulated')
    await stop(child)
    child = await launch()
    assert.equal((await command(scoped)).posts[0].state,'simulated')
    const events = await command({...ref,op:'history'})
    assert.equal(events.filter(e => e.event === 'simulated').length,1)
  })
  if (process.env.POSTRAL_TEST_BROWSER === '1') {
    await t.test('shared web studio login, RTL draft, lock and reload', async () => {
      const {chromium} = require(process.env.POSTRAL_PLAYWRIGHT || 'playwright')
      const browser = await chromium.launch({channel:process.env.POSTRAL_BROWSER || 'msedge', headless:true})
      try {
        const page = await browser.newPage({viewport:{width:390,height:800}})
        page.setDefaultTimeout(30000)
        let errors = 0
        page.on('pageerror', () => errors++)
        page.on('request', req => {
          if (!req.url().startsWith(origin + '/') || req.url().includes(token) ||
              req.postData()?.includes(token)) errors++
        })
        await page.goto(origin)
        const enter = async key => {
          try {
            await page.fill('#token',key)
          } catch {
            throw Error('Owner field unavailable')
          }
          await page.press('#token','Enter')
        }
        await enter(fresh())
        await page.waitForSelector('#feedback:not(:empty)')
        await enter(token)
        await page.waitForSelector('#brand')
        await page.click('[data-do="lang"]')
        assert.equal(await page.getAttribute('html','dir'),'rtl')
        await page.click('[data-do="compose"]')
        await page.fill('#body','مرحبا من الويب')
        await page.click('#save')
        await page.locator('dialog[open]').waitFor({ state:'hidden' })
        await page.locator('.item .excerpt').filter({hasText:/^مرحبا من الويب$/}).waitFor()
        assert.equal((await command(snapshot)).posts[0].body,'مرحبا من الويب')
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        const stored = await page.evaluate(() => JSON.stringify([localStorage,sessionStorage,document.cookie]))
        assert.ok(!stored.includes(token) && !stored.includes('مرحبا') && !stored.includes('postral.rehearsal.v1'))
        await page.click('#lock')
        await page.waitForSelector('#token')
        assert.ok(await page.isHidden('#app'))
        assert.ok((await page.inputValue('#token')).length === 0)
        await enter(token)
        await page.locator('.item .excerpt').filter({hasText:/^مرحبا من الويب$/}).waitFor()
        assert.equal(errors,0)
        t.diagnostic('Browser ' + browser.version())
      } finally {
        await browser.close()
      }
    })
  }
})
