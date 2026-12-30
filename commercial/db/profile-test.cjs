'use strict';

// Component test. Use the exact TypeScript function, Nest handler body and
// policy logic with the lab database. No auth middleware or live provider.
const ts = require('typescript');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file),'utf8');
const nest = '@postral/nestjs-libraries/database/prisma/subscriptions/pricing';
const permissions = 'apps/backend/src/services/auth/permissions/';
const shared = '@postral/backend/services/auth/permissions/cloud.profile';

function load(source, modules = {}) {
  const {outputText,diagnostics}=ts.transpileModule(source,{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,experimentalDecorators:true},
    reportDiagnostics:true,
  });
  assert.deepEqual(diagnostics,[]);
  const out={};
  vm.compileFunction(outputText,['exports','require'])(out, name => {
    if (!Object.hasOwn(modules,name)) throw Error('Unexpected import ' + name);
    return modules[name];
  });
  return out;
}

module.exports = function profiles(db, org, owner) {
  const pricing=load(read('libraries/nestjs-libraries/src/database/prisma/subscriptions/pricing.ts'));
  const common = {
    ...require('@nestjs/common/exceptions/forbidden.exception'),
    ...require('@nestjs/common/exceptions/http.exception'),
    Injectable:()=>()=>{},
  };
  const rules=load(read(permissions+'permission.exception.class.ts'),{'@nestjs/common':common});
  const helper=load(read(permissions+'cloud.profile.ts'),{'@nestjs/common':common,[nest]:pricing});
  const {PermissionsService}=load(read(permissions+'permissions.service.ts'),{
    '@nestjs/common':common, '@casl/ability':require('@casl/ability'),
    [nest]:pricing, [shared]:helper, './permission.exception.class':rules, dayjs:require('dayjs'),
  });
  const file = ts.createSourceFile('users.ts',read('apps/backend/src/api/routes/users.controller.ts'),ts.ScriptTarget.Latest,true);
  const body = file.statements.find(f=>ts.isClassDeclaration(f) && f.name.text==='UsersController')
    .members.find(m=>m.name?.getText()==='getSelf').body.getText();
  const handler = load('import { cloudProfile } from "'+shared+'"; export async function self(user,organization,req) '+body,
    {[shared]:helper}).self;
  const user=person=>handler.call({db},person,org,{headers:{},cookies:{}});
  const service=new PermissionsService(null,null,null,null,db);
  const {Sections:S,AuthorizationActions:A}=rules;
  const ability = role => service.check(org.id, new Date(), role,
    [S.ADMIN,S.CHANNEL,S.POSTS_PER_MONTH,S.AI,S.TEAM_MEMBERS].map(s=>[A.Create,s]));

  return async function check(enrolled) {
    assert.equal(process.env.POSTRAL_CLOUD_PREVIEW,'1');
    const profile=await user(owner);
    assert.equal(profile.tier,enrolled?'CREATOR':'FREE');
    assert.equal(profile.totalChannels,enrolled?5:0);
    assert.equal(profile.cloudOptions.channel,profile.totalChannels);
    assert.equal(profile.cloudOptions.current,profile.tier);
    assert.equal(profile.allowTrial,!enrolled);
    assert.equal(profile.isTrailing,enrolled);
    assert.equal(profile.publicApi,'');
    assert.equal(await service.channelsLeft(org.id),profile.totalChannels);
    const rights=await ability('SUPERADMIN');
    assert.equal(rights.can(A.Create,S.ADMIN),true);
    assert.equal(rights.can(A.Create,S.CHANNEL),enrolled);
    assert.equal(rights.can(A.Create,S.POSTS_PER_MONTH),enrolled);
    assert.equal(rights.can(A.Create,S.AI),false);
    assert.equal(rights.can(A.Create,S.TEAM_MEMBERS),false);
    assert.equal((await ability('USER')).can(A.Create,S.ADMIN),false);
    await assert.rejects(user({id:'outside'}),error=>error.getStatus()===403);
    console.log('PASS Cloud self + permissions · '+profile.tier+', actual channel limit, owner role, closed paid AI and no unrelated membership');
  };
};
