'use strict';
// Exercise the retained write predicate on real PostgreSQL without booting
// the worker or resolving any outside platform IDs.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {compileFunction}=require('node:vm');
const ts=require('typescript');

function method(path,owner,name){
  const file=ts.createSourceFile(path,readFileSync(path,'utf8'),ts.ScriptTarget.Latest,true);
  const cls=file.statements.find(s=>ts.isClassDeclaration(s)&&s.name.text===owner);
  const member=cls.members.find(m=>ts.isMethodDeclaration(m)&&m.name.getText()===name);
  assert(!ts.getDecorators(member)?.length);
  const js=ts.transpileModule('class Adapter {\n'+member.getText()+'\n}',{
    compilerOptions:{target:ts.ScriptTarget.ES2022},
  }).outputText;
  return compileFunction(js+';return Adapter.prototype.'+name)();
}

module.exports=async(db,org)=>{
  const base='libraries/nestjs-libraries/src/';
  const refresh=method(base+'integrations/refresh.integration.service.ts','RefreshIntegrationService','refresh');
  const integration={organizationId:org.id,providerIdentifier:'tiktok',internalId:'original'};
  const writes=[];
  const actor={
    _integrationManager:{getSocialIntegration:()=>({})},
    _integrationService:{createOrUpdateIntegration:async(...args)=>writes.push(args)},
    refreshProcess:async()=>({id:'different',accessToken:'synthetic'}),
  };
  assert.equal(await refresh.call(actor,integration),false);
  const pinterest={...integration,providerIdentifier:'pinterest'};
  assert.equal(await refresh.call(actor,pinterest),false);
  actor.refreshProcess=async()=>({accessToken:'unbound'});
  assert.equal(await refresh.call(actor,pinterest),false);
  assert.equal(writes.length,0);
  actor.refreshProcess=async()=>({id:'original',accessToken:'rotated'});
  assert.equal((await refresh.call(actor,integration)).accessToken,'rotated');
  assert.equal((await refresh.call(actor,pinterest)).accessToken,'rotated');
  assert.equal(writes.length,2);
  const update=method(base+'database/prisma/posts/posts.repository.ts','PostsRepository','updateResolvedRelease');
  const rollback=new Error('discard synthetic pending receipt');
  await assert.rejects(db.$transaction(async tx=>{
    const channel=await tx.integration.create({data:{id:'pending-channel',internalId:'profile',
      organizationId:org.id,name:'Pending',providerIdentifier:'tiktok',type:'social',token:'',disabled:true}});
    const expected={integrationId:channel.id,releaseId:'missing',releaseURL:'https://example.invalid/#pending'};
    const {id}=await tx.post.create({data:{...expected,organizationId:org.id,group:'synthetic',
      state:'PUBLISHED',publishDate:new Date(),content:'Fixture',image:'[]',settings:'{}'}});
    const save=(receipt,prior=expected)=>update.call({_post:{model:tx}},id,org.id,receipt,
      'https://example.invalid/'+receipt,prior);
    for(const changed of [{integrationId:'different'},{releaseURL:'wrong'},{releaseId:'old'}]){
      await assert.rejects(save('stale',{...expected,...changed}),e=>e.code==='P2025');
    }
    await save('accepted');
    await assert.rejects(save('late'),e=>e.code==='P2025');
    assert.equal((await tx.post.findUniqueOrThrow({where:{id}})).releaseId,'accepted');
    throw rollback;
  }),e=>{if(e!==rollback)throw e;return true;});
  console.log('PASS scoped refresh and conditional receipt update · changed channel, URL and receipt refused');
};
