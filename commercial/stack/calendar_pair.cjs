'use strict';
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const web='http://127.0.0.1:4200';
const week=web+'/launches?display=week&startDate=2031-01-06&endDate=2031-01-12';
const {cookie,key}=JSON.parse(readFileSync(0,'utf8'));
let stage='initial';
(async()=>{
  const browser=await chromium.launch({executablePath:'/opt/google/chrome/chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    assert(cookie.startsWith('auth='));
    async function open(timezoneId) {
      stage=timezoneId+' open';
      const context=await browser.newContext({timezoneId,locale:'en-US',serviceWorkers:'block',viewport:{width:1680,height:1120}});
      await context.addCookies([{url:web,name:'auth',value:cookie.slice(5),httpOnly:true}]);
      await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
      const page=await context.newPage();
      page.setDefaultTimeout(45000);
      page.on('pageerror',error=>{
        const message=String(error.message);
        const kind=['ENOENT','ChunkLoadError','Hydration','TypeError','ReferenceError']
          .find(code=>message.includes(code))||'other';
        console.error('CALENDAR script',kind);
      });
      page.on('response',response=>{
        const path=new URL(response.url()).pathname;
        if(['/posts','/user/self','/integrations/list'].includes(path)){
          console.error('CALENDAR status',path,response.status());
        }
      });
      const response=await page.goto(week,{waitUntil:'domcontentloaded',timeout:185000});
      assert.equal(response.status(),200);
      assert.equal(new URL(page.url()).pathname,'/launches');
      return page;
    }
    // Eight columns including the hour rail and eight header cells. Only the
    // rendered weekly grid has 24 such rows. Each slot starts at a full hour.
    function slot(page,day,hour) {
      const grid=page.locator('div.grid[class*="136px_repeat"]');
      return grid.locator(':scope > div').nth(8*(hour+1)+day+1).locator(':scope > div').first();
    }
    async function visible(page,day,hour,label){
      stage=label+' '+day+' '+hour;
      const post=slot(page,day,hour).locator('div[draggable="true"]').filter({hasText:'ZoneMove'});
      try {
        await post.waitFor({state:'visible'});
      } catch (error) {
        console.error('CALENDAR counts',await page.locator('div.grid[class*="136px_repeat"]').count(),
          await page.locator('div[draggable="true"]').count(),
          await page.getByText('ZoneMove',{exact:true}).count());
        if (error.name !== 'TimeoutError' || !label.endsWith('initial')) throw error;
        // One cold hydration retry before any drag or write.
        console.error('CALENDAR retry',label);
        const retry=await page.reload({waitUntil:'domcontentloaded',timeout:75000});
        assert.equal(retry.status(),200);
        await post.waitFor({state:'visible'});
      }
      assert.equal(await page.locator('div[draggable="true"]').filter({hasText:'ZoneMove'}).count(),1);
      return post;
    }
    const riyadh=await open('Asia/Riyadh');
    await visible(riyadh,2,3,'Riyadh initial');
    const utc=await open('UTC');
    await visible(utc,2,0,'UTC initial');
    await riyadh.bringToFront();
    const source=await visible(riyadh,2,3,'Riyadh drag source');
    stage='drop';
    const [put]=await Promise.all([
      riyadh.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/posts/'+key+'/date')&&r.request().method()==='PUT'),
      source.dragTo(slot(riyadh,2,1))
    ]);
    stage='date write';
    assert.equal(put.status(),200);
    const payload=put.request().postDataJSON();
    assert.equal(payload.date,'2031-01-07T22:00:00');
    assert.equal(payload.action,'schedule');
    await riyadh.reload({waitUntil:'domcontentloaded'});
    await visible(riyadh,2,1,'Riyadh reload');
    await utc.reload({waitUntil:'domcontentloaded'});
    await visible(utc,1,22,'UTC reload');
    process.stdout.write(JSON.stringify({riyadh:['Wed 03','Wed 01'],utc:['Wed 00','Tue 22'],
      action:payload.action,put:put.status(),date:new Date(payload.date+'Z').toISOString()}));
  } finally { await browser.close(); }
})().catch(error=>{console.error('CALENDAR failure',stage,error.name);process.exitCode=1});
