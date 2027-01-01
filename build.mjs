import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
const hash=s=>createHash('sha256').update(s).digest('hex')
const read=p=>readFileSync(p,'utf8').replaceAll('\r\n','\n')
const source=hash(['wire.mjs','build.mjs',...readdirSync('src').sort().map(n=>'src/'+n)].map(read).join('\n'))
if(process.argv.includes('--check')){
  const stamp=JSON.parse(read('tests/regression/bundle.json'))
  if(stamp.source!==source||stamp.bundle!==hash(read('bundle.js')))throw Error('Rebuild the client')
}else{
  const require=createRequire(new URL('./.scratch/package.json',import.meta.url))
  const {build,version}=require('esbuild')
  if(version!=='0.25.12')throw Error('Expected esbuild 0.25.12')
  const {outputFiles}=await build({entryPoints:['src/client.js'],nodePaths:process.argv.slice(2),
    format:'iife',globalName:'WorldTogether',charset:'utf8',target:'es2022',
    platform:'browser',bundle:true,write:false,minify:true})
  const bundle="window.__ModuleLoader__.load({id:'dsh-world-together',factory(require){\n"+
    outputFiles[0].text+'\nreturn WorldTogether.start(require)\n}})\n'
  writeFileSync('bundle.js',bundle)
  writeFileSync('tests/regression/bundle.json',JSON.stringify({source,bundle:hash(bundle)},null,2)+'\n')
}
