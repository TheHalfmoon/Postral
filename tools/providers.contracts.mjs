// Planning experiment. Transport-free optional adapters for synthetic input only.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
export function researchCall({enabled,publicQuery,language='en',limit=10},id) {
  if (enabled!==true || !['en','ar'].includes(language) || !Number.isInteger(limit) ||
      limit<1 || limit>50 || typeof publicQuery!=='string' || !publicQuery.trim() ||
      [...publicQuery].length>1000) throw Error('Invalid public research request');
  return {jsonrpc:'2.0',id,method:'tools/call',params:{name:'ecra.search',
    arguments:{query:publicQuery,language,limit}}};
}
export function campaignLink({enabled,landingPage,source,campaign}) {
  if(enabled!==true || ![source,campaign].every(x=>typeof x==='string' && /^[a-z0-9_-]{1,80}$/i.test(x)))
    throw Error('Invalid campaign configuration');
  const url=new URL(landingPage);
  if(url.protocol!=='https:' || url.username || url.password) throw Error('Expected public HTTPS landing page');
  for(const [key,value] of Object.entries({utm_campaign:campaign,utm_source:source,utm_medium:'social'})){
    if(url.searchParams.has(key)) throw Error('Conflicting attribution');
    url.searchParams.set(key,value);
  }
  return url.href;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const file=process.argv.slice(2).find(a=>a!=='--write') || 'tests/research-catalog.json';
  const catalog=readFileSync(file);
  const tool=JSON.parse(catalog).result.tools.find(t=>t.name==='ecra.search');
  assert.equal(tool.annotations.readOnlyHint,true);
  assert.deepEqual(tool.inputSchema.required,['query']);
  assert.equal(tool.inputSchema.properties.query.maxLength,1000);
  assert.equal(tool.inputSchema.properties.limit.maximum,50);
  const input={enabled:true,publicQuery:'تقنية',language:'ar',limit:50,draft:'excluded'};
  assert.deepEqual(researchCall(input,1).params,{name:'ecra.search',arguments:{query:'تقنية',language:'ar',limit:50}});
  for(const invalid of [{enabled:false},{publicQuery:'  '},{publicQuery:'x'.repeat(1001)},{limit:0},{limit:51}]){
    assert.throws(()=>researchCall({...input,...invalid},1));
  }
  const link={enabled:true,landingPage:'https://example.invalid/landing?ref=demo#intro',source:'social_test',campaign:'launch'};
  assert.equal(campaignLink(link),'https://example.invalid/landing?ref=demo&utm_campaign=launch&utm_source=social_test&utm_medium=social#intro');
  for(const invalid of [{enabled:false},{landingPage:'http://example.invalid/'},{landingPage:'https://example.invalid/?utm_source=old'}]){
    assert.throws(()=>campaignLink({...link,...invalid}));
  }
  const result={catalog:file==='tests/research-catalog.json'?'synthetic':'supplied',ecraCatalogSha256:createHash('sha256').update(catalog).digest('hex'),ecraRequestMapping:'PASS',localCampaignUrl:'PASS',transport:'none',externalQualification:'BLOCKED'};
  if(process.argv.includes('--write')) writeFileSync(new URL('../evidence/providers/contracts.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
  console.log(result);
}
