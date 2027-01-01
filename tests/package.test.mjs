import test from 'node:test'
import {AtlasChannel} from '../channel.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {runInNewContext} from 'node:vm'
import {OrickData} from '../src/source.js'
import {river} from '../src/river.js'
import {dictionaries,languages} from '../src/locale.js'
const read=p=>readFileSync(p,'utf8')
const pkg=JSON.parse(read('package.json'))
test('L0 fixed licensed vectors and coordinate order',()=>{
  const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
  assert.equal(digest(OrickData),'2d67515d8844ae3ea30144c4e5fd88fc3e2698e6407a6a4ef9a3c6d934f969e6')
  assert.equal(digest(river),'33037c3a77d33269aa5fbea625e1e2400eac9a90a392b344fce885c71fc7ff20')
})
test('L0 locale keys, metadata, tool and fallback',()=>{
  assert.equal(dictionaries.en.title,'Explore Together')
  assert.deepEqual(languages,['zh','en','ja','es','fr','de','ru','pt'])
  for(const lang of languages){
    const d=dictionaries[lang],file=JSON.parse(read('locale/'+lang+'.json'))
    assert.deepEqual(Object.keys(d),Object.keys(dictionaries.en))
    for(const s of Object.values(d))assert(s?.trim()&&!/[{}]/.test(s))
    assert.deepEqual(file.meta,{title:d.title,description:d.intro})
    assert.equal(file.world_view.description,d.tool)
    for(const signature of ['open(op)','read(op)','point(op,view,id[,side])','guide(op,view)','stop(op,view)','home(op,view)','fold(op,view)','end(op,view)'])
      assert(d.tool.includes(signature))
  }
})
test('L0 release identity, workflow and documentation',()=>{
  assert.equal(pkg.name,'dsh-world-together')
  assert.equal(pkg.version,'0.1.2')
  assert.equal(pkg.engines.dsh,'0.4.0-rc.2')
  assert.equal(pkg.repository,'https://github.com/ChosenEcho/world-together')
  assert.equal(pkg.icon,'./icons/icon.png')
  assert.equal(readFileSync(pkg.icon).readUInt32BE(16),360)
  assert.match(read(pkg.dsh.bundle.patch),/name: dsh-world-together/)
  const flow=read('.github/workflows/test.yml')
  assert.match(flow,/push:\s+branches: \[main\]/)
  assert.match(flow,/name: L0-L2 regression and baseline comparison\s+run: npm run regression\s*$/m)
  assert(read('README.md').includes('https://github.com/ChosenEcho/try-together/blob/main/document/install-ai.md'))
  for(const name of ['README','PRD','architecture','sources','ui-design','testing','coverage']){
    for(const [,path] of read('docs/'+name+'.md').matchAll(/\]\(([^)]+)\)/g))if(!path.startsWith('https:'))read('docs/'+path)
  }
})
test('L2 packed resources, no install build or runtime dependencies',()=>{
  mkdirSync('.scratch',{recursive:true})
  const npm=process.env.npm_execpath
  const [file,...args]=npm?[process.execPath,npm]:[process.platform==='win32'?process.env.ProgramFiles+'/nodejs/node_modules/npm/bin/npm-cli.js':'npm']
  const pack=execFileSync(file.endsWith('.js')?process.execPath:file,[...(file.endsWith('.js')?[file]:args),'pack','--ignore-scripts','--json','--pack-destination','.scratch'],{encoding:'utf8'})
  const entries=JSON.parse(pack)[0].files.map(f=>f.path)
  for(const p of [...Object.values(pkg.exports),pkg.icon,pkg.dsh.bundle.patch,'./docs/third-party.md','./src/map.js','./src/network.js','./src/source.js','./src/river.js','./src/locale.js']){
    for(const lang of languages)assert(entries.includes(p.slice(2).replace('*',lang)),p)
  }
  assert(!entries.some(x=>/scratch|regression|node_modules|tests|\.tgz/.test(x)))
  assert(!pkg.dependencies&&!pkg.scripts.install&&!pkg.scripts.prepare)
})
test('L2 load compiled sidebar in a simulated DSH client',()=>{
  execFileSync(process.execPath,['build.mjs','--check'])
  let plugin,tab,slot,descriptor
  const loader={load({factory,id}){assert.equal(id,pkg.name);plugin=factory(()=>({createElement(){}}))}}
  runInNewContext(read('bundle.js'),{document:{addEventListener(){},removeEventListener(){}},window:{addEventListener(){},removeEventListener(){},__ModuleLoader__:loader},clearTimeout,setTimeout})
  const store={subscribe(){},getSnapshot(){}}
  plugin.apply({sidebarRight:{mounted:store},connection:{state:store},effect:fn=>fn(),
    locale:{...store,register(){},bind:()=>k=>dictionaries.zh[k]},
    sidebarRightTabs:{register(x){tab=x}},slots:{inject:(_,fn)=>fn(),register(x){slot=x}},
    remote:{$mount:async x=>{descriptor=x.descriptors[0]}},inject(){}})
  assert.equal(tab.title(),'一起看世界')
  assert.equal(slot.name,'sidebar.right.pane.tab')
  assert.equal(tab.id,slot.key)
  assert.equal(descriptor.namespace,'worldTogether')
  for(const codec of [descriptor.result,descriptor.parameters[0].codec]){
    assert.equal(codec.mode,'strict')
    const parser=codec.create()
    assert.equal(parser.parse('map'),'map')
    assert.throws(()=>parser.parse(42))
  }
})


