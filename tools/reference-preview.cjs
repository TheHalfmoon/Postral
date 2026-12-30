// Smoke-test the real production Next renderer against a local, read-only public post fixture.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{once}=require('node:events')
const assert=require('node:assert/strict'),pause=require('node:timers/promises').setTimeout
const {chromium}=require(process.env.POSTRAL_PLAYWRIGHT||'D:/Postral-work/node_modules/playwright')
const fixture={id:'fixture',organizationId:'sample',publishDate:'2030-01-31T21:00:00.000Z',integration:{name:'Example',picture:'/logo.svg',providerIdentifier:'threads',profile:'sample'},content:'<p dir="rtl">معاينة المنشور <strong>Postral demo</strong></p>',image:'[]'}
const calls=[],blocked=[],pageErrors=[],results=[]
async function listen(server){
 server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port
}
;(async()=>{
 const mock=http.createServer((request,response)=>{
  const where=new URL(request.url,'http://127.0.0.1').pathname
  calls.push(where)
  response.writeHead(200,{'content-type':'application/json','cache-control':'no-store'})
  response.end(JSON.stringify(where==='/public/posts/fixture'?[fixture]:[]))
 })
 const api=await listen(mock)
 const reserve=http.createServer(),port=await listen(reserve)
 await new Promise(r=>reserve.close(r))
 const base='http://127.0.0.1:'+port
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(SystemRoot|Path|UserProfile|AppData|LocalAppData|WinDir|TEMP|TMP|PATHEXT|COMSPEC)$/i.test(k)))
 Object.assign(env,{NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',POSTRAL_LOW_MEMORY:'1',FRONTEND_URL:base,NEXT_PUBLIC_FRONTEND_URL:base,NEXT_PUBLIC_BACKEND_URL:'http://127.0.0.1:'+api,BACKEND_INTERNAL_URL:'http://127.0.0.1:'+api,IS_GENERAL:'true'})
 const app=spawn(process.execPath,[path.resolve('node_modules/next/dist/bin/next'),'start','-H','127.0.0.1','-p',String(port)],{windowsHide:true,env,cwd:'apps/frontend'})
 const exit=once(app,'close')
 let logs='',browser
 app.stdout.on('data',b=>logs+=b);app.stderr.on('data',b=>logs+=b)
 try{
  for(let i=0;i<500&&!logs.includes('Ready')&&app.exitCode===null;i++)await pause(100)
  assert.equal(app.exitCode,null)
  const res=await fetch(base+'/p/fixture',{redirect:'manual',signal:AbortSignal.timeout(45000)})
  const html=await res.text()
  assert.equal(res.status,200)
  assert(html.includes('Postral')&&html.includes('معاينة المنشور')&&!html.includes('M24.9659 30.4263'))
  assert(calls.includes('/public/posts/fixture'))
  browser=await chromium.launch({channel:'msedge',headless:true})
  for (const locale of ['en','ar']){
   const page=await browser.newPage({locale,timezoneId:'UTC',viewport:{width:1300,height:820},serviceWorkers:'block'})
   page.setDefaultTimeout(30000)
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin===base)return route.continue()
    if(['http://localhost:3000','http://127.0.0.1:'+api].includes(url.origin)){
     const payload=url.pathname.endsWith('/comments')?{comments:[]}:url.pathname.endsWith('/user/self')?{timezoneName:'Asia/Riyadh',tier:'FREE'}:[]
     return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':base,'access-control-allow-credentials':'true'},body:JSON.stringify(payload)})
    }
    blocked.push(url.hostname);return route.abort()
   })
   page.on('pageerror',err=>pageErrors.push({locale,name:err.name,message:err.message.slice(0,300),where:err.stack?.split('\n').slice(1,3)}))
   await page.context().addCookies([{name:'i18next',value:locale,url:base}])
   await page.goto(base+'/p/fixture',{waitUntil:'domcontentloaded'})
   await page.getByText('Postral demo',{exact:true}).first().waitFor()
   await page.locator('bdi').filter({hasText:/فبراير|February/}).first().waitFor()
   await page.getByText(locale==='ar'?'تعليقات':'Comments',{exact:true}).first().waitFor()
   await page.getByRole('button',{name:locale==='ar'?'أضف تعليقًا':'Add comment',exact:true}).first().waitFor()
   const handleDirection=await page.locator('bdi').filter({hasText:'@sample'}).evaluate(e=>getComputedStyle(e).direction)
   assert.equal(handleDirection,'ltr')
   const text=await page.locator('body').innerText()
   const title=await page.title()
   assert.match(title,/Postral/)
   assert(text.includes('معاينة المنشور') && text.includes('Postral'))
   assert.doesNotMatch(text+' '+title,/postiz|gitroom/i)
   const dir=await page.locator('html').getAttribute('dir')
   assert.equal(dir,locale==='ar'?'rtl':'ltr')
   const normalized=text.replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
   const localizedDate=(locale==='ar'?text.includes('تاريخ النشر')&&text.includes('فبراير'):text.includes('Publication Date')&&text.includes('February'))&&normalized.includes('12:00')&&normalized.includes('2030')
   results.push({locale,title,dir,handleDirection,commentAction:true,localizedDate,instant:fixture.publishDate,browserZone:'UTC',timezone:'Asia/Riyadh',visiblePost:true,visibleLegacyMatches:0})
   await page.screenshot({path:'evidence/P05/preview-'+locale+'.png'})
   await page.close()
  }
  const proof={build:fs.readFileSync('apps/frontend/.next/BUILD_ID','utf8').trim(),browser:browser.version(),node:process.version,scope:'Public preview with synthetic API. No social services or real accounts.',results,blocked:[...new Set(blocked)],pageErrors,calls:[...new Set(calls)]}
  fs.writeFileSync('evidence/P05/preview.json',JSON.stringify(proof,null,2)+'\n')
  console.log(proof)
  assert.deepEqual(pageErrors,[])
  assert.deepEqual(blocked,[])
  assert(results.every(r=>r.localizedDate),'Check date label and month in both languages')
 }catch(err){
  console.error(logs.slice(-1300));throw err
 }finally{
  if(app.exitCode===null)app.kill()
  await exit;mock.closeAllConnections();mock.close()
  if(browser)await Promise.race([browser.close(),pause(8000)])
 }
})().catch(e=>{console.error(e);process.exitCode=1})
