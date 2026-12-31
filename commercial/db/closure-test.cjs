'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {hash}=require('bcrypt');
const sharp=require('sharp');

module.exports=async function closure(db,api,images,pg){
  const org={id:'personal-trial'};
  const owner={id:'personal-owner'};
  const other={id:'unrelated-owner'};
  const password=randomUUID();
  const email=owner.id+'@example.invalid';
  const secret=await hash(password,5);
  await db.organization.create({data:{...org,name:'Private name',apiKey:randomUUID()}});
  for(const person of [owner,other]){
    await db.user.create({data:{...person,email:person.id+'@example.invalid',password:secret,
      providerName:'LOCAL',timezone:0,name:'Private name',ip:'127.0.0.1'}});
  }
  const membership={organizationId:org.id,userId:owner.id,role:'SUPERADMIN'};
  await db.userOrganization.create({data:membership});
  const {spaceId}=await api.trial(org,owner,'trial','Personal',org.id);
  const channelId='empty-personal';
  await db.integration.create({data:{id:channelId,internalId:channelId,name:'Personal',organizationId:org.id,
    providerIdentifier:'threads',type:'social',token:''}});
  const {items:[target]}=await api.targets(org,owner);
  const {id}=await api.createDraft(org,owner,'draft',{expectedOrg:org.id,spaceId,channelId,
    brandId:target.brandId,requestId:randomUUID(),content:'Private text',publishDate:new Date(Date.now()+86400000).toISOString()});
  const buffer=await sharp({create:{width:25,height:25,channels:3,background:'#334455'}}).png().toBuffer();
  const media=await images.upload(org,owner,'media',{expectedOrg:org.id,spaceId},{
    buffer,mimetype:'image/png',size:buffer.length,originalname:'personal.png',
  });
  const cookies=[];
  const close=(actor=owner,changes={},action='close-account')=>api.closeAccount(org,actor,action,
    {expectedOrg:org.id,password,confirmation:'DELETE',...changes},{clearCookie:k=>cookies.push(k)});
  const denied=(status,...args)=>assert.rejects(close(...args),e=>e.getStatus?.()===status);
  await denied(403,other);
  await denied(403,owner,{password:randomUUID()});
  await denied(403,owner,{},'wrong');
  await denied(400,owner,{confirmation:'no'});
  await denied(409,owner,{expectedOrg:'wrong'});
  const disable=disabled=>db.userOrganization.updateMany({where:membership,data:{disabled}});
  await disable(true);
  await denied(403);
  await disable(false);
  const second=await db.userOrganization.create({data:{organizationId:org.id,userId:other.id,role:'USER',disabled:true}});
  await denied(409);
  await db.userOrganization.delete({where:{id:second.id}});
  for (const data of [{account:'fixture-payout'},{account:null,connectedAccount:true}]) {
    await db.user.update({where:{id:owner.id},data});
    await denied(409);
  }
  await db.user.update({where:{id:owner.id},data:{connectedAccount:false}});
  const credential=token=>db.integration.update({where:{id:channelId},data:{token}});
  await credential('synthetic');
  await denied(409);
  await credential('');
  await db.$executeRaw`UPDATE postral.contract SET state='active' WHERE org=${org.id}`;
  await denied(409);
  await db.$executeRaw`UPDATE postral.contract SET state='trial' WHERE org=${org.id}`;
  // Fail the final write, after removal of private data. The trial must survive intact.
  await db.$executeRaw`ALTER TABLE postral.audit ADD CONSTRAINT closure_fault CHECK(action<>'account-closed')`;
  await assert.rejects(close(),e=>e.meta?.code==='23514');
  await db.$executeRaw`ALTER TABLE postral.audit DROP CONSTRAINT closure_fault`;
  assert.deepEqual(cookies,[]);
  assert.equal((await api.reviews(org,owner)).items[0].id,id);
  await images.bytes(org,owner,media.id);
  const outcomes=await Promise.allSettled([close(),close()]);
  assert.equal(outcomes.filter(r=>r.status==='fulfilled' && r.value.deleted).length,1);
  assert.equal(outcomes.find(r=>r.status==='rejected').reason.getStatus(),403);
  assert.deepEqual(cookies,['auth','showorg','impersonate','connect']);
  await pg.restart();
  await denied(403);
  const user=await db.user.findUniqueOrThrow({where:{id:owner.id}});
  assert(user.deletedAt && user.sessionsValidAfter && !user.activated && !user.password && !user.ip && !user.name);
  assert.notEqual(user.email,email);
  const tenant=await db.organization.findUniqueOrThrow({where:{id:org.id}});
  assert(tenant.deletedAt && !tenant.apiKey && tenant.name==='Deleted workspace');
  for(const model of ['post','media','integration','userOrganization']){
    assert.equal(await db[model].count({where:{organizationId:org.id}}),0);
  }
  assert.deepEqual(await db.$queryRaw`SELECT action,target FROM postral.audit WHERE org=${org.id}`,
    [{action:'account-closed',target:null}]);
  await assert.rejects(db.userOrganization.create({data:membership}));
  await assert.rejects(db.media.create({data:{name:'Late',path:'late',organizationId:org.id}}),
    e=>String(e.message).includes('organization unavailable'));
  await assert.rejects(db.integration.create({data:{id:channelId,internalId:channelId,name:'Late',
    organizationId:org.id,providerIdentifier:'threads',type:'social',token:''}}),
    e=>String(e.message).includes('organization unavailable'));
  await assert.rejects(db.user.update({where:{id:owner.id},data:{activated:true}}));
  await assert.rejects(db.organization.update({where:{id:org.id},data:{apiKey:randomUUID()}}));
  assert.equal((await db.user.findUniqueOrThrow({where:{id:other.id}})).email,other.id+'@example.invalid');
  console.log('PASS trial closure · rollback, shared and paid denial, credential checks, concurrent requests, restart and stale writes');
};