test('L2 delayed mount, refresh, reconnect and session switching bind only the foreground session',async()=>{
  let plugin,session='one',connection='connected',mounted,connected,resolveMount
  const events={},calls=[],callbacks=[]
  const loader={load:({factory})=>plugin=factory(()=>({}))}
  runInNewContext(read('bundle.js'),{
    window:{__ModuleLoader__:loader,addEventListener:(name,fn)=>events[name]=fn,removeEventListener(){}},
    crypto,clearTimeout,setTimeout,document:{hidden:false,addEventListener(){},removeEventListener(){}}
  })
  const remote={
    $mount:()=>new Promise(resolve=>resolveMount=resolve),
    worldTogether:{exchange:async body=>{
      const msg=JSON.parse(body)
      calls.push(msg)
      if(msg.kind==='poll')return new Promise(()=>{})
      return {ok:true,value:'{"ok":true}'}
    }}
  }
  const effect=fn=>callbacks.push(fn())
  plugin.apply({sidebarRight:{mounted:{getSnapshot:()=>session,subscribe:fn=>{mounted=fn}}},
    connection:{state:{getSnapshot:()=>connection,subscribe:fn=>{connected=fn}}},
    effect,locale:{getSnapshot:()=>({active:'zh'}),subscribe(){},register(){},bind:()=>k=>k},
    sidebarRightTabs:{register(){}},slots:{inject:(_,fn)=>fn(),register(){}},
    remote,inject:(_,fn)=>fn({remote,effect})})
  const settle=()=>new Promise(r=>setImmediate(r))
  assert.equal(calls.length,0)
  resolveMount(()=>{})
  await settle()
  assert.deepEqual(calls.map(x=>x.kind),['join','poll'])
  session='two';mounted();await settle()
  assert.deepEqual(calls.slice(-3).map(x=>[x.kind,x.session]),[['leave','one'],['join','two'],['poll','two']])
  connection='disconnected';connected();await settle()
  assert.equal(calls.at(-1).kind,'leave')
  connection='connected';connected();await settle()
  assert.equal(calls.at(-1).kind,'poll')
  events.pagehide();events.pageshow();await settle()
  assert.deepEqual(calls.slice(-3).map(x=>x.kind),['leave','join','poll'])
  const owners=calls.filter(x=>x.kind==='join').map(x=>x.owner)
  assert.equal(new Set(owners).size,4)
  for(const fn of callbacks.reverse())if(typeof fn==='function')await fn()
})

test('L2 two pages release and rejoin the same session on visibility changes',async t=>{
  const channel=new AtlasChannel({poll:5000})
  t.after(()=>channel.close())
  function page(hidden){
    let plugin
    const events={},calls=[],callbacks=[]
    const document={hidden,addEventListener:(k,f)=>events[k]=f,removeEventListener:k=>delete events[k]}
    const loader={load:({factory})=>plugin=factory(()=>({}))}
    runInNewContext(read('bundle.js'),{
      window:{__ModuleLoader__:loader,addEventListener(){},removeEventListener(){}},
      document,crypto,clearTimeout,setTimeout
    })
    const remote={$mount:async()=>()=>{},worldTogether:{exchange:async body=>{
      const msg=JSON.parse(body)
      calls.push(msg.kind)
      return {ok:true,value:JSON.stringify(await channel.exchange(msg))}
    }}}
    const effect=fn=>callbacks.push(fn())
    const store=value=>({getSnapshot:()=>value,subscribe(){}})
    plugin.apply({sidebarRight:{mounted:store('s')},connection:{state:store('connected')},
      effect,locale:{...store({active:'zh'}),register(){},bind:()=>k=>k},
      sidebarRightTabs:{register(){}},slots:{inject:(_,fn)=>fn(),register(){}},
      remote,inject:(_,fn)=>fn({remote,effect})})
    t.after(async()=>{for(const fn of callbacks.reverse())if(typeof fn==='function')await fn()})
    return {calls,hide(value){document.hidden=value;events.visibilitychange()}}
  }
  const settle=()=>new Promise(r=>setImmediate(r))
  const a=page(false),b=page(true)
  await settle()
  assert.deepEqual(a.calls,['join','poll'])
  assert.deepEqual(b.calls,[])
  const first=channel.sessions.get('s').owner
  await channel.exchange({kind:'permission',session:'s',owner:first,grant:1,shared:true})
  a.hide(true);b.hide(false);await settle()
  assert.deepEqual(a.calls,['join','poll','leave'])
  assert.deepEqual(b.calls,['join','poll'])
  assert.notEqual(channel.sessions.get('s').owner,first)
  assert.equal((await channel.execute('s',{op:'read'})).error,'private')
  b.hide(true);a.hide(false);await settle()
  assert.deepEqual(a.calls,['join','poll','leave','join','poll'])
  assert.notEqual(channel.sessions.get('s').owner,first)
  assert.equal((await channel.execute('s',{op:'read'})).error,'private')
})
