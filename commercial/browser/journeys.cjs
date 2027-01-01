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
const destinations=new Set(), refusals=new Set();
function routeTo(allowed){
  return route=>{
    const url=new URL(route.request().url());
    const ok=allowed.includes(url.origin);
    if(hosted) {
      if (!ok) {
        const group=['127.0.0.1','localhost','[::1]'].includes(url.hostname)?'local':
          ['postiz','gitroom','googleapis','gstatic','stripe','sentry','github','gravatar','jsdelivr',
           'facebook','plausible','youtube','datafa','googletagmanager','intercom','cloudflare']
            .find(label=>url.hostname.split('.').includes(label)) || 'other';
        const category=group+'-'+route.request().resourceType();
        if (!refusals.has(category)) report('denied',step,group,route.request().resourceType());
        refusals.add(category);
      }
      destinations.add(ok?url.origin:'blocked');
    }
    return ok ? route.continue() : route.abort();
  };
}
let step = 'setup', status = 0;
const mark = value => {
  step = value; status = 0;
  if (hosted && value.startsWith('close-')) report('checkpoint',value);
};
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

// Independent in-memory USTAR reader for the two small synthetic exports.
// Never extract browser-provided paths into the runner's filesystem.
function workspaceFiles(bytes) {
  const files=new Map();
  assert.equal(bytes.length%512,0);
  for(let offset=0;offset<bytes.length;){
    const block=bytes.subarray(offset,offset+512);
    if(block.every(n=>n===0)){
      assert(bytes.length-offset>=1024 && bytes.subarray(offset).every(n=>n===0));
      return files;
    }
    const value=(start,end)=>block.toString('ascii',start,end).split('\0')[0].trim();
    assert.equal(value(257,263),'ustar');
    assert.equal(value(263,265),'00');
    assert.equal(value(345,500),'');
    assert.equal(value(156,157),'0');
    const name=value(0,100);
    assert.match(name,/^(workspace\.json|media\/[0-9a-f-]{36}\.webp)$/);
    assert(!files.has(name));
    const octal=(start,end)=>{
      const raw=value(start,end);
      assert.match(raw,/^[0-7]+$/);
      return parseInt(raw,8);
    };
    assert.equal(octal(148,156),block.reduce((sum,n,i)=>sum+(i>=148 && i<156?32:n),0));
    const length=octal(124,136);
    offset+=512;
    const end=offset+Math.ceil(length/512)*512;
    assert(end<=bytes.length && bytes.subarray(offset+length,end).every(n=>n===0));
    files.set(name,bytes.subarray(offset,offset+length));
    offset=end;
  }
  assert.fail('Incomplete archive');
}

