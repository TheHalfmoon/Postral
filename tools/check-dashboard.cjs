const {chromium}=require(process.env.POSTRAL_PLAYWRIGHT||'D:/Postral-work/node_modules/playwright')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {pathToFileURL,fileURLToPath}=require('node:url')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
 const page=await browser.newPage(), errors=[],tested=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network request')})
 const file=pathToFileURL(path.resolve(process.argv[2]||'docs/master-plan-v1/dashboard.html'))
 await page.goto(file.href)
 const d=JSON.parse(await page.locator('#data').textContent())
 assert.equal(d.q.gates.length,10);assert.equal(d.orders.length,26)
 assert.equal(d.requirements.length,new Set(d.requirements.map(r=>r.id)).size)
 assert.equal(d.q.gates.find(r=>r.id==='J').status,'BLOCKED')
 for (const f of d.links)assert(fs.existsSync(fileURLToPath(new URL(d.base+f.split('/').map(encodeURIComponent).join('/'),file))),f)
 for (const [width,ar] of [[1360,false],[1360,true],[390,true],[390,false]]){
  await page.setViewportSize({width,height:860})
  if (ar!==(await page.locator('html').getAttribute('dir')==='rtl'))await page.locator('#lang').click()
  assert.equal(await page.locator('html').getAttribute('dir'),ar?'rtl':'ltr')
  const buttons=page.locator('nav button')
  assert.equal(await buttons.count(),9)
  for (let i=0;i<9;i++){
   await buttons.nth(i).click()
   const title=await page.locator('#main h1').textContent()
   assert(title)
   const excess=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
   assert(excess<=1,title+' overflow '+excess)
   tested.push({width,ar,title})
  }
 }
 await page.locator('nav [data-go=requirements]').click()
 await page.fill('#query','PR-FUNC-1609')
 assert((await page.locator('#main').textContent()).includes('PR-FUNC-1609'))
 assert.deepEqual(errors,[])
 console.log(JSON.stringify({browser:browser.version(),tested:tested.length,localLinks:d.links.length,requirements:d.requirements.length,issues:errors}))
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
