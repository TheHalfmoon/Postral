// Isolated owner profile and synthetic content. No prior browser state or provider requests.
const { chromium }=require(process.env.POSTRAL_PLAYWRIGHT||'D:/Postral-work/node_modules/playwright')
const {spawn}=require('node:child_process')
const {createHash,randomBytes}=require('node:crypto')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {once}=require('node:events')
const pause=require('node:timers/promises').setTimeout
const exe=path.resolve(process.argv[2]),token=randomBytes(32).toString('hex')
function stats(a){
 a.sort((x,y)=>x-y)
 const v=p=>Number(a[Math.ceil(p*a.length/100)-1].toFixed(3))
 return {samples:a.length,p50:v(50),p95:v(95),p99:v(99)}
}
;(async()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'postral-latency-'))
 const child=spawn(exe,[],{windowsHide:true,env:{...process.env,POSTRAL_SERVER_HOME:home,POSTRAL_SERVER_PORT:'0',POSTRAL_SERVER_TOKEN:token}})
 const closed=once(child,'close')
 let browser,result,output=''
 child.stdout.on('data',b=>output+=b)
 try{
  for(let i=0;i<300&&!output.includes('\n');i++)await pause(100)
  const origin=output.match(/^Postral personal studio (http:\/\/127\.0\.0\.1:\d+)\r?\n/)?.[1]
  assert(origin)
  async function cmd(body){
   const response=await fetch(origin+'/api/command',{headers:{authorization:'Bearer '+token,'content-type':'application/json'},method:'POST',body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
   assert.equal(response.status,200)
   return response.json()
  }
  const {id:brand}=await cmd({op:'brand',name:'Test'})
  const write=[],read=[]
  for(let i=0;i<100;i++){
   const ref={brand,id:'sample-'+i}
   const start=performance.now()
   const draft=await cmd({...ref,op:'draft',account:'threads',body:'منشور تجريبي '+i})
   write.push(performance.now()-start)
   assert.equal(draft.state,'draft')
   if(i<30){
    await cmd({...ref,op:'approve',rev:1})
    await cmd({...ref,op:'schedule',rev:2,at:Math.floor(Date.now()/1000)+600+60*i})
   }
  }
  for(let i=0;i<100;i++){
   const start=performance.now()
   const view=await cmd({op:'snapshot',brand})
   read.push(performance.now()-start)
   assert.equal(view.posts.length,100)
  }
  browser=await chromium.launch({channel:'msedge',headless:true})
  const page=await browser.newPage({viewport:{width:1300,height:820}})
  const errors=[]
  page.on('pageerror',()=>errors.push('page'))
  page.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('off-origin')})
  await page.goto(origin)
  await page.fill('#token',token)
  await page.press('#token','Enter')
  await page.click('[data-do=lang]')
  assert.equal(await page.getAttribute('html','dir'),'rtl')
  await page.click('[data-do=calendar]')
  await page.waitForSelector('.calendar')
  await page.screenshot({path:'evidence/P20/calendar-ar.png'})
  const transitions=await page.evaluate(async()=>{
    const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    const samples=[]
    for(let i=0;i<50;i++){
     const key=i%2?'prev':'next'
     const button=document.querySelector('[data-do="'+key+'"]')
     const old=document.querySelector('.calendar')
     const start=performance.now()
     button.click()
     await frames()
     const now=document.querySelector('.calendar')
     if(!now||now===old)throw Error('calendar did not rerender')
     samples.push(performance.now()-start)
    }
    return samples
  })
  assert.deepEqual(errors,[])
  result={sha256:createHash('sha256').update(fs.readFileSync(exe)).digest('hex'),browser:browser.version(),runtime:process.version,fixture:'One owner, 100 posts, 30 scheduled, loopback fetch with connection reuse, no concurrency. Arabic month change to second animation frame in headless Edge, 1300 x 820. Milliseconds.',draft:stats(write),snapshot:stats(read),month:stats(transitions)}
 }finally{
  if(browser)await browser.close()
  if(child.exitCode===null)child.kill()
  await closed
  fs.rmSync(home,{recursive:true,maxRetries:4,retryDelay:200})
 }
 console.log(result)
 fs.writeFileSync('evidence/P20/loopback.json',JSON.stringify(result,null,2)+'\n')
})().catch(e=>{console.error(String(e).replaceAll(token,'[private]'));process.exitCode=1})
