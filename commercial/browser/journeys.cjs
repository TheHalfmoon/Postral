'use strict';

// Public-only mode runs anywhere. The full flow requires check.py's private
// network and mail/database control pipe. Never accept an arbitrary app URL.
const assert = require('node:assert/strict');
const {randomBytes,randomUUID,createHash} = require('node:crypto');
const {once} = require('node:events');
const {createInterface} = require('node:readline');
const catalog = require('../../libraries/helpers/src/commercial/catalog.json');
const web = 'http://127.0.0.1:4200';
const api = 'http://127.0.0.1:3000';
const hosted = process.argv[2] === '--isolated';
const siteOnly = process.argv[2] === '--site';
const loopback = '127.0.0.1';
const sharp = require('sharp');
let step = 'setup', status = 0;
const mark = value => {step = value; status = 0;};
const report = (...values) => console.log(JSON.stringify(values));
let input;
async function control(command,tag) {
  assert(hosted && input);
  report(command,tag);
  const {value} = await input.next();
  return JSON.parse(value);
}
const size = async page => assert(await page.evaluate(() =>
  document.documentElement.scrollWidth <= innerWidth + 1));
async function discover(page,site,lang,width) {
  mark('home');
  const path = '/' + lang + '/';
  const checked = async () => {
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    assert.equal(await page.locator('html').getAttribute('dir'),lang==='ar'?'rtl':'ltr');
    await size(page);
  };
  const response = await page.goto(site + path);
  assert.equal(response.status(),200);
  await checked();
  assert.match(await page.title(),/Postral/i);
  if(width < 800) await page.locator('summary').click();
  mark('pricing');
  await page.locator('header a[href="'+path+'pricing"]:visible').click();
  assert.equal(page.url(),site + path + 'pricing');
  await checked();
  assert.equal(await page.locator('[data-plan]').count(),Object.keys(catalog.plans).length);
  assert((await page.locator('main bdi').allTextContents()).includes(String(catalog.trialDays)));
  for(const [id,plan] of Object.entries(catalog.plans)){
    const row = page.locator('[data-plan="'+id+'"]');
    const price = new Intl.NumberFormat(lang==='ar'?'ar-EG':'en-US',
      {style:'currency',currency:catalog.currency,minimumFractionDigits:0});
    const agreement = lang==='ar'?'حسب الاتفاق':'By agreement';
    const selfHosted = lang==='ar'?'استضافة ذاتية':'Self-hosted';
    assert.deepEqual(await row.locator('td').allTextContents(),[
      plan.monthlyCents===null ? (lang==='ar'?agreement:'Custom') : price.format(plan.monthlyCents/100),
      String(plan.limits.channels ?? (id==='community'?selfHosted:agreement)),
    ]);
  }
  mark('signup-link');
  await page.locator('footer a[href="'+path+'sign-up"]').click();
  assert.equal(page.url(),site+path+'sign-up');
  await checked();
  assert.equal(await page.locator('.cta').getAttribute('href'),web+'/auth?postralLocale='+lang);
  assert.deepEqual(await page.context().cookies(),[]);
  report('discovery',lang,width);
}

