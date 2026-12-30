const {readFileSync,mkdtempSync,writeFileSync,rmSync}=require('node:fs')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {spawnSync}=require('node:child_process')
const {createHash,randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const ts=require('typescript')
const text=readFileSync('libraries/helpers/src/utils/count.length.ts','utf8')
assert.equal(text,readFileSync('prototype/count.length.ts','utf8'))
const code=ts.transpileModule(text,{compilerOptions:{esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText
const mod={exports:{}}
require('node:vm').runInNewContext(code,{require,exports:mod.exports})
const {countLength}=mod.exports
const folder=mkdtempSync(join(tmpdir(),'postral-counter-'))
const exe=process.argv[2]
const run=q=>spawnSync(exe,['--db',join(folder,'test.db'),'json'],{input:JSON.stringify(q),encoding:'utf8',windowsHide:true,timeout:30000})
try{
 const brand=JSON.parse(run({op:'brand',name:'A'}).stdout).id
 const cases=[
 ['Arabic','م'.repeat(280)],['Arabic+1','م'.repeat(281)],['skin tone','👋🏽'.repeat(140)],['skin tone+1','👋🏽'.repeat(141)],
 ['combined','e\u0301'.repeat(141)],['combined at limit','e\u0301'.repeat(280)],['combined+1','e\u0301'.repeat(281)],
 ['link','x'.repeat(256)+' https://example.com/this_is_a_long_url'],['link punctuation','x'.repeat(256)+' https://example.com.'],
 ['mixed','أهلا Postral 👋🏽'],['thread','👋🏽'.repeat(250),'threads'],['thread+1','👋🏽'.repeat(250)+'م','threads']
 ]
 const outcomes=cases.map(([label,body,account='x'])=>{
  const length=countLength(account,body),allowed=length<=(account==='x'?280:500)
  const result=run({op:'draft',body,account,brand,id:randomUUID()})
  if(!allowed)assert.match(result.stderr,/invalid/)
  assert.equal(result.status,allowed?0:1,label)
  return {label,length,allowed,matched:true}
 })
 writeFileSync('evidence/P05/counter.json',JSON.stringify({cli:createHash('sha256').update(readFileSync(exe)).digest('hex'),cases:outcomes},null,2))
 console.log('Passed '+outcomes.length+' differential counter fixtures')
}finally{rmSync(folder,{recursive:true,force:true})}
