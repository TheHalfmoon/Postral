'use strict'
// QA only. Start a fresh, hidden WebView2 profile with a temporary loopback CDP port.
const fs = require('node:fs')
const path = require('node:path')
const cp = require('node:child_process')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')
const root = path.join(__dirname, '..')
const work = path.resolve(process.env.POSTRAL_PACKAGE_DIR || path.join(process.env.POSTRAL_WORK || path.join(root,'.postral-work'), 'desktop'))
const nativeOnly = process.argv.includes('--native-lifecycle')
const exe = path.resolve(process.argv[2] || path.join(process.env.CARGO_TARGET_DIR || path.join(process.env.POSTRAL_WORK || path.join(root,'.postral-work'), 'target'), 'debug', 'postral-desktop.exe'))
fs.mkdirSync(work, { recursive: true })
const dir = fs.mkdtempSync(path.join(work, 'qa-'))
const brand = 'استوديو تجريبي'
const body = 'مرحباً 👋 Postral'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const report = { sha256: createHash('sha256').update(fs.readFileSync(exe)).digest('hex'), runs: [] }

async function until(check, message, limit = 15000) {
  const deadline = Date.now() + limit
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await wait(100)
  }
  throw new Error(message)
}

// Restrict the close request to the invisible Postral window owned by this test.
function closeWindow(child) {
  const close = [
    'import ctypes, sys',
    'from ctypes import wintypes as W',
    'u = ctypes.windll.user32',
    'pid = W.DWORD()',
    'sent = []',
    '@ctypes.WINFUNCTYPE(W.BOOL, W.HWND, W.LPARAM)',
    'def visit(hwnd, _):',
    '    title = ctypes.create_unicode_buffer(256)',
    '    u.GetWindowThreadProcessId(W.HWND(hwnd), ctypes.byref(pid))',
    '    if pid.value == int(sys.argv[1]):',
    '        u.GetWindowTextW(W.HWND(hwnd), title, 256)',
    '        if title.value.startswith("Postral") and not u.IsWindowVisible(W.HWND(hwnd)):',
    '            sent.append(u.PostMessageW(W.HWND(hwnd), 0x10, 0, 0))',
    '    return True',
    'u.EnumWindows(visit, 0)',
    'if not any(sent): raise SystemExit("No hidden Postral test window")'
  ].join('\n')
  cp.execFileSync('python.exe', ['-c', close, String(child.pid)], { windowsHide: true })
}

function waitForWebViewExit() {
  // WebView2 can outlive its host. Do not reuse a crashed profile while a renderer owns it.
  const check = [
    '$ErrorActionPreference = "Stop"',
    '$deadline = [DateTime]::UtcNow.AddSeconds(90)',
    'do {',
    '  $remaining = @(Get-CimInstance -ClassName Win32_Process -Filter "Name=\'msedgewebview2.exe\'" |',
    '    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:POSTRAL_TEST_PROFILE) })',
    '  if (!$remaining.Count) { exit 0 }',
    '  Start-Sleep -Milliseconds 750',
    '} while ([DateTime]::UtcNow -lt $deadline)',
    'throw "WebView2 test profile still in use"'
  ].join('\n')
  cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', check], {
    windowsHide: true, env: { ...process.env, POSTRAL_TEST_PROFILE: dir }
  })
}

// Avoid depending on DevToolsActivePort placement within the profile.
// Request a fresh port and check the actual listener before attaching.
async function choosePort() {
  const server = require('node:net').createServer()
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port
      server.close(error => error ? reject(error) : resolve(port))
    })
  })
}

function verifyBrowser(port, pid) {
  const script = [
    '$ErrorActionPreference = "Stop"',
    '$listeners = @(Get-NetTCPConnection -State Listen -LocalPort ([int]$env:QA_PORT))',
    'if ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne "127.0.0.1") { throw "Unexpected CDP listener" }',
    '$owner = $listeners[0].OwningProcess',
    '$proc = Get-CimInstance Win32_Process -Filter "ProcessId=$owner"',
    'if ($proc.Name -ne "msedgewebview2.exe" -or $proc.ParentProcessId -ne [int]$env:QA_PID -or',
    '    !$proc.CommandLine -or !$proc.CommandLine.Contains($env:QA_DIR)) { throw "Unexpected browser owner or profile" }'
  ].join('\n')
  cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true, timeout: 30000, env: { ...process.env, QA_PORT: String(port), QA_PID: String(pid), QA_DIR: dir }
  })
}

