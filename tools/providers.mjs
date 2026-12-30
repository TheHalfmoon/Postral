// Read the selected upstream Git objects directly, independent of the active checkout.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const revision = 'fac8de3eda2c79babfba1e962f0e4730479120e7';
const treeId = '6f77abbb596cc4581063bd4926987b94f358d8b0';
const root = fileURLToPath(new URL('../', import.meta.url));
const cwd = process.env.POSTRAL_REFERENCE || root;
const git = (args,input) => execFileSync('git',args,{cwd,input,maxBuffer:16000000});
const base = 'libraries/nestjs-libraries/src/integrations/';
const manager = base+'integration.manager.ts';
const files = git(['ls-tree','-r','--name-only',treeId,'--',base+'social/']).toString().split('\n').filter(x=>x.endsWith('.provider.ts'));
const keys = [manager,...files];
const batch = git(['cat-file','--batch'],keys.map(x=>treeId+':'+x+'\n').join(''));
let offset=0;
const sources = Object.fromEntries(keys.map(file=>{
  const end=batch.indexOf(10,offset);
  const [,kind,length]=batch.toString('ascii',offset,end).split(' ');
  assert.equal(kind,'blob');
  const body=batch.toString('utf8',end+1,end+1+Number(length));
  offset=end+2+Number(length);
  return [file,body];
}));
const types={};
for(const file of files){
  const [,name,parent]=sources[file].match(/export class (\w+)\s+extends\s+(\w+)/);
  types[name]={file,parent};
}
const assigned = [...sources[manager].matchAll(/^  new (\w+Provider)\(\),/gm)].map(x=>x[1]);
function ref(file,match) {
  return file+':'+sources[file].slice(0,match.index).split('\n').length;
}
function collect(file,re,format) {
  return [...sources[file].matchAll(re)].map(m=>({value:format(m),source:ref(file,m)}));
}
const unresolved='UNVERIFIED';
const providers=Object.entries(types).map(([name,{file,parent}])=>{
  const chain=[file,...(types[parent]?[types[parent].file]:[])];
  function find(re,format=m=>m[1]){
    for(const src of chain){
      const match=sources[src].match(re);
      if(match)return {value:format(match),source:ref(src,match)};
    }
    return null;
  }
  const member=key=>find(new RegExp('^  (?:override )?(?:async )?('+key+')\\(', 'm'));
  const identity=find(/^  (?:override )?identifier = '([^']+)'/m);
  const id=identity.value;
  const registration=sources[manager].match(new RegExp('^  (?:\\/\\/ )?new '+name+'\\(', 'm'));
  const limits=find(/^  (?:override )?maxLength\([^]*?\n  }/m,m=>{
    if(id==='x'){
      assert.match(m[0],/post_type === 'article'[^]*return 100000;[^]*isTwitterPremium \? 4000 : 280/);
      return {standard:280,premium:4000,article:100000};
    }
    return Number(m[0].match(/return (\d+);/)[1]);
  });
  const cues=collect(file,/^\s*(?:['"`])([^\n]{0,450}?(?:can have|should have|must have|cannot be|requires at least|supports up to|only have|can be text|can have text|maximum of|maximum 1|media group)[^\n]{0,450})/gim,m=>m[1].trim().replace(/['"`],?$/,''));
  const env=collect(file,/process\.env\.([A-Z_0-9]+)/g,m=>m[1]).filter((item,i,a)=>a.findIndex(x=>x.value===item.value)===i);
  const additionalCues=collect(file,/^[ \t]*(?:return |value: |\/\/ )['"`]?([^\n]{0,280}?(?:maximum 1|media group|only have|supports up to|up to 20|doesn't support|only one picture)[^\n]{0,280})/gim,m=>m[1].trim().replace(/['"`][,;]?$/,''));
  const auth=member('customFields')||find(/^  (?:override )?(isChromeExtension|isWeb3) = true/m)||member('generateAuthUrl');
  const formats=find(/^  (?:override )?editor = '([^']+)'/m);
  const methods=Object.fromEntries(['post','comment','analytics','postAnalytics','analyticsDays','resolveReleaseId','reConnect','authenticate','refreshToken','generateAuthUrl','customFields','validate'].map(k=>[k,member(k)]));
  const contents=collect(file,/^  async post\([^]*?\n  }/gm,m=>[...new Set((m[0].match(/\b(?:media|message|video|image|photo|thumbnail|attachments|carousel|title|html|markdown|link|url)\b/gi)||[]).map(x=>x.toLowerCase()))]);
  const accountFields=collect(file,/^        label: '([^']+)',/gm,m=>m[1]).filter(x=>methods.customFields && /^(?:username|identifier|domain url|url|api key|password|service|nostr private key|app password)$/i.test(x.value));
  const rate=collect(file,/^.*(?:\d+ (?:posts|requests?)\s*(?:\/|per)|rate limit (?:reached|exceeded)|maximum of \d+ posts).*$/gim,m=>m[0].trim().slice(0,180));
  return {
    id,identity,file,name,parent,registered:assigned.includes(name),
    registrationSource:registration?ref(manager,registration):null,
    displayName:find(/^  (?:override )?name = '([^']+)'/m),
    authentication:{entry:auth,fields:accountFields,scopes:find(/^  (?:override )?scopes = \[([^\]]*)\]/m,m=>m[1].replace(/\s+/g,' ').trim())},
    developerApplication:{environmentReferences:env,externalRequirements:unresolved},
    accountRequirements:{hint:find(/^  (?:override )?toolTip =\s*['"`]([^\n]{1,400})/m),eligibility:unresolved},
    contentFormats:{editor:formats,settings:find(/^  (?:override )?dto = (\w+)/m),postCodeTerms:contents},
    characterLimits:limits,mediaLimits:{adapterHints:[...cues,...additionalCues].filter(x=>/media|attachment|video|image|picture|photo|cover|story/i.test(x.value)),externalLimits:unresolved},
    publishing:{post:methods.post,comment:methods.comment,resolve:methods.resolveReleaseId},
    analytics:{channel:methods.analytics,post:methods.postAnalytics,windows:methods.analyticsDays},
    restrictions:{validation:methods.validate,reConnect:methods.reConnect,refresh:methods.refreshToken,authenticate:methods.authenticate,authorization:methods.generateAuthUrl},
    rateLimits:{externalLimits:unresolved,sourceHints:rate,localJobCap:find(/^  (?:override )?maxConcurrentJob = (\d+)/m,m=>Number(m[1]))},
    approvalRequirements:unresolved,paidApiRequirements:unresolved,qualification:'BLOCKED'
  };
}).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const active=providers.filter(p=>p.registered);
assert.equal(providers.length,36);
assert.equal(new Set(providers.map(p=>p.id)).size,providers.length);
assert.equal(active.length,35);
assert.deepEqual(assigned.slice().sort(),active.map(p=>p.name).sort());
assert.deepEqual(providers.filter(p=>!p.registered).map(p=>p.id),['mastodon-custom']);
for(const p of providers){
  assert(p.registrationSource && p.characterLimits && p.authentication.entry && p.publishing.post && p.contentFormats.editor,p.id);
  assert(p.qualification==='BLOCKED' && p.paidApiRequirements===unresolved);
}
const one=id=>providers.find(p=>p.id===id);
assert.equal(one('linkedin-page').characterLimits.value,3000);
assert.equal(one('mastodon-custom').characterLimits.value,500);
assert.equal(one('bluesky').characterLimits.value,300);
assert.equal(one('telegram').characterLimits.value,4096);
assert.equal(one('instagram').contentFormats.editor.value,'normal');
assert.equal(one('kick').analytics.channel,null);
assert(one('youtube').analytics.channel && one('youtube').analytics.post);
const json=object=>JSON.stringify(object,null,2)+'\n';
const registry=json({revision,source:'https://github.com/gitroomhq/postiz-app',scope:'Static TypeScript adapter evidence only. Null means no matching declaration. Hints are unverified. See providers.md.',providers});
const report=json({revision,sha256:createHash('sha256').update(registry).digest('hex'),files:files.length,registered:active.length,channelAnalyticsDeclarations:active.filter(p=>p.analytics.channel).length,postAnalyticsDeclarations:active.filter(p=>p.analytics.post).length,liveQualified:0,externalCalls:0,staticAssertions:'PASS',liveGate:'BLOCKED'});
for(const [dir,file,data] of [['docs/master-plan-v1','providers.json',registry],['evidence/providers','check.json',report]]){
  if(process.argv.includes('--write')){
    mkdirSync(join(root,dir),{recursive:true});
    writeFileSync(join(root,dir,file),data);
  } else assert.equal(readFileSync(join(root,dir,file),'utf8').replaceAll('\r\n','\n')===data,true,'Registry drift: '+file);
}
console.log(report);
