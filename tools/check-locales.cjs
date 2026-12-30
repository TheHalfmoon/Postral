'use strict'
const ts=require('typescript')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const text=fs.readFileSync('prototype/studio.ts','utf8')
const source=ts.createSourceFile('studio.ts',text,ts.ScriptTarget.Latest,true)
let pairs=0
function walk(n){
 if(ts.isCallExpression(n)&&n.expression.getText(source)==='t'){
  assert.equal(n.arguments.length,2)
  const [en,ar]=n.arguments.map(x=>x.getText(source))
  assert.notEqual(en,ar)
  assert.ok(/\p{Script=Arabic}/u.test(ar)||ar==="'English'",ar)
  pairs++
 }
 ts.forEachChild(n,walk)
}
walk(source)
assert.ok(pairs>0)
for(const s of ['claimed','uncertain','draft','approved','canceled','scheduled','missed','simulated'])assert.ok(text.includes(s+':t('))
const base='libraries/react-shared-libraries/src/translation/locales'
const keys=locale=>Object.keys(JSON.parse(fs.readFileSync(base+'/'+locale+'/translation.json'))).sort()
assert.deepEqual(keys('en'),keys('ar'))
const result={studioPairs:pairs,localizedStates:8,referenceLocaleDirectories:fs.readdirSync(base).length,matchingEnglishArabicKeys:keys('en').length,humanReview:false}
fs.mkdirSync('evidence/P18',{recursive:true})
fs.writeFileSync('evidence/P18/keys.json',JSON.stringify(result,null,2))
console.log(result)
