const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const {chromium} = require(path.resolve(process.env.POSTRAL_UI_DEPS || 'D:/Postral-work/ui', '../node_modules/playwright'))
const dist = path.join(__dirname,'dist')
const evidence = path.resolve(__dirname,'../../evidence/P17-extension')
const executablePath = process.argv[2] || path.join(process.env.LOCALAPPDATA,'ms-playwright/chromium-1243/chrome-win64/chrome.exe')

async function run() {
  const context = await chromium.launchPersistentContext('',{
    executablePath,headless:true,channel:'chromium',offline:true,viewport:{width:384,height:600},
    args:['--disable-extensions-except='+dist,'--load-extension='+dist]
  })
  try {
    const page = context.pages()[0]
    page.setDefaultTimeout(7000)
    await page.goto('chrome://extensions/')
    const extension = page.locator('extensions-item').filter({hasText:'Postral Draft'})
    const id = await extension.getAttribute('id')
    assert.match(id,/^[a-p]{32}$/)
    const errors = []
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
    await page.goto('chrome-extension://'+id+'/popup.html')
    const locator = key=>page.locator('#'+key)
    await locator('brand').fill('local-demo')
    const text = 'مرحباً بالعالم 🌍\nA little news from our studio.'
    await locator('body').fill(text)
    const shot = async name=>{
      const size = await page.locator('body').boundingBox()
      assert.ok(size.height<=600,JSON.stringify(size))
      await page.locator('body').screenshot({path:path.join(evidence,name+'.png')})
    }
    await shot('english')
    await locator('language').click()
    await page.locator('[value=threads]').check()
    await page.emulateMedia({colorScheme:'dark'})
    await shot('arabic')
    assert.equal(await locator('preview').textContent(),text)
    const pending = page.waitForEvent('download')
    await locator('save').click()
    const file = await pending
    const draft = JSON.parse(fs.readFileSync(await file.path(),'utf8'))
    assert.deepEqual(draft,{op:'draft',brand:'local-demo',id:draft.id,account:'threads',body:text})
    assert.deepEqual(errors,[])
    console.log(await page.evaluate(()=>navigator.userAgent))
    console.log('PASS unpacked MV3, offline preview, Arabic switch, real browser JSON download')
  } finally { await context.close() }
}
run()
