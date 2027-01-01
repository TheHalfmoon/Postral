'use strict';
// Real workspace, authorization and quota records in the disposable DB.
// Only the loopback model transport is replaced.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');

module.exports = async function writingChecks(db, routes, controllerClass, rejected) {
  const starters = {
    summary: 'Summarize the source',
    repurpose: 'Repurpose the source',
    tone: 'Rewrite the source in the supplied voice',
    caption: 'Write a caption using only the text brief',
    accessibility: 'Review accessibility',
    quality: 'Review editorial quality',
    altText: 'Suggest concise alternative text based only on the supplied description',
  };
  for (const [task, start] of Object.entries(starters)) {
    const org = {id:'writing-' + task}, owner = {id:'writer-' + task};
    await db.organization.create({data:{...org,name:'Writing'}});
    await db.user.create({data:{...owner,email:task+'@example.invalid',providerName:'LOCAL',
      password:'fixture',timezone:0,activated:true}});
    await db.userOrganization.create({data:{organizationId:org.id,userId:owner.id,role:'SUPERADMIN'}});
    const {spaceId} = await routes.trial(org,owner,'trial','Writing',org.id);
    const calls = [];
    const Studio = controllerClass('studio',async (url,init) => {
      calls.push({url,redirect:init.redirect,payload:JSON.parse(init.body)});
      return Response.json({done:calls.length===1,message:{role:'assistant',content:'Fixture '+task}});
    });
    const api = new Studio(db);
    const source = {text:'A boat in a bay',voice:'Calm',platform:'Threads'};
    const base = {expectedOrg:org.id,spaceId,requestId:randomUUID(),task,...source,language:'ar',consent:true};
    const invoke = (changes={}) => () => api.draft(org,owner,'draft',{...base,...changes});
    process.env.POSTRAL_STUDIO_OFFLINE='0';
    try {
      await rejected(503,invoke());
    } finally {
      process.env.POSTRAL_STUDIO_OFFLINE='1';
    }
    await rejected(400,invoke({consent:false}));
    await rejected(400,invoke({image:'file:///unused'}));
    if (task === 'tone') await rejected(400,invoke({voice:'  '}));
    assert.equal(calls.length,0);
    assert.deepEqual(await invoke()(),{draft:'Fixture '+task,remaining:4});
    await rejected(409,invoke());
    await rejected(503,invoke({requestId:randomUUID()}));
    assert.equal(calls.length,2);
    for (const {url,redirect,payload} of calls) {
      assert.equal(url,'http://127.0.0.1:11434/api/chat');
      assert.equal(redirect,'error');
      assert.equal(payload.model,'fixture:v1');
      assert.equal(payload.stream,false);
      assert.equal(payload.messages.length,2);
      const [system,user] = payload.messages;
      assert.equal(system.role,'system');
      assert.ok(system.content.startsWith(start));
      assert.ok(system.content.includes('Arabic.'));
      assert.equal(user.role,'user');
      assert.deepEqual(JSON.parse(user.content),source);
    }
    const [row] = await db.$queryRaw`SELECT count(completed_at)::int AS ok,count(failed_at)::int AS failed
      FROM postral.draft_attempt WHERE org=${org.id}`;
    assert.deepEqual(row,{ok:1,failed:1});
    assert.equal(await db.post.count({where:{organizationId:org.id}}),0);
  }
  console.log('PASS seven writing actions with controlled model, consent, quota, input isolation and zero posts');
};
