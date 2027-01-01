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
    step='login';
    await page.goto(web+'/auth/login',{waitUntil:'domcontentloaded'});
    await page.locator('input[type=password]').first().waitFor();
    step='register';
    await page.goto(web+'/auth',{waitUntil:'domcontentloaded'});
    const password=randomBytes(20).toString('hex');
    async function register(email) {
      await page.locator('input[type=email]').first().fill(email);
      await page.locator('input[type=password]').first().fill(password);
      await page.locator('input[name=company]').fill('Paired browser');
      const result=page.waitForResponse(r=>r.url().endsWith('/auth/register')&&r.request().method()==='POST');
      await page.locator('button[type=submit]').first().click();
      return (await result).status();
    }
    step='duplicate';
    const duplicate=await register('cw02-a@example.invalid');
    assert.equal(duplicate,400);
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