function startupFacts(child) {
  const exists = name => fs.existsSync(path.join(dir, name))
  const script = [
    '$all = @(Get-CimInstance Win32_Process -Filter "Name=\'msedgewebview2.exe\'")',
    '$direct = @($all | Where-Object { $_.ParentProcessId -eq [int]$env:QA_PID })',
    '$ours = @($all | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:QA_DIR) })',
    '$debug = @($ours | Where-Object { $_.CommandLine.Contains("--remote-debugging-port=") })',
    'Write-Output "webview children=$($direct.Count) profile processes=$($ours.Count) debug flags=$($debug.Count)"'
  ].join('\n')
  console.error('Startup facts', { sqlite: exists('test.db'), profile: exists('WebView2'),
    browser: exists('WebView2/EBWebView'), exitCode: child.exitCode, signal: child.signalCode })
  cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true, timeout: 15000, stdio: 'inherit', env: { ...process.env, QA_PID: String(child.pid), QA_DIR: dir }
  })
}

async function launch(first) {
  const { chromium } = require(process.env.POSTRAL_PLAYWRIGHT || 'playwright')
  const port = await choosePort()
  const start = Date.now()
  const child = cp.spawn(exe, first ? ['--background'] : ['--background', '--exit-on-close'], {
    windowsHide: true, cwd: dir,
    env: { ...process.env, POSTRAL_DB: path.join(dir, 'test.db'),
      WEBVIEW2_USER_DATA_FOLDER: path.join(dir, 'WebView2'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--disable-gpu --remote-debugging-port=' + port + ' --remote-debugging-address=127.0.0.1' }
  })
  child.stderr.on('data', data => process.stderr.write(data))
  let browser
  try {
    const endpoint = 'http://127.0.0.1:' + port
    await until(async () => {
      assert.equal(child.exitCode, null, 'Desktop stopped during startup')
      return new Promise(resolve => {
        const socket = require('node:net').connect(port, '127.0.0.1')
        const finish = ok => { socket.destroy(); resolve(ok) }
        socket.once('connect', () => finish(true))
        socket.once('error', () => finish(false))
        socket.setTimeout(500, () => finish(false))
      })
    }, 'No WebView2 loopback debugging listener', 60000)
    verifyBrowser(port, child.pid)
    const elapsedToDebugEndpointMs = Date.now() - start
    browser = await chromium.connectOverCDP(endpoint, { timeout: 30000 })
    const page = await until(() => browser.contexts().flatMap(c => c.pages())
      .find(p => /^http:\/\/tauri\.localhost\/(index.html)?$/.test(p.url())), 'Studio URL missing', 45000)
    page.setDefaultTimeout(30000)
    const click = name => page.locator('[data-do="' + name + '"]').first().dispatchEvent('click')
    const invoke = request => page.evaluate(request => window.__TAURI__.core.invoke('dispatch', { request }), request)
    const snapshot = () => invoke({ op: 'snapshot' })
    const post = async () => (await snapshot()).posts[0]
    const mark = first ? '#name' : '[data-do="post"]'
    try { await page.waitForSelector(mark, { state: 'attached' }) }
    catch (error) { console.error((await page.textContent('body')).slice(0, 300)); throw error }
    const run = { first, elapsedToDebugEndpointMs, elapsedToSelectorMs: Date.now() - start, url: page.url() }
    assert.equal(await page.evaluate(() => localStorage.getItem('postral.rehearsal.v1')), null)
    assert.match(await page.textContent('.notice'), /Desktop rehearsal|محاكاة سطح المكتب/)
    if (first) {
      assert.deepEqual((await snapshot()).brands, [])
      await click('lang')
      assert.equal(await page.getAttribute('html', 'dir'), 'rtl')
      await page.fill('#name', brand)
      await page.evaluate(() => document.querySelector('#brandForm').requestSubmit())
      await click('compose')
      await page.fill('#body', body)
      await page.dispatchEvent('#save', 'click')
      await click('post')
      await click('approve')
      await page.waitForSelector('#time', { state: 'attached' })
      const p = await post()
      assert.equal(p.body, body)
      assert.equal(p.state, 'approved')
      closeWindow(child)
      await wait(1000)
      assert.equal(child.exitCode, null)
      await invoke({ op: 'schedule', brand: p.brand, id: p.id, rev: p.rev, at: Math.floor(Date.now()/1000) + 3 })
      assert.equal((await post()).state, 'scheduled')
      await until(async () => (await post()).state === 'simulated', 'Scheduler did not finish')
      await assert.rejects(invoke({ op: 'tick' }))
      run.checks = ['native onboarding', 'Arabic RTL', 'draft', 'approval', 'window close keeps host alive', 'scheduled via IPC', 'hidden worker tick', 'unsupported command rejected']
    } else {
      assert.equal((await snapshot()).brands[0].name, brand)
      const committed = (await snapshot()).posts.find(p=>p.body===body)
      assert.equal(committed.state, 'simulated')
      await until(async()=> (await snapshot()).posts.filter(p=>p.state==='uncertain').length===2, 'expiry and restore holds missing')
      await page.reload()
      await page.locator('[data-do="filter"][data-id="uncertain"]').dispatchEvent('click')
      assert.equal(await page.locator('.item .uncertain').count(),2)
      await page.locator('[data-do="post"][data-id="expired"]').dispatchEvent('click')
      assert.match(await page.textContent('dialog'),/لم تتأكد نتيجة المحاولة/)
      assert.equal(await page.locator('dialog [data-do="copy"]').count(),0)
      assert.equal(await page.getAttribute('html', 'dir'), 'rtl')
      run.checks = ['restart', 'SQLite content and state', 'RTL preference retained','restored hold and expired claim','manual review guidance in Arabic']
      if (process.argv.includes('--measure')) {
        await page.keyboard.press('Escape')
        await wait(4000)
        const idle = JSON.parse(cp.execFileSync('python.exe',[path.join(__dirname,'idle.py'),String(child.pid)],{windowsHide:true,encoding:'utf8'}))
        const ms = await page.evaluate(async()=>{
          const values=[]
          for(let i=0;i<50;i++){
            const start=performance.now()
            const s=await window.__TAURI__.core.invoke('dispatch',{request:{op:'snapshot'}})
            values.push(performance.now()-start)
            if(s.posts.length!==3)throw Error('Unexpected fixture')
          }
          return values.sort((a,b)=>a-b)
        })
        const ipc={samples:ms.length,unit:'ms',p50:ms[24],p95:ms[47],p99:ms[49]}
        fs.writeFileSync(path.join(root,'evidence/P20/ui.json'),JSON.stringify({sha256:report.sha256,idle,ipc},null,2)+'\n')
      }
    }
    assert.equal(await page.evaluate(() => localStorage.getItem('postral.rehearsal.v1')), null)
    if (first) {
      // Kill only our isolated QA process after the synthetic commit, then reopen its database.
      await browser.close()
      browser = null
      assert.ok(child.kill())
      await until(() => child.exitCode !== null || child.signalCode, 'Crash simulation timeout')
      run.checks.push('forced stop after commit')
    } else {
      closeWindow(child)
      await until(() => child.exitCode !== null, 'Desktop shutdown timeout')
      assert.equal(child.exitCode, 0)
      run.checks.push('window close exits cleanly')
    }
    report.runs.push(run)
  } catch (error) {
    startupFacts(child)
    throw error
  } finally {
    if (browser) await browser.close().catch(() => {})
    if (child.exitCode === null && !child.signalCode) child.kill()
    waitForWebViewExit()
  }
}

// Exercise the installed native application without requiring a browser
// debugging port. This mode cannot assert the contents of the rendered page.
async function nativeLifecycle() {
  const db = path.join(dir,'test.db')
  const cli = path.resolve(process.env.CARGO_TARGET_DIR,'debug','postral.exe')
  const invoke = (payload) => JSON.parse(cp.execFileSync(cli,
    ['--db',db,payload ? 'json':'snapshot'], {
      windowsHide:true,encoding:'utf8',input:payload ? JSON.stringify(payload):''
    }))
  const workspace = invoke({op:'brand',name:brand})
  assert.ok(workspace.id)
  const identity = {brand:workspace.id,id:'installed-restart'}
  const draft = invoke({...identity,op:'draft',account:'x',body})
  const approved = invoke({...identity,op:'approve',rev:draft.rev})
  assert.equal(approved.state,'approved')
  const snapshot = () => invoke().posts.find(p=>p.id===identity.id)
  let persisted
  for (const first of [true,false]) {
    const child = cp.spawn(exe,first?['--background']:['--background','--exit-on-close'],{
      cwd:dir, windowsHide:true, env:{...process.env,POSTRAL_DB:db,
        WEBVIEW2_USER_DATA_FOLDER:path.join(dir,'WebView2')}
    })
    const exited = () => child.exitCode !== null || child.signalCode !== null
    try {
      await until(()=>{
        assert(!exited(),'Desktop exited before WebView2 initialization')
        const probe = cp.execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
          'Get-CimInstance Win32_Process -Filter "ParentProcessId=$env:QA_PID" | ' +
          'Where-Object { $_.Name -eq "msedgewebview2.exe" -and $_.CommandLine.Contains($env:QA_DIR) } | ' +
          'ForEach-Object { "ready" }'],{windowsHide:true, encoding:'utf8',
          env:{...process.env,QA_PID:String(child.pid),QA_DIR:dir}})
        return probe.trim()==='ready'
      },'No WebView2 child in disposable profile',60000)
      if (first) {
        closeWindow(child)
        await wait(1200)
        assert(!exited(),'Close must keep background processing active')
        const job=invoke({...identity,op:'schedule',rev:approved.rev,at:Math.floor(Date.now()/1000)+5})
        assert.equal(job.state,'scheduled')
        await until(()=>snapshot().state==='simulated','Installed worker missed test schedule',30000)
        persisted=snapshot()
        assert.equal(persisted.body,body)
        assert(!exited())
        assert(child.kill())
      } else {
        await wait(4000)
        assert.deepEqual(snapshot(),persisted)
        closeWindow(child)
      }
      await until(exited,'Desktop did not stop',30000)
      if(!first) assert.equal(child.exitCode,0)
    } finally {
      if(!exited()) child.kill()
      waitForWebViewExit()
    }
  }
  assert.deepEqual(snapshot(),persisted)
  console.log('PASS installed WebView2 host, close-to-tray scheduling, restart, retained Arabic draft and normal exit')
}

;(async () => {
  if (nativeOnly) return nativeLifecycle()
  await launch(true)
  // Add two controlled recovery fixtures to this test's private database only.
  cp.execFileSync('python.exe',['-c',[
    'import sqlite3,sys',
    'c=sqlite3.connect(sys.argv[1])',
    'b=c.execute("select id from brands").fetchone()[0]',
    'c.executemany("insert into posts(brand,id,account,original,body,at,state,lease) values(?,?,?,?,?,?,?,?)",[(b,k,"threads",k,k,100,s,l) for k,s,l in [("expired","claimed",120),("restored","uncertain",None)]])',
    'c.commit()',
    'c.close()'
  ].join('\n'),path.join(dir,'test.db')],{windowsHide:true})
  await launch(false)
  fs.writeFileSync(path.join(root, process.argv.includes('--measure')?'evidence/P20/launch.json':(process.env.POSTRAL_QA_REPORT === 'continuation' ? 'evidence/P11/continuation-webview.json' : 'evidence/P11/webview.json')), JSON.stringify(report, null, 2) + '\n')
  console.log(report)
})().catch(error => { console.error(error, dir); process.exitCode = 1 })
