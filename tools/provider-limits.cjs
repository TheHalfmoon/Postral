// Compare only the reviewed pure maxLength methods. No provider constructor, imports or network.
const fs=require('node:fs'), ts=require('typescript'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process'),{runInNewContext}=require('node:vm')
const {revision,providers}=JSON.parse(fs.readFileSync('docs/master-plan-v1/providers.json'))
assert.equal(revision,'fac8de3eda2c79babfba1e962f0e4730479120e7')
const sources=execFileSync('git',['cat-file','--batch'],{input:providers.map(p=>'6f77abbb596cc4581063bd4926987b94f358d8b0:'+p.file+'\n').join(''),maxBuffer:8000000})
const before=new Map(),after=new Map()
let pos=0
for(const p of providers){
 const end=sources.indexOf(10,pos)
 const n=Number(sources.subarray(pos,end).toString().split(' ')[2])
 assert(n>0)
 before.set(p.file,sources.subarray(end+1,end+1+n).toString())
 after.set(p.file,fs.readFileSync(p.file,'utf8'))
 pos=end+2+n
}
function getMethod(set,p,depth=0){
 assert(p && depth<4)
 const file=ts.createSourceFile(p.file,set.get(p.file),ts.ScriptTarget.Latest,true)
 assert.equal(file.parseDiagnostics.length,0)
 const cls=file.statements.find(s=>ts.isClassDeclaration(s)&&s.name?.text===p.name)
 assert(cls,p.file)
 const method=cls.members.find(m=>ts.isMethodDeclaration(m)&&m.name?.getText()==='maxLength')
 if(method)return {file:p.file,method:method.getText()}
 const parent=cls.heritageClauses.find(h=>h.token===ts.SyntaxKind.ExtendsKeyword).types[0].expression.getText()
 return getMethod(set,providers.find(x=>x.name===parent),depth+1)
}
const cases=[]
for(const p of providers){
 const ref=getMethod(before,p)
 const fork=getMethod(after,p)
 assert.deepEqual(fork,ref)
 const fixture=p.id==='x'?[
  [[],280],[[false],280],[[true],4000],[[[{title:'Verified',value:true}]],4000],
  [[[{title:'Verified',value:false}]],280],[[false,{post_type:'article'}],100000],
  [[true,{post_type:'article'}],100000]
 ]:[[[],p.characterLimits.value]]
 const script=ts.transpileModule('class Adapter { '+ref.method+' }\nnew Adapter().maxLength(...input)',{compilerOptions:{target:ts.ScriptTarget.ES2021}}).outputText
 const limits=fixture.map(([input,expected])=>{
  const result=runInNewContext(script,{input},{timeout:2000})
  assert.equal(result,expected,p.id)
  return result
 })
 cases.push({provider:p.id,registered:p.registered,inheritedFrom:fork.file===p.file?null:fork.file,methodUnchanged:true,limits})
}
assert.equal(cases.length,36)
const report={revision,method:'Isolated maxLength only',checks:cases.reduce((n,p)=>n+p.limits.length,0),live:false,cases}
fs.writeFileSync('evidence/providers/limits.json',JSON.stringify(report,null,2)+'\n')
console.log(report.checks,'source-backed behaviors,',cases.length,'adapter entries. No live calls.')
