'use strict';
const {chromium}=require(process.env.POSTRAL_PLAYWRIGHT || 'playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
  const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'});
  try {
    const page=await browser.newPage({offline:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{if(!req.url().startsWith('file:'))errors.push('network');});
    await page.goto(pathToFileURL('docs/commercial/founder-actions.html').href);
    for(const width of [320,375,1366]){
      await page.setViewportSize({width,height:820});
      for(const lang of ['en','ar']){
        assert.equal(await page.locator('html').getAttribute('lang'),lang);
        assert.equal(await page.locator('article').count(),10);
        await page.locator('input').fill(lang==='en'?'settlement':'التسوية');
        assert.equal(await page.locator('article').count(),1);
        await page.locator('input').clear();
        assert.equal(await page.locator('option').count(),36);
        for(const key of ['mastodon-custom','x','instagram-standalone','tiktok-business','dribbble']){
          await page.selectOption('select',key);
          const status=await page.locator('#status').textContent();
          if(key==='x')assert(status.includes(lang==='en'?'Offline worker receipt verified':'تم التحقق من إيصال النشر'));
          if(key==='mastodon-custom')assert(status.includes(lang==='en'?'keep disabled':'اتركه معطلا'));
          const text=await page.locator('pre').textContent();
          assert(!text.includes('DISABLE_SSRF_PROTECTION'));
          if(key==='dribbble')assert(text.includes('DRIBBBLE_CLIENT_ID=')&&!text.includes('PINTEREST'));
          if(key==='tiktok-business')assert(text.includes('/social/tiktok-business/'));
          assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        }
        await page.click('#locale');
      }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS 10 decisions, 36 adapters, offline English/Arabic at 320/375/1366');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