async function customer(browser,ctx,page,site,settings,lang,width) {
  const tag = lang+'-'+width;
  const email = 'browser-'+tag+'@example.invalid';
  const password = randomBytes(18).toString('hex');
  const company = 'Studio '+tag;
  const workspace = 'المكتب '+tag;
  const text = 'Hello · صباح الخير '+tag;
  const test = id => page.getByTestId(id);
  const click = id => test(id).click();
  const visible = id => test(id).waitFor({state:'visible'});
  const locale = async id => {
    await visible(id);
    await test(id).locator('xpath=ancestor::main[1][@lang="'+lang+'" and @dir="'+(lang==='ar'?'rtl':'ltr')+'"]').waitFor();
    await size(page);
  };
  const enroll = async create => {
    await locale('email');
    if(create) await test('company').fill(company);
    await test('email').fill(email);
    await test('password').fill(password);
    await click('submit');
  };
  const call = async (path,expected=200,action,data) => {
    const result = await page.evaluate(async ({url,action,data})=>{
      const res = await fetch(url,{credentials:'include',...(action?{method:'POST',
        headers:{'Content-Type':'application/json','x-postral-action':action},body:JSON.stringify(data)}:{})});
      return {code:res.status,body:res.ok ? await res.json():null};
    },{url:api+'/commercial/'+path,action,data});
    status=result.code;
    assert.equal(status,expected);
    return result.body;
  };
  const session = async () => {
    const cookies = (await ctx.cookies()).filter(c=>c.name==='auth');
    assert.equal(cookies.length,1);
    const [auth] = cookies;
    assert.equal(auth.domain,loopback);
    assert.equal(auth.path,'/');
    assert(auth?.secure && auth.httpOnly && auth.sameSite==='None');
    assert(!(await page.evaluate(()=>document.cookie.includes('auth='))));
  };
  mark('registration');
  await page.locator('.cta').click();
  await enroll(true);
  await visible('success');
  mark('duplicate');
  await page.reload();
  const denied = async (create,reason) => {
    const failed=page.waitForResponse(r=>r.url()===api+'/auth/'+(create?'register':'login') && r.request().method()==='POST');
    await enroll(create);
    const r=await failed;
    assert.equal(r.status(),400);
    assert.equal(await r.text(),reason);
    await visible('alert');
  };
  await denied(true,'Email already exists');
  mark('activation-required');
  await page.goto(web+'/auth/login');
  await denied(false,'User is not activated');
  assert(!(await ctx.cookies()).some(c=>c.name==='auth'));
  mark('activate');
  const link = await control('inbox',tag);
  assert(link.startsWith(web+'/auth/activate/'));
  await page.goto(link);
  await locale('activate');
  await click('activate');
  await visible('continue');
  mark('secure-session');
  await session();
  mark('onboarding');
  await click('continue');
  await locale('trial-workspace');
  const before = await call('overview');
  assert.equal(before.contract,null);
  assert.equal(before.spaces.length,0);
  assert.equal(before.name,company);
  const org = before.orgId;
  await call('operations',403);
  await call('trial',409,'trial',{name:workspace,expectedOrg:randomUUID()});
  await page.reload();
  await locale('trial-workspace');
  assert.equal((await call('overview')).orgId,org);
  await test('trial-workspace').fill(workspace);
  await click('trial-start');
  await visible('media-workspace');
  const {spaceId} = await call('trial',201,'trial',{name:workspace,expectedOrg:org});
  async function checkWorkspace(){
    const data=await call('overview');
    assert.equal(data.orgId,org);
    assert.deepEqual(data.spaces,[{id:spaceId,name:workspace,brands:1,role:'owner'}]);
    assert.deepEqual(data.history.map(e=>e.kind),['trial']);
    assert.equal(data.contract.plan,catalog.trialPlan);
    assert.equal(data.contract.state,'trial');
  }
  await checkWorkspace();
  await page.reload();
  await locale('media-workspace');
  await checkWorkspace();
  mark('subscription');
  await click('subscription-toggle');
  await visible('subscription-detail');
  await visible('subscription-price');
  mark('ledger');
  const ledger=await call('subscription');
  assert.equal(ledger.contract.state,'trial');
  assert.equal(ledger.contract.plan,catalog.trialPlan);
  assert.equal(ledger.reconciliation.status,'ok');
  assert.equal(ledger.quota.channels.used,0);
  assert.equal(ledger.contract.annualCents,catalog.plans[catalog.trialPlan].annualCents);
  assert.deepEqual(ledger.history.map(row=>row.kind),['trial']);
  report('account',lang,width);

  mark('media');
  await test('media-workspace').selectOption(spaceId);
  await test('media-list').waitFor({state:'attached'});
  await visible('media-file');
  const upload = async buffer=>{
    await test('media-file').setInputFiles({name:'studio.png',mimeType:'image/png',buffer});
    await click('media-upload');
  };
  await upload(Buffer.from('invalid image'));
  await visible('media-error');
  const image = await sharp({create:{width:73,height:39,channels:3,background:'#be5026'}}).png().toBuffer();
  mark('media-quota');
  assert.equal(await control('fill',tag),true);
  const limited=page.waitForResponse(r=>r.url()===api+'/commercial/media' && r.request().method()==='POST');
  await upload(image);
  assert.equal((await limited).status(),429);
  await visible('media-error');
  assert.equal(await control('free',tag),true);
  mark('media-upload');
  await upload(image);
  await visible('media-saved');
  await visible('media-item');
  const mediaId=await test('media-item').getAttribute('data-media-id');
  assert(mediaId);
  const checkImage = async () => {
    await click('media-preview');
    await visible('media-image');
    const data=await test('media-image').evaluate(async el=>{
      await el.decode();
      return [el.naturalWidth,el.naturalHeight];
    });
    assert.deepEqual(data,[73,39]);
    const download=page.waitForEvent('download');
    await click('media-download');
    const file=await download;
    const chunks=[];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    const bytes=Buffer.concat(chunks);
    assert.equal((await sharp(bytes).metadata()).format,'webp');
    await file.delete();
    return createHash('sha256').update(bytes).digest('hex');
  };
  mark('media-digest');
  const digest=await checkImage();
  await upload(image);
  await visible('media-saved');
  assert.equal((await call('media?spaceId='+spaceId)).items.length,1);
  await size(page);

  mark('target');
  assert.deepEqual((await call('targets')).items,[]);
  const channel = await control('target',tag);
  await page.reload();
  await locale('planner-target');
  await test('planner-target').selectOption(channel);
  mark('draft');
  const instant = new Date(Math.ceil(Date.now()/60000)*60000+86400000).toISOString();
  await test('planner-time').fill(instant.slice(0,16));
  await test('planner-draft').fill(text);
  const sent=page.waitForRequest(r=>r.url()===api+'/commercial/drafts' && r.method()==='POST');
  await click('planner-save');
  const draft = (await sent).postDataJSON();
  await visible('planner-saved');
  const {id}=await call('drafts',201,'draft',draft);
  await call('drafts',409,'draft',{...draft,content:'Different'});
  await page.reload();
  mark('recover-draft');
  await visible('review-approve');
  const drafts=(await call('reviews')).items;
  assert.equal(drafts.length,1);
  const [row]=drafts;
  assert.equal(row.id,id);
  assert.equal(row.channelId,channel);
  assert.equal(row.content,text);
  assert.equal(row.publishDate,instant);
  assert.equal(row.decision,null);
  await size(page);
  mark('approve');
  await click('review-approve');
  await click('review-confirm');
  await visible('review-schedule');
  mark('schedule');
  await click('review-schedule');
  await click('schedule-confirm');
  await visible('planner-held-item');
  const checkHold=async()=>{
    await visible('planner-held-item');
    assert.equal(await test('planner-held-item').getAttribute('data-post-id'),id);
    const {items}=await call('calendar');
    assert.equal(items.length,1);
    const [hold]=items;
    for(const field of ['id','content','spaceId','brandId','channelId','revision','publishDate'])
      assert.equal(hold[field],row[field]);
    assert.equal(hold.state,'QUEUE');
    assert.equal(hold.dispatch,'held');
  };
  await checkHold();
  await size(page);
  mark('isolation');
  const visitor=await browser.newContext(settings);
  try{
    assert.equal((await visitor.request.get(api+'/commercial/overview')).status(),401);
    assert.equal((await visitor.request.get(api+'/commercial/media/'+mediaId)).status(),401);
  }finally{await visitor.close();}
  mark('restart');
  await page.goto('about:blank');
  assert.equal(await control('restart',tag),true);
  await page.goto(web+'/billing');
  await locale('media-workspace');
  await session();
  await checkWorkspace();
  await checkHold();
  await test('media-workspace').selectOption(spaceId);
  await visible('media-item');
  assert.equal(await test('media-item').getAttribute('data-media-id'),mediaId);
  assert.equal(await checkImage(),digest);
  const usage=await call('subscription');
  assert.equal(usage.quota.channels.used,1);
  assert.equal(usage.quota.scheduled.used,1);
  assert(usage.quota.storageBytes.used>0);
  report('persistence',lang,width);
  mark('returning-login');
  await ctx.clearCookies();
  await page.goto(site+'/'+lang+'/sign-in');
  await page.locator('a.cta[href*="/auth/login"]').click();
  await enroll(false);
  await locale('media-workspace');
  await session();
  await checkWorkspace();
  await checkHold();
  mark('expiry');
  assert.equal(await control('expire',tag),true);
  assert.equal((await call('overview')).contract.state,'expired');
  const expired=await call('subscription');
  assert.equal(expired.contract.state,'expired');
  assert.equal(expired.quota.channels.limit,0);
  assert.equal(expired.quota.scheduled.used,1);
  assert.deepEqual((await call('targets')).items,[]);
  await call('drafts',403,'draft',{...draft,requestId:randomUUID()});
  report('returning',lang,width);
}