// Isolated synthetic sessions only. Do not capture links, tokens or typed fields.
async function capture(page,lang,width,name) {
  if (!hosted) return;
  const path = require('node:path').join(process.env.HOME,'views',lang+'-'+width+'-'+name+'.png');
  await page.screenshot({path,animations:'disabled',mask:[
    page.locator('input, textarea, pre, code, [contenteditable], [data-sensitive]'),
    page.getByText(/@|[a-f0-9]{24,}/i)
  ]});
}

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
  await capture(page,lang,width,'home');
  if(width < 800) await page.locator('summary').click();
  mark('pricing');
  await page.locator('header a[href="'+path+'pricing"]:visible').click();
  assert.equal(page.url(),site + path + 'pricing');
  await checked();
  assert.equal(await page.locator('[data-plan]').count(),Object.keys(catalog.plans).length);
  assert((await page.locator('main bdi').allTextContents()).includes(catalog.trialDays.toLocaleString(lang==='ar'?'ar-EG':'en-US')));
  for(const [id,plan] of Object.entries(catalog.plans)){
    const row = page.locator('[data-plan="'+id+'"]');
    const price = new Intl.NumberFormat(lang==='ar'?'ar-EG':'en-US',
      {style:'currency',currency:catalog.currency,currencyDisplay:lang==='ar'?'code':'symbol',minimumFractionDigits:0});
    const agreement = lang==='ar'?'حسب الاتفاق':'By agreement';
    const selfHosted = lang==='ar'?'استضافة ذاتية':'Self-hosted';
    assert.deepEqual(await row.locator('td').allTextContents(),[
      plan.monthlyCents===null ? (lang==='ar'?agreement:'Custom') : price.format(plan.monthlyCents/100),
      String(plan.limits.channels?.toLocaleString(lang==='ar'?'ar-EG':'en-US') ?? (id==='community'?selfHosted:agreement)),
    ]);
  }
  await capture(page,lang,width,'pricing');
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
  const call = async (path,expected=200,action,data,tab=page) => {
    const result = await tab.evaluate(async ({url,action,data})=>{
      const res = await fetch(url,{credentials:'include',...(action?{method:'POST',
        headers:{'Content-Type':'application/json','x-postral-action':action},body:JSON.stringify(data)}:{})});
      return {code:res.status,body:res.ok ? await res.json():null};
    },{url:api+'/commercial/'+path,action,data});
    status=result.code;
    assert.equal(status,expected);
    return result.body;
  };
  // The request client omits Secure cookies on numeric HTTP loopback. Replay
  // the very same browser session explicitly before and after every revocation.
  const snapshotCookies=async context=>{
    const cookies=await context.cookies();
    assert(cookies.some(c=>c.name==='auth' && c.value && c.httpOnly));
    assert(cookies.every(c=>c.domain===loopback));
    return cookies.map(c=>c.name+'='+c.value).join('; ');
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
  await capture(page,lang,width,'onboarding');
  mark('onboarding');
  await click('continue');
  await locale('trial-workspace');
  mark('language-menu');
  for (const choice of [lang==='ar'?'en':'ar',lang]) {
    await test('language-menu').focus();
    await page.keyboard.press('Enter');
    const option=page.locator('button[lang="'+choice+'"][aria-pressed]');
    await option.click();
    await test('trial-workspace').locator('xpath=ancestor::main[1][@lang="'+choice+'"]').waitFor();
  }
  await locale('trial-workspace');
  const before = await call('overview');
  assert.equal(before.contract,null);
  assert.equal(before.spaces.length,0);
  assert.equal(before.name,company);
  const org = before.orgId;
  await call('operations',403);
  await call('trial',409,'trial',{name:workspace,expectedOrg:randomUUID()});
  mark('account-preferences');
  const originalProfile=await call('preferences');
  assert.deepEqual(Object.keys(originalProfile).sort(),['bio','failure','info','name','revision','streak','success']);
  const profileName='Editor محرر '+tag, bio='قصة قصيرة · '+tag;
  const proposed={...originalProfile,name:profileName,bio,info:!originalProfile.info,expectedOrg:org};
  await call('preferences',400,'preferences',{...proposed,userId:randomUUID()});
  await call('preferences',409,'preferences',{...proposed,expectedOrg:randomUUID()});
  await click('preferences-open');
  await test('profile-name').fill(profileName);
  await test('profile-bio').fill(bio);
  await click('mail-info');
  await click('preferences-save');
  await visible('preferences-saved');
  await size(page);
  await call('preferences',409,'preferences',{...proposed,name:'Stale edit'});
  const savedProfile=await call('preferences');
  assert.notEqual(savedProfile.revision,originalProfile.revision);
  assert.deepEqual(savedProfile,{...originalProfile,name:profileName,bio,info:proposed.info,revision:savedProfile.revision});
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
  mark('section-jumps');
  for (const id of ['compose-post','draft-reviews','held-posts','publishing-history',
                    'workspace-images','workspace-team','workspace-plan']) {
    const button=test('jump-'+id);
    await button.focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),id);
    await size(page);
  }
  mark('subscription');
  await click('subscription-toggle');
  await visible('subscription-detail');
  await visible('subscription-price');
  await test('storage-exact').locator('summary').focus();
  await page.keyboard.press('Enter');
  await test('storage-exact').locator('p').waitFor({state:'visible'});
  await size(page);
  await page.keyboard.press('Enter');
  await test('storage-exact').locator('p').waitFor({state:'hidden'});
  mark('ledger');
  const ledger=await call('subscription');
  assert.equal(ledger.contract.state,'trial');
  assert.equal(ledger.contract.plan,catalog.trialPlan);
  assert.equal(ledger.reconciliation.status,'ok');
  assert.equal(ledger.quota.channels.used,0);
  assert.equal(ledger.contract.annualCents,catalog.plans[catalog.trialPlan].annualCents);
  assert.deepEqual(ledger.history.map(row=>row.kind),['trial']);
  mark('plan-quote');
  const proposal={expectedOrg:org,version:catalog.version,plan:'business',cycle:'monthly'};
  await call('plan-quote',409,'plan-quote',{...proposal,expectedOrg:randomUUID()});
  await call('plan-quote',400,'plan-quote',{...proposal,cycle:'annual'});
  await call('plan-quote',400,'plan-quote',{...proposal,amountCents:1});
  await call('plan-quote',409,'plan-quote',{...proposal,version:'stale-catalog'});
  await test('quote-plan').selectOption(proposal.plan);
  await click('quote-preview');
  await visible('quote-result');
  assert.equal(await test('quote-price').textContent(),await page.evaluate(
    ({lang,cents})=>new Intl.NumberFormat(lang,{style:'currency',currency:'USD',currencyDisplay:'code'}).format(cents/100),
    {lang,cents:catalog.plans.business.monthlyCents}));
  assert((await test('quote-members').textContent()).includes(lang==='ar'?'ضمن الحد':'Within limit'));
  await size(page);
  await test('quote-code').fill('lab-15');
  assert.equal(await test('quote-result').count(),0);
  await click('quote-preview');
  await visible('quote-first');
  const monthly=catalog.plans.business.monthlyCents;
  assert.equal(await test('quote-first').textContent(),await page.evaluate(
    ({lang,cents})=>new Intl.NumberFormat(lang,{style:'currency',currency:'USD',currencyDisplay:'code'}).format(cents/100),
    {lang,cents:monthly-Math.floor(monthly*15/100)}));
  await size(page);
  await test('quote-first').evaluate(el=>el.scrollIntoView({block:'center'}));
  await capture(page,lang,width,'offer');
  await test('quote-plan').selectOption('agency');
  await click('quote-preview');
  await visible('quote-failed');
  await test('quote-code').fill('');
  assert.equal(await test('quote-result').count(),0);
  await click('quote-preview');
  await visible('quote-result');
  assert.deepEqual(await call('subscription'),ledger);
  report('account',lang,width);

  await capture(page,lang,width,'workspace');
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
  const pixels=Buffer.alloc(4096*2048*3);
  for(let i=0; i<pixels.length; i+=3){
    pixels[i]=(i/3%4096)>>>4;
    pixels[i+1]=(i/3)>>>15;
    pixels[i+2]=64;
  }
  const image=await sharp(pixels,{raw:{width:4096,height:2048,channels:3}}).png({compressionLevel:2}).toBuffer();
  assert(image.length<5*1024*1024);
  mark('media-conversion');
  const broken=Buffer.from(image);
  broken[broken.indexOf('IDAT')+6]^=255;
  assert.equal((await sharp(broken).metadata()).format,'png');
  await assert.rejects(sharp(broken).webp().toBuffer());
  const corrupt=page.waitForResponse(r=>r.url()===api+'/commercial/media' && r.request().method()==='POST');
  await upload(broken);
  assert.equal((await corrupt).status(),400);
  await visible('media-error');
  assert.deepEqual((await call('media?spaceId='+spaceId)).items,[]);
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
    assert.deepEqual(data,[3072,1536]);
    const download=page.waitForEvent('download');
    await click('media-download');
    const file=await download;
    const chunks=[];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    const bytes=Buffer.concat(chunks);
    assert.equal((await sharp(bytes).metadata()).format,'webp');
    assert(bytes.length<image.length);
    await file.delete();
    return createHash('sha256').update(bytes).digest('hex');
  };
  mark('media-digest');
  const digest=await checkImage();
  await upload(image);
  await visible('media-saved');
  assert.equal((await call('media?spaceId='+spaceId)).items.length,1);
  await size(page);

  let guestAddress;
  mark('guest-registration');
  const guestCtx=await browser.newContext(settings);
  try {
    guestCtx.setDefaultTimeout(15000);
    await guestCtx.route('**/*',routeTo([web,api]));
    const guest=await guestCtx.newPage();
    const guestTest=id=>guest.getByTestId(id);
    await guest.goto(web+'/auth?postralLocale='+lang);
    await guestTest('company').fill('Contributor '+tag);
    await guestTest('email').fill('guest-'+tag+'@example.invalid');
    await guestTest('password').fill(randomBytes(18).toString('hex'));
    await guestTest('submit').click();
    await guestTest('success').waitFor();
    const activation=await control('guest-inbox',tag);
    assert(activation.startsWith(web+'/auth/activate/'));
    await guest.goto(activation);
    await guestTest('activate').click();
    await guestTest('continue').click();
    await guestTest('trial-workspace').waitFor();
    const guestBefore=await call('overview',200,null,null,guest);
    assert.notEqual(guestBefore.orgId,org);
    assert.equal(guestBefore.contract,null);
    await guestTest('team-toggle').click();
    await guestTest('team-inbox-empty').waitFor();
    const address=await guestTest('team-address').textContent();
    guestAddress=address;
    assert.equal(address,(await call('team',200,null,null,guest)).address);
    assert.equal(await guestTest('team-address').locator('xpath=ancestor::main[1]').getAttribute('lang'),lang);
    await size(guest);

    mark('team-seat');
    await click('team-toggle');
    await locale('team-capacity');
    assert(await test('team-invite').isDisabled());
    const label='Guest · مساهم '+tag;
    await call('team',409,'team',{expectedOrg:org,action:'invite',spaceId,address,label});
    assert.equal(await control('team-enable',tag),true);
    await click('team-refresh');
    const seats=used=>page.locator('[data-testid="team-seats"][data-limit="'+
      catalog.plans.professional.limits.members+'"][data-used="'+used+'"]').waitFor();
    await seats(1);

    const inbox=async()=>(await call('team',200,null,null,guest)).inbox;
    const incoming=state=>guest.locator('[data-testid="team-incoming"][data-state="'+state+'"]');
    const outgoing=state=>page.locator('[data-testid="team-outgoing"][data-state="'+state+'"]');
    const submit=async (tab,button,code=201)=>{
      const response=tab.waitForResponse(r=>r.url()===api+'/commercial/team' && r.request().method()==='POST');
      await tab.getByTestId(button).click();
      const reply=await response;
      status=reply.status();
      assert.equal(status,code);
      if(reply.ok()) return (await reply.json()).id;
    };
    const invite=async()=>{
      await test('team-recipient').fill(address);
      await test('team-label').fill(label);
      const invitation=await submit(page,'team-invite');
      assert(invitation);
      await seats(2);
      assert.equal(await outgoing('pending').getAttribute('data-id'),invitation);
      await size(page);
      await guestTest('team-refresh').click();
      assert.equal(await incoming('pending').getAttribute('data-id'),invitation);
      assert((await incoming('pending').textContent()).includes(workspace));
      assert.deepEqual(await inbox(),[{id:invitation,space:workspace,state:'pending',brands:[]}]);
      assert.equal(await guestTest('team-brand').count(),0);
      await size(guest);
      return invitation;
    };
    const remove=async invitation=>{
      assert.equal(await submit(page,'team-revoke'),invitation);
      await visible('team-outbox-empty');
      await seats(1);
    };
    mark('team-accept');
    const accepted=await invite();
    await call('team',409,'team',{expectedOrg:org,action:'accept',id:accepted});
    assert.equal(await submit(guest,'team-accept'),accepted);
    assert.equal(await incoming('accepted').getAttribute('data-id'),accepted);
    await call('team',409,'team',{expectedOrg:guestBefore.orgId,action:'accept',id:accepted},guest);
    await click('team-refresh');
    assert.equal(await outgoing('accepted').getAttribute('data-id'),accepted);
    await seats(2);
    assert.deepEqual(await inbox(),[{id:accepted,space:workspace,state:'accepted',brands:[workspace]}]);
    assert.equal(await guestTest('team-brand').textContent(),workspace);
    // Access is to the invited workspace only. The guest's own tenant remains selected.
    assert.deepEqual(await call('overview',200,null,null,guest),guestBefore);
    await guest.reload();
    await guestTest('team-toggle').click();
    assert.equal(await incoming('accepted').getAttribute('data-id'),accepted);

    assert.equal(await guestTest('team-brand').textContent(),workspace);
    mark('contribution-assign');
    const ownerRequest={expectedOrg:org,inviteId:accepted};
    const guestRequest={expectedOrg:guestBefore.orgId,inviteId:accepted};
    const contribute=(tab,data,expected=201)=>call('contribution',expected,'contribution',
      {...(tab===page?ownerRequest:guestRequest),...data},tab);
    const view=tab=>contribute(tab,{action:'view'});
    const stage=(tab,state)=>tab.locator('[data-testid="contribution-brief"][data-state="'+state+'"]');
    const assertStage=async(tab,state,briefId)=>{
      const row=stage(tab,state);
      await row.waitFor();
      assert.equal(await row.getAttribute('data-id'),briefId);
      assert.equal(await row.getAttribute('data-digest'),digest);
      await size(tab);
    };
    const initial=await view(guest);
    assert.equal(initial.owner,false);
    assert.equal(initial.brief,null);
    assert.deepEqual(initial.images,[]);
    await call('media/'+mediaId,404,null,null,guest);
    await contribute(guest,{action:'assign',mediaId},403);
    await click('contribution-toggle');
    await test('contribution-image-select').selectOption(mediaId);
    await click('contribution-assign');
    await stage(page,'assigned').waitFor();
    const briefId=await stage(page,'assigned').getAttribute('data-id');
    assert(briefId);
    await assertStage(page,'assigned',briefId);
    const preview=guest.waitForResponse(r=>r.url()===api+'/commercial/contribution' &&
      r.request().method()==='POST' && r.request().postDataJSON().action==='preview');
    await guestTest('contribution-toggle').click();
    await assertStage(guest,'assigned',briefId);
    const shared=await preview;
    assert.equal(shared.status(),201);
    assert.equal(createHash('sha256').update(await shared.body()).digest('hex'),digest);
    const dimensions=await guestTest('contribution-image').evaluate(async image=>{
      await image.decode();
      return [image.naturalWidth,image.naturalHeight];
    });
    assert.deepEqual(dimensions,[3072,1536]);

    mark('contribution-submit');
    const copy='For review · للمراجعة '+tag;
    await guestTest('contribution-text').fill(copy);
    await guestTest('contribution-submit').click();
    await assertStage(guest,'submitted',briefId);
    assert.equal(await guestTest('contribution-copy').textContent(),copy);
    const revision={briefId,digest};
    await contribute(guest,{...revision,action:'submit',text:copy+' changed'},409);
    await contribute(guest,{...revision,expectedText:copy,action:'approve'},403);
    const submitted=await view(page);
    assert.equal(submitted.owner,true);
    assert.deepEqual(submitted.images,[]);
    assert.equal(submitted.brief.id,briefId);
    assert.equal(submitted.brief.digest,digest);
    assert.equal(submitted.brief.text,copy);
    assert.equal(submitted.brief.state,'submitted');

    mark('contribution-approve');
    await click('contribution-refresh');
    await assertStage(page,'submitted',briefId);
    assert.equal(await test('contribution-copy').textContent(),copy);
    const altered=(digest[0]==='0'?'1':'0')+digest.slice(1);
    await contribute(page,{...revision,expectedText:copy,action:'approve',digest:altered},409);
    await contribute(page,{...revision,action:'approve'},400);
    await contribute(page,{...revision,expectedText:copy+' changed',action:'approve'},409);
    await click('contribution-approve');
    await assertStage(page,'approved',briefId);
    await guestTest('contribution-refresh').click();
    await assertStage(guest,'approved',briefId);
    assert.equal(await guestTest('contribution-copy').textContent(),copy);
    const approved={...submitted.brief,state:'approved'};
    assert.deepEqual((await view(guest)).brief,approved);
    await contribute(guest,{...revision,action:'submit',text:copy+' changed'},409);
    await contribute(page,{...revision,expectedText:copy,action:'return'},409);
    assert.deepEqual((await view(page)).brief,approved);
    report('contribution',lang,width);

    mark('team-remove');
    await remove(accepted);
    await contribute(guest,{action:'view'},403);
    await contribute(guest,{...revision,action:'preview'},403);
    await guestTest('team-refresh').click();
    await guestTest('team-inbox-empty').waitFor();
    assert.deepEqual(await inbox(),[]);
    assert.equal(await guestTest('team-brand').count(),0);
    mark('team-revoke');
    const revoked=await invite();
    assert.notEqual(revoked,accepted);
    await remove(revoked);
    // A stale tab can still click Accept, but no grant should survive.
    await submit(guest,'team-accept',409);
    await guestTest('team-error').waitFor();
    await guestTest('team-inbox-empty').waitFor();
    assert.deepEqual(await inbox(),[]);
    assert.equal(await guestTest('team-brand').count(),0);
    await size(guest);
    assert.equal(await control('team-reset',tag),true);
  } finally {await guestCtx.close();}
  await page.reload();
  await locale('media-workspace');
  await checkWorkspace();
  report('team',lang,width);

  mark('target');
  assert.deepEqual((await call('targets')).items,[]);
  const [channel,second] = await control('target',tag);
  await page.reload();
  await locale('planner-target');
  await test('planner-target').selectOption(channel);
  mark('popup-import');
  await click('popup-open');
  const brand=await test('popup-brand').textContent();
  const dist=require('node:path').resolve('extensions/local-draft/dist');
  const manifest=JSON.parse(require('node:fs').readFileSync(dist+'/manifest.json','utf8'));
  assert.deepEqual(Object.keys(manifest).sort(),
    ['action','content_security_policy','description','icons','manifest_version','name','version']);
  assert.match(manifest.content_security_policy.extension_pages,/connect-src 'none'/);
  const offline=await browser.browserType().launchPersistentContext('',{
    channel:'chromium',headless:true,offline:true,locale:lang,acceptDownloads:true,
    viewport:{width:384,height:600},
    args:['--disable-background-networking','--disable-extensions-except='+dist,'--load-extension='+dist]
  });
  let exported;
  try {
    const popup=await offline.newPage();
    const external=[];
    popup.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.resourceType());});
    await popup.goto('chrome://extensions/');
    const id=await popup.locator('extensions-item').filter({hasText:'Postral Draft'}).getAttribute('id');
    assert.match(id,/^[a-p]{32}$/);
    await popup.goto('chrome-extension://'+id+'/popup.html');
    assert.equal(await popup.evaluate(()=>chrome.runtime.id),id);
    assert.equal(await popup.locator('html').getAttribute('dir'),lang==='ar'?'rtl':'ltr');
    await popup.locator('#brand').fill(brand);
    for(const [account,limit] of [['x',280],['threads',500]]){
      await popup.locator('[value='+account+']').check();
      await popup.locator('#body').fill('z'.repeat(limit));
      assert(await popup.locator('#save').isEnabled());
      await popup.locator('#body').fill('z'.repeat(limit+1));
      assert(await popup.locator('#save').isDisabled());
    }
    await popup.locator('#body').fill(text);
    assert.equal(await popup.locator('#preview').textContent(),text);
    const pending=popup.waitForEvent('download',{timeout:10000});
    await popup.locator('#save').click();
    exported=require('node:fs').readFileSync(await (await pending).path());
    assert.deepEqual(external,[]);
  } finally {await offline.close();}
  const sample=JSON.parse(exported.toString('utf8'));
  assert.deepEqual(sample,{id:sample.id,brand,op:'draft',account:'threads',body:text});
  const choose=buffer=>test('popup-file').setInputFiles({name:'draft.json',mimeType:'application/json',buffer});
  for (const invalid of [{brand:randomUUID()},{account:'x'},{op:'publish'},{body:'<img>'},{extra:1}]) {
    await choose(Buffer.from(JSON.stringify({...sample,...invalid})));
    await visible('popup-error');
    assert.equal(await test('planner-draft').inputValue(),'');
    assert.equal(await test('popup-apply').count(),0);
  }
  await choose(exported);
  await visible('popup-preview');
  await size(page);
  assert.equal(await test('popup-preview').textContent(),text);
  assert.equal(await test('planner-draft').inputValue(),'');
  await click('popup-apply');
  assert.equal(await test('planner-draft').inputValue(),text);
  assert.equal(await test('popup-open').count(),0);
  report('popup-import',lang,width);
  await test('planner-additional').selectOption(second);
  mark('draft');
  const instant = new Date(Math.ceil(Date.now()/60000)*60000+86400000).toISOString();
  await test('planner-time').fill(instant.slice(0,16));
  assert.equal(await test('planner-draft').inputValue(),text);
  const sent=page.waitForRequest(r=>r.url()===api+'/commercial/drafts' && r.method()==='POST');
  await click('planner-save');
  const draft = (await sent).postDataJSON();
  await visible('planner-saved');
  assert.equal(draft.alsoChannelId,second);
  const {id,alsoId}=await call('drafts',201,'draft',draft);
  assert(id && alsoId && id!==alsoId);
  const {alsoChannelId,...single}=draft;
  await call('drafts',409,'draft',single);
  await call('drafts',409,'draft',{...draft,content:'Different'});
  await page.reload();
  mark('recover-draft');
  await visible('review-approve');
  const drafts=(await call('reviews')).items;
  assert.equal(drafts.length,2);
  const selected=String(drafts.findIndex(d=>d.id===id));
  await test('review-draft').selectOption(selected);
  let row=drafts.find(d=>d.id===id);
  const other=drafts.find(d=>d.id===alsoId);
  assert.equal(other.content,text);
  assert.equal(other.publishDate,instant);
  assert.equal(other.channelId,second);
  assert.equal(other.decision,null);
  assert.notEqual(other.group,row.group);
  assert.equal(row.id,id);
  assert.equal(row.channelId,channel);
  assert.equal(row.content,text);
  assert.equal(row.publishDate,instant);
  assert.equal(row.decision,null);
  await size(page);
  mark('revision');
  await click('review-approve');
  const editor=await ctx.newPage();
  const concurrent=await ctx.newPage();
  const ours=text+' · edited';
  const theirs=text+' · زميل';
  try {
    const field=name=>concurrent.getByTestId('review-'+name);
    await concurrent.goto(web+'/billing');
    await field('draft').selectOption(selected);
    await field('edit').click();
    await field('edit-text').fill(ours);
    await editor.goto(web+'/billing');
    await editor.getByTestId('review-draft').selectOption(selected);
    await editor.getByTestId('review-edit').click();
    await editor.getByTestId('review-edit-text').fill(theirs);
    await size(editor);
    await editor.getByTestId('review-edit-save').click();
    await editor.getByTestId('review-edit-saved').waitFor();
    await size(editor);
    const newest=(await call('reviews')).items.find(d=>d.id===id);
    assert.equal(newest.content,theirs);
    assert(newest.revision>row.revision);
    const editResponse=()=>concurrent.waitForResponse(r=>r.url()===api+'/commercial/edits' && r.request().method()==='POST');
    const rejected=editResponse();
    await field('edit-save').click();
    assert.equal((await rejected).status(),409);
    await field('restore').waitFor();
    assert.equal(await field('latest').textContent(),theirs);
    assert.equal(await field('unsaved').textContent(),ours);
    assert.equal(await field('approve').count(),0);
    await size(concurrent);
    await field('restore').focus();
    await field('latest').evaluate(el=>el.scrollIntoView({block:'center'}));
    await capture(concurrent,lang,width,'conflict');
    await concurrent.keyboard.press('Enter');
    assert.equal(await field('edit-text').inputValue(),ours);
    assert.deepEqual((await call('reviews')).items.find(d=>d.id===id),newest);
    const accepted=editResponse();
    await field('edit-save').click();
    const receipt=await accepted;
    assert.equal(receipt.status(),201);
    assert.equal(receipt.request().postDataJSON().revision,newest.revision);
    await field('edit-saved').waitFor();
    await concurrent.reload();
    await field('draft').selectOption(String((await call('reviews')).items.findIndex(d=>d.id===id)));
    await field('edit').click();
    assert.equal(await field('edit-text').inputValue(),ours);
    assert.equal(await field('restore').count(),0);
  } finally { await concurrent.close(); await editor.close(); }
  const stale=page.waitForResponse(r=>r.url()===api+'/commercial/reviews' && r.request().method()==='POST');
  await click('review-confirm');
  assert.equal((await stale).status(),409);
  const afterEdit=(await call('reviews')).items;
  const changed=afterEdit.find(d=>d.id===id);
  assert.deepEqual(afterEdit.find(d=>d.id===alsoId),other);
  assert(changed.revision>row.revision);
  assert.deepEqual(changed,{...row,revision:changed.revision,content:text+' · edited',decision:null});
  row=changed;
  await page.reload();
  await visible('review-approve');
  await test('review-draft').selectOption(String(afterEdit.findIndex(d=>d.id===id)));
  report('revision',lang,width);
  mark('approve');
  await click('review-approve');
  await click('review-confirm');
  await visible('review-schedule');
  // A global RTL rule previously reordered the date, time and zone on Arabic review cards.
  const proposedTimes=page.locator('time[datetime]').filter({hasText:'UTC'});
  assert(await proposedTimes.count()>0);
  assert(await proposedTimes.evaluateAll(nodes=>nodes.every(time=>getComputedStyle(time).direction==='ltr')));
  await capture(page,lang,width,'approval');
  mark('schedule');
  await click('review-schedule');
  await click('schedule-confirm');
  await visible('planner-held-item');
  mark('second-channel');
  assert.deepEqual((await call('reviews')).items,[other]);
  await page.reload();
  await click('review-approve');
  await click('review-confirm');
  await click('review-schedule');
  assert.equal(await control('queue-limit',tag),true);
  const quotaResponse=page.waitForResponse(r=>r.url()===api+'/commercial/schedule' && r.request().method()==='POST');
  await click('schedule-confirm');
  assert.equal((await quotaResponse).status(),429);
  await visible('review-edit-error');
  assert.match(await test('review-edit-error').innerText(),lang==='ar'?/ممتلئة/:/queue is full/);
  assert.equal(await control('queue-release',tag),true);
  await page.reload();
  await click('review-schedule');
  await click('schedule-confirm');
  const checkHold=async()=>{
    await test('planner-held-item').nth(1).waitFor();
    const ids=await test('planner-held-item').evaluateAll(nodes=>nodes.map(el=>el.dataset.postId));
    assert.deepEqual(ids.sort(),[id,alsoId].sort());
    const {items}=await call('calendar');
    assert.equal(items.length,2);
    for (const expected of [row,other]) {
      const hold=items.find(item=>item.id===expected.id);
      for(const field of ['id','content','spaceId','brandId','channelId','revision','publishDate'])
        assert.equal(hold[field],expected[field]);
      assert.equal(hold.state,'QUEUE');
      assert.equal(hold.dispatch,'held');
    }
  };
  await checkHold();
  await size(page);
  await capture(page,lang,width,'history');
  mark('history');
  const failure=await control('failure',tag);
  const reviewHistory=async()=>{
    const held=page.locator('[data-testid="history-item"][data-status="held"]');
    const rejected=page.locator('[data-testid="history-item"][data-status="rejected"]');
    await held.nth(1).waitFor();
    await rejected.waitFor();
    assert.deepEqual((await held.getByTestId('history-id').allTextContents()).sort(),[id,alsoId].sort());
    assert.equal(await rejected.getByTestId('history-id').textContent(),failure);
    assert.equal(await test('history-item').count(),3);
    assert.equal(await test('history-confirmed-at').count(),0);
    await size(page);
    const history=await call('history');
    assert.equal(history.reviews.length,2);
    await click('review-timeline');
    for (const expected of [row,other]) {
      const decision=history.reviews.find(r=>r.post===expected.id);
      assert.equal(decision.decision,true);
      assert.equal(decision.revision,expected.revision);
      const record=page.locator('[data-testid="review-record"][data-post-id="'+expected.id+'"]');
      await record.waitFor();
      assert.equal(await record.getByTestId('review-revision').getAttribute('datetime'),expected.revision);
    }
    await size(page);
    await click('review-timeline');
    return history;
  };
  await click('history-refresh');
  const snapshot=await reviewHistory();
  assert.deepEqual(snapshot.items.map(item=>item.status),['rejected','held','held']);
  assert(snapshot.items.every(item=>item.confirmedAt===null));
  await call('diagnosis',404,'diagnosis',{reference:failure});
  mark('isolation');
  const visitor=await browser.newContext(settings);
  try{
    assert.equal((await visitor.request.get(api+'/commercial/overview')).status(),401);
    assert.equal((await visitor.request.get(api+'/commercial/media/'+mediaId)).status(),401);
  }finally{await visitor.close();}
  mark('direct-session');
  // Organization owners cannot impersonate. Cloud endpoints also reject
  // nonempty impersonation markers when the retained middleware ignores them.
  await ctx.addCookies([{name:'impersonate',value:'test-selection',url:api}]);
  try {
    for(const path of ['overview','team','studio','subscription','media/'+mediaId]) {
      await call(path,403);
    }
  } finally {await ctx.clearCookies({name:'impersonate'});}
  assert.equal((await call('overview')).orgId,org);
  mark('close-shared-denial');
  await call('close-account',409,'close-account',{expectedOrg:org,password,confirmation:'DELETE'});
  await checkWorkspace();
  mark('revocation');
  const prior=await browser.newContext({...settings,storageState:await ctx.storageState()});
  await page.goto('about:blank');
  try{
    await prior.route('**/*',routeTo([web,api]));
    const probe=await prior.newPage();
    await probe.goto(web+'/billing');
    await probe.getByTestId('media-workspace').waitFor();
    const Cookie=await snapshotCookies(prior);
    const read=()=>prior.request.get(api+'/commercial/preferences',{headers:{Cookie},maxRedirects:0});
    mark('member-baseline');
    const allowed=await read();
    assert.equal(allowed.status(),200);
    assert.deepEqual(await allowed.json(),savedProfile);
    await probe.goto('about:blank');
    assert.equal(await control('suspend',tag),true);
    for(const [action,data] of [
      ['trial',{expectedOrg:org,name:workspace}],
      ['preferences',{...savedProfile,name:'Disabled edit',expectedOrg:org}],
    ]){
      mark('suspended-'+action);
      const refused=await prior.request.post(api+'/commercial/'+action,{
        headers:{Cookie,Origin:web,'x-postral-action':action},data,maxRedirects:0,
      });
      assert.equal(refused.status(),401);
    }
    assert.equal(await control('reactivate',tag),true);
    mark('member-restored');
    const restoredProfile=await read();
    assert.equal(restoredProfile.status(),200);
    assert.deepEqual(await restoredProfile.json(),savedProfile);
  }finally{await prior.close();}
  report('membership',lang,width);
  // Create an independent personal account. Its cookie snapshot stays in
  // Chromium memory only and must be unusable after the service restart.
  mark('close-register');
  const personal=await browser.newContext(settings);
  let formerSession;
  const replaySession=context=>context.request.get(api+'/commercial/overview',
    {headers:{Cookie:formerSession},maxRedirects:0});
  try {
    personal.setDefaultTimeout(15000);
    await personal.route('**/*',routeTo([web,api]));
    const tab=await personal.newPage();
    const field=id=>tab.getByTestId(id);
    const pass=randomBytes(18).toString('hex');
    await tab.goto(web+'/auth?postralLocale='+lang);
    await field('company').fill('Personal '+tag);
    await field('email').fill('personal-'+tag+'@example.invalid');
    await field('password').fill(pass);
    await field('submit').click();
    await field('success').waitFor();
    const activation=await control('personal-inbox',tag);
    assert(activation.startsWith(web+'/auth/activate/'));
    await tab.goto(activation);
    await field('activate').click();
    await field('continue').click();
    await field('trial-workspace').fill('Private '+tag);
    await field('trial-start').click();
    await field('media-workspace').waitFor();
    const account=await call('overview',200,null,null,tab);
    assert.notEqual(account.orgId,org);
    assert.equal(account.contract.state,'trial');
    assert.equal(account.spaces.length,1);
    const ownSpace=account.spaces[0].id;
    mark('close-content');
    await field('media-workspace').selectOption(ownSpace);
    await field('media-list').waitFor({state:'attached'});
    await field('media-file').setInputFiles({name:'private.png',mimeType:'image/png',buffer:image});
    await field('media-upload').click();
    await field('media-item').waitFor();
    const privateId=await field('media-item').getAttribute('data-media-id');
    assert(privateId && privateId!==mediaId);
    // Chromium sends Secure cookies on HTTP loopback. Playwright's separate
    // request transport omits them on numeric loopback unless supplied here.
    const sessionHeader=async()=>{
      const cookies=await personal.cookies();
      assert(cookies.some(cookie=>cookie.name==='auth' && cookie.value));
      return cookies.map(cookie=>cookie.name+'='+cookie.value).join('; ');
    };
    const privateFile=await personal.request.get(api+'/commercial/media/'+privateId,
      {headers:{Cookie:await sessionHeader()},maxRedirects:0});
    assert.equal(privateFile.status(),200);
    assert.equal((await sharp(await privateFile.body()).metadata()).format,'webp');
    const target=await control('personal-target',tag);
    const destinations=(await call('targets',200,null,null,tab)).items;
    assert.equal(destinations.length,1);
    assert.equal(destinations[0].channelId,target);
    assert.equal(destinations[0].spaceId,ownSpace);
    const created=await call('drafts',201,'draft',{expectedOrg:account.orgId,requestId:randomUUID(),
      spaceId:ownSpace,brandId:destinations[0].brandId,channelId:target,
      content:'Private draft '+tag,publishDate:instant},tab);
    assert(created.id);
    mark('close-denials');
    const close={expectedOrg:account.orgId,password:pass,confirmation:'DELETE'};
    await call('close-account',400,'close-account',{...close,confirmation:'KEEP'},tab);
    await call('close-account',409,'close-account',{...close,expectedOrg:org},tab);
    await field('close-account-open').click();
    await field('close-account-password').fill(randomBytes(18).toString('hex'));
    await field('close-account-confirmation').fill('DELETE');
    const submitClose=async expected=>{
      const result=tab.waitForResponse(r=>r.url()===api+'/commercial/close-account' &&
        r.request().method()==='POST');
      await field('close-account-submit').click();
      const response=await result;
      status=response.status();
      assert.equal(status,expected);
      return response;
    };
    await submitClose(403);
    await field('close-account-error').waitFor();
    assert.equal(await field('close-account-error').locator('xpath=ancestor::main[1]').getAttribute('lang'),lang);
    await size(tab);
    assert.equal(await field('close-account-password').inputValue(),'');
    assert.equal(await field('close-account-confirmation').inputValue(),'');
    assert.deepEqual((await call('reviews',200,null,null,tab)).items.map(row=>row.id),[created.id]);
    assert.equal(await control('personal-content',tag),true);
    mark('close-confirm');
    formerSession=await sessionHeader();
    const current=await replaySession(personal);
    assert.equal(current.status(),200);
    assert.equal((await current.json()).orgId,account.orgId);
    await field('close-account-password').fill(pass);
    await field('close-account-confirmation').fill('DELETE');
    // The console parses deleted:true before redirecting. Chromium can
    // discard the response body on navigation, so observe the actual redirect.
    mark('close-submit');
    await submitClose(201);
    mark('close-login');
    await tab.waitForURL(url=>url.origin===web && url.pathname==='/auth/login');
    await field('email').waitFor();
    assert(!(await personal.cookies()).some(cookie=>cookie.name==='auth' && cookie.value));
  } finally {await personal.close();}
  mark('restart');
  assert.equal(await control('restart',tag),true);
  mark('close-replay');
  const former=await browser.newContext(settings);
  try {
    const denied=await replaySession(former);
    assert.equal(denied.status(),401);
  } finally {await former.close();}
  report('closure',lang,width);
  await page.goto(web+'/billing');
  await locale('media-workspace');
  await session();
  await checkWorkspace();
  assert.deepEqual(await call('preferences'),savedProfile);
  assert.equal(await control('profile-audit',tag),true);
  report('preferences',lang,width);
  const [restoredTeam]=(await call('team')).spaces;
  assert.equal(restoredTeam.limit,1);
  assert.equal(restoredTeam.used,1);
  assert.deepEqual(restoredTeam.invites,[]);
  await call('team',409,'team',{expectedOrg:org,action:'invite',spaceId,address:guestAddress,label:'After restart'});
  await checkHold();
  await test('media-workspace').selectOption(spaceId);
  await visible('media-item');
  assert.equal(await test('media-item').getAttribute('data-media-id'),mediaId);
  assert.equal(await checkImage(),digest);
  const usage=await call('subscription');
  assert.equal(usage.quota.channels.used,2);
  assert.equal(usage.quota.scheduled.used,2);
  assert(usage.quota.storageBytes.used>0);
  assert.deepEqual(await reviewHistory(),snapshot);
  report('persistence',lang,width);
  mark('returning-login');
  await ctx.clearCookies();
  await page.goto(site+'/'+lang+'/sign-in');
  await page.locator('a.cta[href*="/auth/login"]').click();
  mark('returning-form');
  const loginResponse=page.waitForResponse(r=>r.url()===api+'/auth/login' && r.request().method()==='POST');
  await enroll(false);
  mark('returning-response');
  const loginResult=await loginResponse;
  assert(loginResult.status()>=200 && loginResult.status()<300);
  mark('returning-workspace');
  await locale('media-workspace');
  await session();
  await checkWorkspace();
  await checkHold();
  mark('operator');
  assert.deepEqual(await reviewHistory(),snapshot);
  async function supportReport(phase) {
    const attempt=page.locator('[data-testid="history-item"][data-status="rejected"]');
    const guide=attempt.getByTestId('support-guide');
    if(!await attempt.getByTestId('support-instructions').isVisible()) await guide.click();
    const help=await attempt.getByTestId('support-instructions').innerText();
    assert(help.includes(phase==='closed' ? (lang==='ar'?'المرجع نفسه':'same reference') :
      (lang==='ar'?'بيانات الدخول':'share credentials')));
    const reply=phase==='reviewing';
    assert.equal(await attempt.getByTestId('support-agreement').count(),reply?1:0);
    if(reply) {
      await attempt.getByTestId('support-agreement').click();
      await attempt.getByTestId('support-reply').waitFor();
    }
    const pending=page.waitForEvent('download');
    await attempt.getByTestId(reply?'support-reply':'support-report').click();
    const file=await pending;
    assert.equal(file.suggestedFilename(),reply?'postral-reply.json':'postral-attempt.json');
    const chunks=[];
    for await(const part of await file.createReadStream()) chunks.push(part);
    const report=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    await file.delete();
    if(reply) return report;
    const item=snapshot.items.find(x=>x.id===failure);
    assert.deepEqual(report,{reference:failure,status:'rejected',scheduled:item.publishDate,
      attempted:item.attemptedAt,confirmed:null,support:phase});
    return report;
  }
  const ticket=await supportReport(null);
  const agreement={reference:failure,status:'rejected',agreement:'hold-and-check-provider',retryAuthorized:false};
  const agree=expected=>call('incident-agreement',expected,'incident-agreement',agreement);
  const ownerHistory=()=>call('history');
  const ownerReply=async()=>{
    await call('operations',403);
    await call('incident',404,'incident',{reference:failure,status:'rejected'});
    await click('history-refresh');
    await page.locator('[data-testid="history-support"][data-phase="reviewing"]').waitFor();
    return supportReport('reviewing');
  };
  const operatorCtx=await browser.newContext(settings);
  try {
    operatorCtx.setDefaultTimeout(15000);
    await operatorCtx.route('**/*',routeTo([web,api]));
    const operator=await operatorCtx.newPage();
    const field=id=>operator.getByTestId(id);
    const address='operator-'+tag+'@example.invalid';
    const secret=randomBytes(18).toString('hex');
    await operator.goto(web+'/auth?postralLocale='+lang);
    await field('company').fill('Support '+tag);
    await field('email').fill(address);
    await field('password').fill(secret);
    await field('submit').click();
    await field('success').waitFor();
    const activation=await control('operator-inbox',tag);
    assert(activation.startsWith(web+'/auth/activate/'));
    await operator.goto(activation);
    await field('activate').click();
    await field('continue').waitFor();
    await operatorCtx.clearCookies();
    await operator.goto(web+'/auth/login?postralLocale='+lang);
    await field('email').fill(address);
    await field('password').fill(secret);
    await field('submit').click();
    await field('trial-workspace').waitFor();
    assert.notEqual((await call('overview',200,null,null,operator)).orgId,org);
    await call('operations',403,null,null,operator);
    assert.equal(await control('grant',tag),true);
    await handleTicket(operator,(path,expected,action,data)=>call(path,expected,action,data,operator));
  } finally {
    await operatorCtx.close();
  }
  async function handleTicket(page,call) {
    const test=id=>page.getByTestId(id);
    const visible=id=>test(id).waitFor();
    const click=id=>test(id).click();
    const inspection=page.waitForResponse(r=>r.url()===api+'/commercial/operations' && r.request().method()==='GET');
    await page.goto(web+'/admin/operations');
    const response=await inspection;
    assert.equal(response.status(),200);
    const reportBody=await response.json();
    assert.deepEqual(Object.keys(reportBody).sort(),
      ['expiring','failed','grace','organizations','overdue','queue','recentFailures','subscriptions','trials','usage']);
    assert.deepEqual(Object.keys(reportBody.subscriptions).sort(),['active','cancelled','ending','expired','upcoming']);
    assert.deepEqual(Object.keys(reportBody.queue).sort(),['authorized','restored','sending','uncertain','waiting']);
    assert(reportBody.queue.waiting>=2);
    assert.equal(reportBody.queue.authorized,0);
    assert(reportBody.organizations>=3 && reportBody.trials>=1);
    await test('operations-report').locator('xpath=ancestor::main[1][@lang="'+lang+'" and @dir="'+(lang==='ar'?'rtl':'ltr')+'"]').waitFor();
    await visible('operations-queue');
    await visible('operations-usage');
    const usage=await control('operator-usage',tag);
    assert.deepEqual(reportBody.usage,usage);
    assert(usage.storage.bytes>0 && usage.storage.files>0 && usage.channels.enabled>0);
    assert(usage.studio.attempts>=usage.studio.completed+usage.studio.failed);
    if(tag==='ar-375') assert(usage.studio.completed>0);
    await test('diagnosis-reference').fill(ticket.reference);
    const lookup=page.waitForResponse(r=>r.url()===api+'/commercial/diagnosis' && r.request().method()==='POST');
    await click('diagnosis-submit');
    const inspected=await lookup;
    assert.equal(inspected.status(),201);
    const result=await inspected.json();
    assert.deepEqual(Object.keys(result).sort(),['publishDate','recordedAt','reference','retryAllowed','status']);
    assert.equal(result.reference,failure);
    assert.equal(result.retryAllowed,false);
    await visible('diagnosis-result');
    assert.equal(await test('diagnosis-result').getAttribute('data-status'),'rejected');
    mark('incident');
    await click('incident-record');
    await visible('incident-id');
    const incidentPayload={reference:failure,status:'rejected'};
    const recordedIncident=await call('incident',201,'incident',incidentPayload);
    assert.deepEqual(Object.keys(recordedIncident).sort(),['id','openedAt','phase']);
    assert.equal(recordedIncident.id,await test('incident-id').innerText());
    assert(Number.isFinite(Date.parse(recordedIncident.openedAt)));
    assert.equal(recordedIncident.phase,'open');
    await agree(409);
    await click('incident-review');
    await visible('incident-close');
    assert.equal(await test('incident-agreement').getAttribute('data-agreed'),'false');
    await call('incident-agreement',404,'incident-agreement',agreement);
    await call('incident',409,'incident',{...incidentPayload,
      transition:{id:recordedIncident.id,to:'closed',requireAgreement:true}});
    assert.equal((await ownerHistory()).items[0].support,'reviewing');
    // The harness carries the private reply between browser contexts in memory.
    const reply=await ownerReply();
    assert.deepEqual(reply,{reference:result.reference,status:result.status,support:'reviewing',
      agreement:'hold-and-check-provider',retryAuthorized:false});
    assert.deepEqual(await agree(201),reply);
    await click('incident-refresh');
    await page.locator('[data-testid="incident-agreement"][data-agreed="true"]').waitFor();
    const closing=page.waitForRequest(r=>r.url()===api+'/commercial/incident' && r.method()==='POST');
    await click('incident-close');
    assert.equal((await closing).postDataJSON().transition.requireAgreement,true);
    await page.locator('[data-testid="incident-phase"][data-phase="closed"]').waitFor();
    await agree(409);
    await size(page);
    assert.equal(await control('revoke',tag),true);
    await call('incident',404,'incident',incidentPayload);
    await call('operations',403);
    await call('diagnosis',404,'diagnosis',{reference:failure});
  }
  await page.goto(web+'/billing');
  await locale('media-workspace');
  const afterSupport=await reviewHistory();
  assert.equal(await test('history-support').getAttribute('data-phase'),'closed');
  assert.deepEqual(afterSupport,{...snapshot,items:snapshot.items.map(item=>
    item.id===failure?{...item,support:'closed'}:item)});
  await supportReport('closed');
  report('operator',lang,width);
  mark('client-fixture');
  const clients=await control('client-fixture',tag);
  assert.equal(clients.A.spaceId,spaceId);
  assert.notEqual(clients.B.spaceId,spaceId);
  for(const [key,client] of Object.entries(clients)) {
    const {channelId,spaceId,brandId}=client;
    client.content='Client draft '+key+' · مسودة '+tag;
    const created=await call('drafts',201,'draft',{expectedOrg:org,requestId:randomUUID(),
      channelId,spaceId,brandId,content:client.content,publishDate:instant});
    client.draft=created.id;
    assert(client.draft);
  }
  mark('client-destination');
  const clientRows=(await call('reviews')).items;
  for(const [client,foreign] of [[clients.A,clients.B],[clients.B,clients.A]]){
    const current=clientRows.find(r=>r.id===client.draft);
    const identity={expectedOrg:org,postId:current.id,revision:current.revision,
      spaceId:current.spaceId,brandId:current.brandId,channelId:current.channelId};
    for(const mismatch of [{spaceId:foreign.spaceId},{brandId:foreign.brandId},
      {channelId:foreign.channelId},{spaceId:foreign.spaceId,brandId:foreign.brandId,channelId:foreign.channelId}]){
      await call('reviews',409,'review',{...identity,...mismatch,approve:true});
      await call('schedule',409,'schedule',{...identity,...mismatch,publishDate:current.publishDate});
    }
    await call('drafts',403,'draft',{expectedOrg:org,requestId:randomUUID(),content:current.content,
      publishDate:current.publishDate,spaceId:current.spaceId,brandId:current.brandId,channelId:foreign.channelId});
  }
  assert.deepEqual((await call('reviews')).items,clientRows);
  await checkHold();
  await call('client-report',403,'client-report',{expectedOrg:org,spaceId:randomUUID(),days:7});
  await call('client-report',409,'client-report',{expectedOrg:randomUUID(),spaceId,days:7});
  await call('client-report',400,'client-report',{expectedOrg:org,spaceId,days:8});
  await page.reload();
  await locale('client-open');
  await click('client-open');
  await locale('client-space');
  assert.equal(await test('client-report').count(),0);
  assert.equal(await test('media-workspace').count(),0);
  const inspectClient=async (key,days,select)=>{
    const client=clients[key];
    const foreign=clients[key==='A'?'B':'A'];
    const expected=key==='B' && days===30 ? [client.recent,client.old] : [client.recent];
    const favorites=key==='A'?0:17;
    const response=page.waitForResponse(r=>r.url()===api+'/commercial/client-report' &&
      r.request().method()==='POST' && r.request().postDataJSON().spaceId===client.spaceId &&
      r.request().postDataJSON().days===days);
    await select();
    const received=await response;
    status=received.status();
    assert.equal(status,201);
    const result=await received.json();
    assert.equal(result.orgId,org);
    assert.equal(result.spaceId,client.spaceId);
    assert.equal(result.days,days);
    assert.equal(Date.parse(result.to)-Date.parse(result.from),days*86400000);
    assert.deepEqual(result.drafts.map(item=>item.id),[client.draft]);
    assert.equal(result.drafts[0].content,client.content);
    assert.deepEqual(result.posts.map(item=>item.id),expected);
    assert.deepEqual(result.posts[0].counts,{Favorites:favorites,Boosts:2});
    assert.equal(result.frequency.length,days);
    for(const [idx,bucket] of result.frequency.entries()){
      const start=Date.parse(result.from)+idx*86400000;
      assert.equal(Date.parse(bucket.from),start);
      assert.equal(Date.parse(bucket.to),start+86400000);
      assert.equal(bucket.posts,result.posts.filter(row=>Date.parse(row.publishedAt)>=start &&
        Date.parse(row.publishedAt)<start+86400000).length);
    }
    assert.equal(result.totalPosts,expected.length);
    assert.deepEqual(result.totals,{
      Favorites:{sum:String(favorites),observed:1},Boosts:{sum:'2',observed:1},
    });
    for(const marker of [foreign.content,foreign.recent,foreign.old,foreign.draft]){
      assert(!JSON.stringify(result).includes(marker));
    }
    await page.locator('[data-testid="client-report"][data-space="'+client.spaceId+'"][data-days="'+days+'"]').waitFor();
    assert.equal(await test('client-draft').getAttribute('data-id'),client.draft);
    assert((await test('client-draft').textContent()).includes(client.content));
    assert(!(await test('client-report').textContent()).includes(foreign.content));
    assert.deepEqual(await test('client-post').evaluateAll(rows=>rows.map(row=>row.dataset.id)),expected);
    assert.deepEqual(await test('client-bucket').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.posts))),
      result.frequency.map(b=>b.posts));
    const recent=test('client-post').first();
    assert.equal(await recent.getByTestId('client-metric-Favorites').getAttribute('data-value'),String(favorites));
    assert.equal(await recent.getByTestId('client-metric-Replies').getAttribute('data-value'),'missing');
    assert.equal(await test('client-total-posts').getAttribute('data-value'),String(expected.length));
    assert.equal(await test('client-total-Favorites').getAttribute('data-value'),String(favorites));
    assert.equal(await test('client-total-Favorites').getAttribute('data-observed'),'1');
    assert.equal(await test('client-total-Replies').getAttribute('data-value'),'missing');
    if(expected.length===2) {
      assert.equal(result.posts[1].counts,null);
      assert.equal(result.posts[1].observedAt,null);
      assert.equal(await test('client-post').last().getByTestId('client-metric-Favorites').getAttribute('data-value'),'missing');
    }
    await size(page);
  };
  mark('client-first');
  await inspectClient('A',7,()=>test('client-space').selectOption(spaceId));
  mark('client-switch');
  await inspectClient('B',7,()=>test('client-space').selectOption(clients.B.spaceId));
  mark('client-period');
  await inspectClient('B',30,()=>test('client-days').selectOption('30'));
  mark('client-ranking');
  await test('client-sort').selectOption('Favorites');
  await visible('client-sort-note');
  assert.equal(await test('client-post').first().getAttribute('data-id'),clients.B.recent);
  assert.equal(await test('client-excerpt').first().textContent(),'Synthetic history');
  assert.equal(await test('client-post').last().getAttribute('data-id'),clients.B.old);
  assert.equal(await test('client-post').last().getByTestId('client-metric-Favorites').getAttribute('data-value'),'missing');
  await size(page);
  await test('client-sort').selectOption('');
  await visible('client-report');
  mark('client-return');
  await inspectClient('A',30,()=>test('client-space').selectOption(spaceId));
  report('clients',lang,width);

  mark('export-denial');
  await call('workspace-export',403,'workspace-export',{expectedOrg:org,spaceId:randomUUID()});
  await call('workspace-export',409,'workspace-export',{expectedOrg:randomUUID(),spaceId});
  for(const key of ['A','B']){
    const first=key==='A';
    const client=clients[key],foreign=clients[first?'B':'A'];
    if(!first) await inspectClient('B',30,()=>test('client-space').selectOption(client.spaceId));
    mark(first?'export-first':'export-second');
    const response=page.waitForResponse(r=>r.url()===api+'/commercial/workspace-export' &&
      r.request().method()==='POST');
    const downloaded=page.waitForEvent('download');
    await click('client-export');
    const exportReply=await response;
    status=exportReply.status();
    assert.equal(status,201);
    const file=await downloaded;
    let files;
    try {
      assert.equal(file.suggestedFilename(),'postral-workspace.tar');
      const chunks=[];
      for await(const chunk of await file.createReadStream()) chunks.push(chunk);
      files=workspaceFiles(Buffer.concat(chunks));
    } finally {await file.delete();}
    await visible('client-export-ready');
    await size(page);
    const imagePath='media/'+mediaId+'.webp';
    assert.deepEqual([...files.keys()],first?['workspace.json',imagePath]:['workspace.json']);
    const json=files.get('workspace.json').toString('utf8');
    const manifest=JSON.parse(json);
    assert.equal(manifest.schema,1);
    assert.equal(manifest.orgId,org);
    assert.equal(manifest.spaceId,client.spaceId);
    assert.equal(manifest.workspace,first?workspace:'Client B');
    assert(Number.isFinite(Date.parse(manifest.exportedAt)));
    for(const marker of [foreign.draft,foreign.content,foreign.recent,foreign.old,foreign.channelId,
      foreign.spaceId,foreign.brandId,...(first?[]:[id,alsoId,mediaId,digest])]) assert(!json.includes(marker));
    assert.deepEqual(manifest.posts.map(p=>p.id).sort(),
      [client.draft,client.recent,...(first?[id,alsoId]:[client.old])].sort());
    assert.equal(manifest.posts.find(p=>p.id===client.draft).content,client.content);
    assert.deepEqual(manifest.deliveries.find(d=>d.post===client.recent).counts,
      {Favorites:first?0:17,Boosts:2});
    assert.deepEqual(manifest.brands.map(b=>b.id),[client.brandId]);
    assert.equal(manifest.channels.length,first?3:1);
    assert.equal(manifest.deliveries.length,first?3:2);
    assert.equal(manifest.archivedAttempts.length,first?1:0);
    assert.equal(manifest.contributions.length,first?1:0);
    assert.equal(manifest.invitations.length,first?2:0);
    assert.doesNotMatch(json,/"(?:token|refreshToken|password|apiKey|secret)"\s*:/i);
    if(first) {
      assert.deepEqual(manifest.deliveries.filter(d=>d.status==='held').map(d=>d.post).sort(),[id,alsoId].sort());
      assert.equal(manifest.contributions[0].text,'For review · للمراجعة '+tag);
      assert.equal(manifest.contributions[0].digest,digest);
      assert.equal(manifest.contributions[0].decision,true);
      const media=manifest.media;
      assert.equal(media.length,1);
      assert.equal(media[0].id,mediaId);
      assert.equal(media[0].digest,digest);
      assert.equal(media[0].size,files.get(imagePath).length);
      assert.equal(createHash('sha256').update(files.get(imagePath)).digest('hex'),digest);
    } else {
      assert.deepEqual(manifest.media,[]);
      assert.equal(manifest.deliveries.find(d=>d.post===client.old).counts,null);
    }
  }
  await click('client-back');
  await locale('media-workspace');
  assert.equal(await test('client-report').count(),0);
  report('export',lang,width);
  mark('unschedule');
  const heldRow=page.locator('[data-testid="planner-held-item"][data-post-id="'+alsoId+'"]');
  await heldRow.getByTestId('unschedule').click();
  await click('unschedule-cancel');
  assert((await call('calendar')).items.some(item=>item.id===alsoId));
  await heldRow.getByTestId('unschedule').click();
  await click('unschedule-confirm');
  await visible('unschedule-done');
  await heldRow.waitFor({state:'detached'});
  const remaining=(await call('calendar')).items;
  assert(remaining.some(item=>item.id===id));
  assert(!remaining.some(item=>item.id===alsoId));
  assert.equal((await call('subscription')).quota.scheduled.used,1);
  const returned=(await call('reviews')).items.find(item=>item.id===alsoId);
  assert.equal(returned.content,other.content);
  assert.equal(returned.decision,null);
  assert.notEqual(returned.revision,other.revision);
  mark('copy-held');
  const original=remaining.find(item=>item.id===id);
  const sourceRow=page.locator('[data-testid="planner-held-item"][data-post-id="'+id+'"]');
  await sourceRow.getByTestId('planner-copy').click();
  await visible('planner-copied');
  assert.equal(await test('planner-target').inputValue(),original.channelId);
  assert.equal(await test('planner-draft').inputValue(),original.content);
  assert.equal(await test('planner-time').inputValue(),'');
  assert(await test('planner-save').isDisabled());
  const later=new Date(Date.parse(original.publishDate)+86400000).toISOString();
  await test('planner-time').fill(later.slice(0,16));
  const savedCopy=page.waitForResponse(r=>r.url()===api+'/commercial/drafts' && r.request().method()==='POST');
  await click('planner-save');
  const newDraft=await (await savedCopy).json();
  assert(newDraft.id && newDraft.id!==id && newDraft.id!==alsoId && !newDraft.alsoId);
  await visible('planner-saved');
  await page.reload();
  await locale('planner-target');
  const clone=(await call('reviews')).items.find(item=>item.id===newDraft.id);
  assert.equal(clone.content,original.content);
  assert.equal(clone.publishDate,later);
  assert.equal(clone.decision,null);
  assert.equal(clone.channelId,original.channelId);
  assert.deepEqual((await call('calendar')).items,remaining);
  assert.equal((await call('subscription')).quota.scheduled.used,1);
  await size(page);
  // The isolated service verifies the local chat protocol. Its deterministic
  // response exercises review and persistence, without running model inference.
  mark('studio-consent');
  await page.goto(web+'/studio');
  await visible('studio-space');
  if(await test('studio-space').locator('xpath=ancestor::main[1]').getAttribute('lang')!==lang){
    await click('studio-locale');
  }
  await locale('studio-space');
  assert.deepEqual(await call('studio'),{available:true,model:'postral-test'});
  await test('studio-space').selectOption(spaceId);
  await test('studio-task').selectOption('campaign');
  await test('studio-language').selectOption(lang);
  const brief='Private brief · موجز خاص '+tag;
  await test('studio-brief').fill(brief);
  assert(!await test('studio-consent').isChecked());
  assert(await test('studio-generate').isDisabled());
  await call('studio',400,'draft',{expectedOrg:org,spaceId,requestId:randomUUID(),task:'campaign',
    language:lang,text:brief,voice:'',platform:'',consent:false});
  const reviewIds=async()=> (await call('reviews')).items.map(item=>item.id).sort();
  const beforeStudio=await reviewIds();
  assert.deepEqual(beforeStudio,[clients.A.draft,clients.B.draft,alsoId,newDraft.id].sort());
  mark('studio-generate');
  await test('studio-consent').check();
  const generation=page.waitForResponse(r=>r.url()===api+'/commercial/studio' && r.request().method()==='POST');
  await click('studio-generate');
  const generated=await generation;
  status=generated.status();
  assert.equal(status,201);
  const prompt=generated.request().postDataJSON();
  assert.deepEqual(prompt,{expectedOrg:org,spaceId,requestId:prompt.requestId,task:'campaign',
    language:lang,text:brief,voice:'',platform:'',consent:true});
  const suggestion=lang==='ar'?'مسودة تجريبية للمراجعة':'Synthetic draft for review';
  assert.equal((await generated.json()).draft,suggestion);
  await page.waitForFunction(text=>document.querySelector('[data-testid="studio-output"]')?.value===text,suggestion);
  assert(!await test('studio-consent').isChecked());
  await call('studio',409,'draft',prompt);
  assert.deepEqual(await reviewIds(),beforeStudio);
  mark('studio-transfer');
  const edited=suggestion+' · '+tag;
  await click('studio-prepare');
  await test('studio-channel').selectOption(clients.A.channelId);
  assert(!await test('studio-channel').evaluate((el,id)=>Array.from(el.options).some(o=>o.value===id),
    clients.B.channelId));
  await test('studio-date').fill(instant.slice(0,16));
  assert(!await test('studio-review').isChecked());
  await test('studio-review').check();
  assert(await test('studio-save').isEnabled());
  await test('studio-output').fill(edited);
  assert(!await test('studio-review').isChecked());
  assert(await test('studio-save').isDisabled());
  const transfer=({spaceId,brandId,channelId},requestId)=>({expectedOrg:org,spaceId,brandId,channelId,
    content:edited,publishDate:instant,requestId,studioAttempt:requestId});
  await call('drafts',403,'draft',transfer(clients.B,prompt.requestId));
  await call('drafts',403,'draft',transfer(clients.A,randomUUID()));
  const payload=transfer(clients.A,prompt.requestId);
  await call('drafts',403,'draft',{...payload,studioAttempt:undefined});
  await call('drafts',403,'draft',{...payload,alsoChannelId:channel});
  assert.deepEqual(await reviewIds(),beforeStudio);
  await test('studio-review').check();
  const saving=page.waitForResponse(r=>r.url()===api+'/commercial/drafts' && r.request().method()==='POST');
  await click('studio-save');
  const saved=await saving;
  status=saved.status();
  assert.equal(status,201);
  assert.deepEqual(saved.request().postDataJSON(),payload);
  const studioId=(await saved.json()).id;
  assert(studioId);
  await visible('studio-saved');
  await size(page);
  mark('studio-persistence');
  assert.equal((await call('drafts',201,'draft',payload)).id,studioId);
  await call('drafts',409,'draft',{...payload,content:suggestion});
  const pending=(await call('reviews')).items;
  assert.deepEqual(pending.map(item=>item.id).sort(),[...beforeStudio,studioId].sort());
  const persisted=pending.find(item=>item.id===studioId);
  assert.equal(persisted.spaceId,spaceId);
  assert.equal(persisted.channelId,clients.A.channelId);
  assert.equal(persisted.publishDate,instant);
  assert.equal(persisted.content,edited);
  assert.equal(persisted.decision,null);
  assert.equal(await control('studio-proof',tag),true);
  report('studio',lang,width);
  mark('campaign-generate');
  await page.reload();
  await test('studio-space').selectOption(spaceId);
  await test('studio-task').selectOption('campaign');
  await test('studio-language').selectOption(lang);
  await test('studio-brief').fill('Three proposals '+tag);
  await test('studio-consent').check();
  const generating=page.waitForResponse(r=>r.url()===api+'/commercial/studio' && r.request().method()==='POST');
  await click('studio-generate');
  const generationResponse=await generating;
  assert.equal(generationResponse.status(),201);
  const studioAttempt=generationResponse.request().postDataJSON().requestId;
  const proposals=[1,2,3].map(i=>suggestion+' '+i);
  assert.deepEqual((await generationResponse.json()).proposals,proposals);
  await click('studio-campaign');
  await click('studio-prepare');
  await test('studio-channel').selectOption(clients.A.channelId);
  const items=[];
  for(const i of [1,2,3]){
    const content=proposals[i-1];
    assert.equal(await test('studio-campaign-text-'+i).inputValue(),content);
    const publishDate=new Date(Date.parse(instant)+i*3600000).toISOString();
    await test('studio-campaign-date-'+i).fill(publishDate.slice(0,16));
    items.push({content,publishDate});
  }
  await test('studio-review').check();
  const repeated='  '+items[0].content.toUpperCase()+'  ';
  await test('studio-campaign-text-2').fill(repeated);
  assert.equal(await test('studio-campaign-text-2').inputValue(),repeated);
  assert.match(await test('studio-similar-2').innerText(),lang==='ar'?/المسودة رقم/:/draft 1/);
  assert(!await test('studio-review').isChecked());
  await test('studio-campaign-text-2').fill(items[1].content);
  await test('studio-similar-2').waitFor({state:'detached'});
  await test('studio-review').check();
  items[1].content+=' '+tag;
  await test('studio-campaign-text-2').fill(items[1].content);
  assert(!await test('studio-review').isChecked());
  assert(await test('studio-save').isDisabled());
  await size(page);
  mark('campaign-scope');
  const campaignFor=({brandId,channelId,spaceId})=>({expectedOrg:org,brandId,spaceId,channelId,studioAttempt,items});
  const campaign=campaignFor(clients.A);
  await call('campaigns',403,'campaign',campaignFor(clients.B));
  await call('campaigns',403,'campaign',{...campaign,studioAttempt:randomUUID()});
  await call('campaigns',400,'campaign',{...campaign,items:items.slice(0,2)});
  assert.deepEqual(await reviewIds(),pending.map(item=>item.id).sort());
  mark('campaign-transfer');
  await test('studio-review').check();
  const savingCampaign=page.waitForResponse(r=>r.url()===api+'/commercial/campaigns' && r.request().method()==='POST');
  await click('studio-save');
  const receipt=await savingCampaign;
  status=receipt.status();
  assert.equal(status,201);
  assert.deepEqual(receipt.request().postDataJSON(),campaign);
  const batch=await receipt.json();
  assert.equal(batch.campaignId,studioAttempt);
  assert.equal(batch.ids.length,3);
  assert.equal(new Set(batch.ids).size,3);
  await visible('studio-campaign-saved');
  assert.deepEqual(await call('campaigns',201,'campaign',campaign),batch);
  await call('campaigns',409,'campaign',{...campaign,items:items.map(item=>({...item,content:item.content+'!'}))});
  const all=(await call('reviews')).items;
  assert.deepEqual(all.map(item=>item.id).sort(),[...beforeStudio,studioId,...batch.ids].sort());
  const rows=batch.ids.map(id=>all.find(item=>item.id===id));
  const refuseSchedule=async row=>call('schedule',409,'schedule',{expectedOrg:org,spaceId,brandId:row.brandId,
    channelId:row.channelId,postId:row.id,revision:row.revision,publishDate:row.publishDate});
  mark('campaign-block');
  for(const [i,item] of rows.entries()){
    assert.equal(item.decision,null);
    assert.equal(item.spaceId,spaceId);
    assert.equal(item.campaignId,studioAttempt);
    assert.equal(item.campaignIndex,i+1);
    assert.equal(item.channelId,campaign.channelId);
    assert.equal(item.content,items[i].content);
    assert.equal(item.publishDate,items[i].publishDate);
    await refuseSchedule(item);
  }
  const campaignLink=await test('studio-campaign-reviews').getAttribute('href');
  assert.equal(new URL(campaignLink,web).pathname,'/billing');
  await page.goto(new URL(campaignLink,web).href);
  mark('campaign-review');
  for(const item of [...rows].reverse()){
    await test('review-draft').selectOption(String(all.indexOf(item)));
    await page.locator('[data-testid="review-campaign"][data-campaign-id="'+studioAttempt+
      '"][data-campaign-index="'+item.campaignIndex+'"]').waitFor();
  }
  await size(page);
  await click('review-approve');
  await click('review-confirm');
  await visible('review-schedule');
  const reviewed=(await call('reviews')).items;
  assert.deepEqual(batch.ids.map(id=>reviewed.find(item=>item.id===id).decision),[true,null,null]);
  await refuseSchedule(rows[1]);
  await refuseSchedule(rows[2]);
  await click('review-edit');
  await test('review-edit-text').fill(rows[0].content+' '+tag);
  await click('review-edit-save');
  await visible('review-edit-saved');
  const changedCampaign=(await call('reviews')).items.find(item=>item.id===rows[0].id);
  assert.notEqual(changedCampaign.revision,rows[0].revision);
  assert.equal(changedCampaign.decision,null);
  await refuseSchedule(rows[0]);
  await refuseSchedule(changedCampaign);
  assert.equal(await control('campaign-proof',tag),true);
  report('campaign',lang,width);
  const checks={
    'en-1366':['summary','repurpose','tone'],
    'en-375':['caption','hashtags','thread'],
    'ar-1366':['quality','translate','accessibility'],
    'ar-375':['adapt','altText','rewrite'],
  };
  const savedIds=await reviewIds();
  for(const task of checks[tag]){
    mark('studio-tool-'+task);
    await page.goto(web+'/studio');
    await visible('studio-space');
    await test('studio-space').selectOption(spaceId);
    await test('studio-task').selectOption(task);
    await test('studio-language').selectOption(lang);
    await test('studio-voice').fill('Friendly');
    await test('studio-platform').fill('Threads');
    await test('studio-brief').fill('Workspace test '+task+' · صورة قارب في الميناء');
    assert(await test('studio-generate').isDisabled());
    await test('studio-consent').check();
    const ready=page.waitForResponse(r=>r.url()===api+'/commercial/studio' && r.request().method()==='POST');
    await click('studio-generate');
    const response=await ready;
    assert.equal(response.status(),201);
    assert.equal(response.request().postDataJSON().task,task);
    const field=['altText','quality','accessibility'].includes(task)?'studio-advice':'studio-output';
    await page.waitForFunction(({field,suggestion})=>{
      const el=document.querySelector('[data-testid="'+field+'"]');
      return (el?.value||el?.textContent||'').includes(suggestion);
    },{field,suggestion});
    assert(!await test('studio-consent').isChecked());
    await size(page);
  }
  await call('studio',429,'draft',{...prompt,requestId:randomUUID()});
  assert.deepEqual(await reviewIds(),savedIds);
  report('studio-tools',lang,width);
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
  mark('issuer-files');
  assert.deepEqual(expired.documents,[]);
  const originals=await control('issuer-fixture',tag);
  await page.goto(web+'/billing');
  await click('subscription-toggle');
  await visible('subscription-detail');
  const statement=await call('subscription');
  assert.equal(statement.contract.state,'active');
  assert.equal(statement.reconciliation.status,'ok');
  assert.equal(statement.documents.length,2);
  assert(!JSON.stringify(statement).includes('issuer-'+tag));
  for(const kind of ['invoice','receipt']){
    mark('download-'+kind);
    const doc=statement.documents.find(d=>d.kind===kind);
    assert.equal(doc.id,originals[kind].id);
    assert.equal(doc.digest,originals[kind].digest);
    assert.equal(doc.currency,'USD');
    assert.equal(doc.amountCents,2900);
    await call('billing-document',409,'billing-document',{expectedOrg:randomUUID(),documentId:doc.id});
    const request=page.waitForResponse(r=>r.url()===api+'/commercial/billing-document' &&
      r.request().method()==='POST');
    const downloaded=page.waitForEvent('download');
    await click('billing-document-'+kind);
    const response=await request;
    status=response.status();
    assert.equal(status,201);
    assert.equal(response.headers()['content-type'],'application/pdf');
    assert.match(response.headers()['cache-control'],/no-store/);
    const file=await downloaded;
    assert.equal(file.suggestedFilename(),'postral-'+kind+'-'+doc.id+'.pdf');
    const chunks=[];
    for await(const chunk of await file.createReadStream()) chunks.push(chunk);
    const bytes=Buffer.concat(chunks);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),doc.digest);
    assert(bytes.includes('TEST ONLY - '+kind+' '+tag+' - USD 29.00'));
    await file.delete();
  }
  await size(page);
  report('documents',lang,width);
  mark('analytics-open');
  assert.equal(await control('analytics-fixture',tag),true);
  await page.goto(web+'/analytics');
  const google='google-'+tag, threads='threads-'+tag;
  const readings=(id,days)=>test('daily-'+id+'-'+days);
  const calendarDay=offset=>new Date(Date.now()-offset*86400000).toISOString().slice(0,10);
  const amount=n=>new Intl.NumberFormat(settings.locale).format(n);
  await click('analytics-channel-'+google);
  await readings(google,7).waitFor();
  assert.equal(await test('analytics-channel-foreign-'+tag).count(),0);
  mark('analytics-month');
  await click('analytics-days-30');
  const month=readings(google,30);
  await month.locator('summary').click();
  assert.equal(await month.locator('strong').innerText(),amount(28));
  const absent=lang==='ar'?'غير متاح':'Unavailable';
  const next=month.getByRole('button',{name:lang==='ar'?'التالي':'Next',exact:true});
  for(let p=0;p<3;p++) {
    if(p) await next.click();
    const rows=await month.locator('tbody tr').evaluateAll(list=>list.map(row=>
      [...row.cells].map(cell=>cell.textContent)));
    assert.deepEqual(rows,Array.from({length:10},(_,i)=>{
      const index=p*10+i;
      return [calendarDay(29-index),index===1?absent:amount(index===0?0:1)];
    }));
  }
  assert(await next.isDisabled());
  mark('analytics-csv');
  const analyticsDownload=page.waitForEvent('download');
  await page.getByRole('button',{name:lang==='ar'?'تنزيل CSV':'Download CSV',exact:true}).click();
  const csv=await analyticsDownload;
  const chunks=[];
  for await(const part of await csv.createReadStream()) chunks.push(part);
  await csv.delete();
  const lines=Buffer.concat(chunks).toString('utf8').trim().split('\r\n');
  assert.equal(lines.length,32);
  assert(lines[1].startsWith('"North",30,"Website Clicks",'));
  assert(lines[1].includes(',28,') && lines[1].endsWith(lang==='ar'?'"جزئي"':'"Partial"'));
  for(let i=0;i<30;i++) {
    const row=lines[i+2];
    assert(row.startsWith('"North",30,"Website Clicks",'));
    assert(row.includes(`,"${calendarDay(29-i)}","",${i===1?'""':i===0?0:1},`));
    assert.equal(row.endsWith('"'+absent+'"'),i===1);
  }
  mark('analytics-history');
  await click('analytics-channel-'+threads);
  const history=readings(threads,30);
  await history.locator('summary').click();
  assert.deepEqual(await history.locator('strong').allTextContents(),[amount(150),amount(90)]);
  assert((await history.innerText()).includes(calendarDay(59)+' – '+calendarDay(30)));
  mark('analytics-week');
  await click('analytics-days-7');
  const week=readings(threads,7);
  await week.locator('summary').click();
  const measured=width===1366;
  assert.deepEqual(await week.locator('strong').allTextContents(),
    measured ? [amount(35),amount(0)] : [amount(35)]);
  assert.equal((await week.innerText()).includes(calendarDay(13)+' – '+calendarDay(7)),measured);
  mark('analytics-freshness');
  assert.equal(await control('analytics-reconnect',tag),true);
  await page.reload();
  await click('analytics-channel-replacement-'+tag);
  await click('analytics-days-30');
  const fresh=readings('replacement-'+tag,30);
  await fresh.locator('summary').click();
  assert.equal(await fresh.locator('strong').innerText(),amount(56));
  mark('analytics-expired');
  assert.equal(await control('analytics-expire',tag),true);
  const retry=page.waitForResponse(r=>r.request().method()==='GET' && r.url()===api+'/analytics/replacement-'+tag+'?date=30');
  await click('analytics-days-7');
  await readings('replacement-'+tag,7).waitFor({state:'detached'});
  await visible('analytics-empty');
  await click('analytics-days-30');
  const filtered=await retry;
  assert.equal(filtered.status(),200);
  assert.deepEqual(await filtered.json(),[]);
  await visible('analytics-empty');
  assert.equal(await fresh.count(),0);
  assert.equal(await page.getByRole('button',{name:lang==='ar'?'تنزيل CSV':'Download CSV',exact:true}).count(),0);
  const expiredHistory=await page.evaluate(async url=>(await fetch(url,{credentials:'include'})).json(),
    api+'/analytics/'+threads+'?date=30');
  assert.deepEqual(expiredHistory,[]);
  report('analytics',lang,width);
  mark('recovery-baseline');
  const originalCookie=await snapshotCookies(ctx);
  const checkPrior=()=>ctx.request.get(api+'/commercial/overview',{
    headers:{Cookie:originalCookie},maxRedirects:0,
  });
  const beforeReset=await checkPrior();
  assert.equal(beforeReset.status(),200);
  assert.equal((await beforeReset.json()).orgId,org);
  mark('recovery-mail');
  const recovery=await browser.newContext(settings);
  try {
    recovery.setDefaultTimeout(15000);
    await recovery.route('**/*',routeTo([web,api]));
    const first=await recovery.newPage();
    const second=await recovery.newPage();
    await first.goto(web+'/auth/login?postralLocale='+lang);
    await first.getByTestId('forgot').click();
    await first.getByTestId('recovery-email').fill(email);
    await first.getByTestId('recovery-submit').click();
    await first.getByTestId('recovery-complete').waitFor();
    const resetLink=await control('reset-inbox',tag);
    assert(resetLink.startsWith(web+'/auth/forgot/'));
    mark('recovery-race');
    // An unknown mailbox receives the same public acknowledgement.
    const unknown=await recovery.request.post(api+'/auth/forgot',{
      data:{email:randomUUID()+'@example.invalid'},
    });
    assert.equal(unknown.status(),201);
    assert.deepEqual(await unknown.json(),{forgot:true});
    // Repeat on a disabled membership at both locales' narrow width.
    if(width===375) assert.equal(await control('suspend',tag),true);
    const pages=[first,second];
    const replacements=pages.map(()=>randomBytes(20).toString('hex'));
    for(const [i,tab] of pages.entries()){
      await tab.goto(resetLink);
      await tab.getByTestId('reset-password').fill(replacements[i]);
      await tab.getByTestId('reset-confirm').fill(replacements[i]);
      assert.equal(await tab.locator('main').getAttribute('lang'),lang);
      await size(tab);
    }
    const results=await Promise.all(pages.map(async tab=>{
      const response=tab.waitForResponse(r=>r.url()===api+'/auth/forgot-return' && r.request().method()==='POST');
      await tab.getByTestId('recovery-submit').click();
      const result=await response;
      assert.equal(result.status(),201);
      return (await result.json()).reset;
    }));
    assert.deepEqual([...results].sort(),[false,true]);
    const winner=pages[results.indexOf(true)];
    const loser=pages[results.indexOf(false)];
    await winner.getByTestId('recovery-complete').waitFor();
    await loser.getByTestId('recovery-error').waitFor();
    assert.equal(await loser.getByTestId('recovery-complete').count(),0);
    mark('recovery-session');
    assert.equal(await control('reset-audit',tag),true);

    const priorSession=await checkPrior();
    assert.equal(priorSession.status(),401);
    await winner.getByTestId('recovery-login').click();
    await winner.getByTestId('email').fill(email);
    await winner.getByTestId('password').fill(password);
    await winner.getByTestId('submit').click();
    await winner.getByTestId('alert').waitFor();
    await winner.getByTestId('password').fill(replacements[results.indexOf(true)]);
    await winner.getByTestId('submit').click();
    await winner.getByTestId('media-workspace').waitFor();
    assert.equal((await call('overview',200,undefined,undefined,winner)).orgId,org);
    report('recovery',lang,width);
    mark('billing-lifecycle');
    await winner.goto(web+'/billing');
    const billing=id=>winner.getByTestId('subscription-'+id);
    await billing('toggle').click();
    await billing('detail').waitFor();
    const labels={
      active:['Active','نشط'], grace:['Grace period','فترة سماح'],
      ending:['Ends this period','ينتهي بنهاية الفترة'], cancelled:['Cancelled','ملغى'],
    };
    const progression=[
      ['change','active','business'], ['change','active','creator'],
      ['failed','grace','creator'], ['renew','active','creator'],
      ['refund','active','creator'], ['cancel_at_end','ending','creator'],
      ['resume','active','creator'], ['cancel','cancelled','creator'],
    ];
    const kinds=['activate','trial'];
    const originalEnd=Date.parse(statement.contract.ends);
    const day=86400000;
    for(const [index,[kind,state,plan]] of progression.entries()){
      mark('issuer-'+kind.replaceAll('_','-'));
      assert.equal(await control('issuer-step-'+(index+2),tag),true);
      kinds.unshift(kind);
      const updated=winner.waitForResponse(r=>r.url()===api+'/commercial/subscription' &&
        r.request().method()==='GET');
      await billing('refresh').click();
      const response=await updated;
      assert.equal(response.status(),200);
      const snapshot=await response.json();
      assert.equal(snapshot.orgId,org);
      assert.equal(snapshot.contract.state,state);
      assert.equal(snapshot.contract.plan,plan);
      assert.equal(snapshot.contract.monthlyCents,catalog.plans[plan].monthlyCents);
      assert.equal(snapshot.quota.channels.limit,state==='cancelled'?0:catalog.plans[plan].limits.channels);
      assert.equal(snapshot.reconciliation.status,'ok');
      assert.deepEqual(snapshot.history.map(event=>event.kind),kinds);
      assert.deepEqual(snapshot.documents,statement.documents);
      if(state!=='cancelled') assert.equal(Date.parse(snapshot.contract.ends),
        originalEnd+day*(state==='grace'?catalog.graceDays:index>=3?30:0));
      await billing('history').locator(':scope > div').nth(kinds.length-1).waitFor();
      assert.equal(await billing('state').innerText(),labels[state][lang==='ar'?1:0]);
      const banner=await billing('banner').textContent();
      assert(banner.includes(plan) && banner.includes(labels[state][lang==='ar'?1:0]));
      if(kind==='refund'){
        assert.equal(snapshot.history[0].amountCents,500);
        assert((await billing('history').innerText()).includes(lang==='ar'?'استرداد مسجّل':'Refund recorded'));
      }
      await size(winner);
    }
    assert.deepEqual((await call('targets',200,undefined,undefined,winner)).items,[]);
    await call('drafts',403,'draft',{...draft,requestId:randomUUID()},winner);
    report('billing-cycle',lang,width);
    mark('mobile-return');
    const manifest=await winner.locator('link[rel="manifest"][href="/postral.webmanifest"]').first().getAttribute('href');
    const launch=await (await recovery.request.get(web+manifest)).json();
    assert.equal(launch.display,'standalone');
    assert.equal(launch.start_url,'/billing');
    assert.equal(launch.icons[0].src,'/logo.svg');
    assert.equal((await recovery.request.get(web+'/logo.svg')).status(),200);
    const callback=await recovery.request.get(api+'/auth/oauth-mobile-callback?code=sample%20%2B&state=state%261',
      {maxRedirects:0});
    assert.equal(callback.status(),302);
    assert.equal(callback.headers().location,'postral://auth/callback?code=sample+%2B&state=state%261');
    await winner.goto(web+launch.start_url);
    const logout=winner.getByTestId('account-logout');
    await logout.waitFor();
    winner.once('dialog',dialog=>dialog.dismiss());
    await logout.click();
    assert.equal((await call('overview',200,undefined,undefined,winner)).orgId,org);
    winner.once('dialog',dialog=>dialog.accept());
    await logout.click();
    await winner.getByTestId('email').waitFor();
    assert.equal((await recovery.request.get(api+'/user/self')).status(),401);
    await winner.goto(web+launch.start_url);
    await winner.getByTestId('email').waitFor();
    assert.equal(await winner.getByTestId('account-logout').count(),0);
  } finally {await recovery.close();}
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
        await ctx.route('**/*',routeTo([origin,...(hosted?[web,api]:[])]));
        const page=await ctx.newPage();
        page.on('response',r=>{if(r.status()>=400 && r.url().startsWith(api+'/')) status=r.status();});
        await discover(page,origin,lang,width);
        if(hosted) {
          await customer(browser,ctx,page,origin,settings,lang,width);
          mark('browser-origins');
          for (const [address,label] of [[web,'web'],[api,'api'],[origin,'site']]) {
            if(!destinations.has(address)) report('denied',step,label,'missing');
          }
          assert.deepEqual([...destinations].sort(),[web,api,origin].sort());
          destinations.clear();
          report('origins',lang,width);
        }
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
