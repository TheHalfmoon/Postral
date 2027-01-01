'use strict';
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {writeFileSync} = require('node:fs');
const {randomBytes} = require('node:crypto');
const web = 'http://127.0.0.1:4200';
let step = 'launch';
(async()=>{
  const browser=await chromium.launch({executablePath:'/opt/google/chrome/chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const context=await browser.newContext({locale:'en-US',timezoneId:'UTC'});
    const page=await context.newPage();
    page.setDefaultTimeout(45000);
    await page.route('**/*', route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    if(process.env.PAIRED_PREVIEW) {
      step='preview';
      const target=web+'/p/'+encodeURIComponent(process.env.PAIRED_PREVIEW);
      console.log('PREVIEW navigation');
      let response=await page.goto(target,{waitUntil:'domcontentloaded',timeout:135000});
      const statuses=[response.status()];
      if(response.status()===500) {
        console.log('PREVIEW retry');
        response=await page.reload({waitUntil:'domcontentloaded',timeout:60000});
        statuses.push(response.status());
      }
      console.log('PREVIEW response',response.status());
      if(response.status()===500) {
        writeFileSync('thread.json',JSON.stringify({statuses}));
        return;
      }
      assert.equal(response.status(),200);
      const en=page.locator('.preview').filter({hasText:'Updated thread'}).first();
      const ar=page.locator('.preview p').filter({hasText:'تحديث جديد'}).first();
      const link=en.locator('a');
      const picture=page.locator('img[src="'+process.env.PAIRED_IMAGE+'"]').first();
      try {
        await Promise.all([en.waitFor(),ar.waitFor(),link.waitFor(),picture.waitFor()]);
      } finally {
        const selectors=[page.locator('.preview'),en,ar,link,picture,page.locator('img'),page.locator('[dir=rtl]')];
        console.log('PREVIEW counts',...(await Promise.all(selectors.map(s=>s.count()))));
        console.log('PREVIEW visible',...(await Promise.all(selectors.slice(1,5).map(async s=>Number(await s.isVisible())))));
      }
      console.log('PREVIEW decode');
      assert.equal(await page.getByText('First version',{exact:true}).count(),0);
      const dimensions=await picture.evaluate(async element=>{
        await element.decode();
        return [element.naturalWidth,element.naturalHeight];
      });
      writeFileSync('thread.json',JSON.stringify({statuses,en:(await en.innerText()).trim(),ar:(await ar.innerText()).trim(),
        link:await link.getAttribute('href'),image:dimensions,direction:await ar.getAttribute('dir'),css:await ar.evaluate(el=>getComputedStyle(el).direction)}));
      return;
    }
    step='login';
    await page.goto(web+'/auth/login',{waitUntil:'domcontentloaded'});
    await page.locator('input[type=password]').first().waitFor();
    step='register';
    await page.goto(web+'/auth',{waitUntil:'domcontentloaded'});
    await page.locator('input[name=company]').waitFor();
    await page.waitForLoadState('networkidle');
    const password=randomBytes(20).toString('hex');
    async function register(email) {
      step='email';
      await page.locator('input[type=email]').first().fill(email);
      await page.locator('input[type=password]').first().fill(password);
      await page.locator('input[name=company]').fill('Paired browser');
      step='submit';
      const [result]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/auth/register')&&r.request().method()==='POST'),
        page.locator('form').filter({has:page.locator('input[name=company]')}).locator('button[type=submit]').last().click()
      ]);
      step='status';
      return result.status();
    }
    step='duplicate';
    const duplicate=await register('cw02-a@example.invalid');
    assert.equal(duplicate,400);
    step="message";
    await page.getByText(/email already exists/i).first().waitFor();
    step='new';
    const created=await register('paired@example.invalid');
    assert.equal(created,200);
    step='activation';
    await page.waitForURL('**/auth/activate');
    await page.locator('body').getByText(/email|inbox/i).first().waitFor();
    writeFileSync('visible.json',JSON.stringify({login:true,register:true,duplicate,new:created,activation:true}));
  } finally { await browser.close(); }
})().catch(e=>{console.log('FAILED_BROWSER',step,e.name);process.exitCode=1;});