async function main() {
  assert(hosted || siteOnly);
  if(hosted) {
    assert.equal(process.ppid,1);
    assert.equal(require('node:os').networkInterfaces().lo[0].address,loopback);
    assert.deepEqual(Object.keys(require('node:os').networkInterfaces()),['lo']);
    input=createInterface({input:process.stdin})[Symbol.asyncIterator]();
  }
  const {chromium}=require(hosted?process.env.HOME+'/node_modules/playwright-core':process.env.POSTRAL_PLAYWRIGHT||'playwright');
  const {createSite}=await import('../../marketing/site.mjs');
  const site=createSite({POSTRAL_SITE_URL:'http://127.0.0.1:4300',POSTRAL_APP_URL:web});
  site.listen(hosted?4300:0,loopback);
  await once(site,'listening');
  const origin='http://'+loopback+':'+site.address().port;
  let browser;
  try {
    browser=await chromium.launch({headless:true,...(hosted?{channel:'chrome'}:
      process.platform==='win32'?{channel:'msedge'}:{}),args:['--disable-background-networking']});
    for(const lang of ['en','ar']) for(const width of [1366,375]) {
      const settings={viewport:{width,height:860},isMobile:width<800,hasTouch:width<800,
        locale:lang==='en'?'ar-EG':'en-US',timezoneId:'Asia/Riyadh',serviceWorkers:'block'};
      const ctx=await browser.newContext(settings);
      try {
        ctx.setDefaultTimeout(15000);
        await ctx.route('**/*',r=>[origin,...(hosted?[web,api]:[])].includes(new URL(r.request().url()).origin)?
          r.continue():r.abort());
        const page=await ctx.newPage();
        page.on('response',r=>{if(r.status()>=400 && r.url().startsWith(api+'/')) status=r.status();});
        await discover(page,origin,lang,width);
        if(hosted) await customer(browser,ctx,page,origin,settings,lang,width);
      }finally{await ctx.close();}
    }
    report('complete');
  }finally{
    await browser?.close();
    site.closeAllConnections();
    site.close();
  }
}
main().catch(error=>{
  const line=error.stack?.match(/journeys\.cjs:(\d+):/)?.[1]||0;
  report('failed',step,status,Number(line));
  process.exitCode=1;
}).finally(()=>{if(hosted)process.stdin.destroy()});
