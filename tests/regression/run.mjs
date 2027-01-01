import {run} from 'node:test'
import {basename} from 'node:path'
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const pkg=read('package.json')
const files=readdirSync('tests').filter(x=>x.endsWith('.test.mjs')).sort().map(x=>'tests/'+x)
const cases=[],steps={}
for await(const {type,data} of run({files,concurrency:1})){
  if(type!=='test:pass'&&type!=='test:fail')continue
  const file=basename(data.file),status=type==='test:pass'&&!data.skip&&!data.todo?'PASS':'FAIL'
  cases.push({file,name:data.name,status})
  steps[file]=(steps[file]??0)+Number(status==='FAIL')
  if(status==='FAIL')console.error(file,data.name,data.details?.error)
}
const baseline=read('tests/regression/baseline.json')
const expected=Object.entries(baseline.cases).flatMap(([file,names])=>names.map(n=>file+' / '+n))
const actual=cases.map(c=>c.file+' / '+c.name)
const delta={missing:expected.filter(n=>!actual.includes(n)),extra:actual.filter(n=>!expected.includes(n)),
  duplicates:actual.filter((n,i)=>actual.indexOf(n)!==i),duplicateBaseline:expected.filter((n,i)=>expected.indexOf(n)!==i)}
const ok=baseline.package===pkg.name&&actual.length>0&&Object.values(steps).every(n=>!n)&&Object.values(delta).every(v=>!v.length)
const report={package:pkg.name,version:pkg.version,platform:process.platform,node:process.version,status:ok?'PASS':'FAIL',steps,delta,cases}
mkdirSync('.regression',{recursive:true})
writeFileSync('.regression/report.json',JSON.stringify(report,null,2)+'\n')
console.log(report.status,pkg.name,pkg.version,process.version,process.platform,cases.length,'cases',steps,delta)
if(!ok)process.exitCode=1
