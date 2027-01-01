import test from 'node:test'
import {hitRiver,riverName} from '../src/panel.js'
import {points} from '../src/map.js'
import assert from 'node:assert/strict'
import {createMap,project,shift,routes,intersects} from '../src/map.js'
import {AtlasChannel} from '../channel.mjs'

test('W02 a drag interrupts a pending guide and preserves the new center',()=>{
  const m=createMap()
  const tx=m.stage({op:'guide',version:m.version,instance:m.instance})
  assert(m.advance(tx.owner))
  const pos=m.state.views.B.center
  m.begin('B')
  for(let i=0;i<6;i++)m.pan('B',20,0)
  assert(Math.abs(project(pos,m.state.views.B.center,m.state.scale)[0]+120)<.001)
  assert.equal(m.summary().here,'center')
  assert(!m.advance(tx.owner))
  assert(!tx.revert())
  assert.equal(m.state.focus,'B')
})
test('W04 equal ground scale and independent selection history',()=>{
  const m=createMap()
  m.resize('A',280,200);m.resize('B',700,200)
  m.zoom(1.5)
  const a=structuredClone(m.state.views.A)
  assert(m.select('B','P055'))
  assert.equal(m.state.views.B.previous,'P109')
  assert.deepEqual(m.state.views.A,a)
  for(const side of ['A','B']){
    const center=m.state.views[side].center
    const x=project(shift(center,1000,0,1),center,m.summary(side).scale)[0]
    assert(Math.abs(x*m.state.scale-1000)<.01)
  }
})
test('W05 outside coverage retains original point and returns',()=>{
  const m=createMap()
  m.resize('A',300,200)
  assert(m.summary().hasRiver)
  m.pan('A',30000,0)
  assert(!m.summary().hasRiver)
  assert(!m.summary().visible)
  assert(!m.act({op:'guide'}))
  m.select('A',m.summary().id)
  assert(m.summary().visible)
  assert(intersects([-1,2],[100,2],50,50))
  assert(!intersects([-1,51],[100,51],50,50))
})
test('W03 guide terminates at the correct end of each route',()=>{
  for(const [key,list] of routes){
    const m=createMap()
    m.select('A',list[0].id)
    assert(m.act({op:'guide'}))
    for(let i=0;i<10&&m.state.playing;i++)assert(m.advance(m.token))
    assert.equal(m.summary().id,list.at(-1).id,key)
    assert(!m.state.playing)
    assert(!m.act({op:'guide'}))
  }
})
test('W06 stale writes and rollback cannot overwrite a new exploration',()=>{
  const m=createMap(),cmd={op:'point',id:'P048',version:m.version,instance:m.instance}
  const tx=m.stage(cmd)
  assert(tx.revert())
  assert.equal(m.summary().id,'redwood')
  assert(!m.stage(cmd))
  m.act({op:'end'})
  assert.notEqual(m.instance,cmd.instance)
  assert(!m.stage({...cmd,version:m.version}))
})
async function harness(){
  const channel=new AtlasChannel({timeout:500,poll:100})
  const m=createMap()
  m.resize('A',300,170);m.resize('B',300,170)
  const send=(kind,more={})=>channel.exchange({kind,session:'s',owner:'o',lang:'zh',...more})
  const execute=args=>channel.execute('s',args)
  await send('join')
  const share=()=>send('permission',{grant:1,shared:true})
  async function run(args){
    const pending=execute(args)
    const {ticket}=await send('poll')
    assert(ticket)
    await send('take',{ticket})
    const {command}=await send('dispatch',{ticket})
    const stage=command.op==='open'?null:m.stage(command)
    const result=command.op==='open'?{ok:true,opened:true}:stage?
      {ok:true,...m.summary(),instance:m.instance,version:m.version,grant:1}:{ok:false,reason:m.rejection(command)}
    if(stage&&['fold','end'].includes(command.op))Object.assign(result,{instance:command.instance,revoked:2})
    await send('answer',{ticket,result})
    return pending
  }
  return {channel,send,execute,run,share,m}
}
test('L2 operation fields reject extras without consuming view or moving either map',async()=>{
  const {share,execute,run,m,send}=await harness()
  assert.equal((await execute({op:'guide',side:'A'})).error,'private')
  await share()
  const {view}=await run({op:'read'})
  const before=structuredClone(m.state),version=m.version
  for(const op of ['guide','stop','fold','home','end']){
    const result=await execute({op,view,id:'private-value',side:'B','private-key':true})
    assert.equal(result.error,'arguments')
    assert.deepEqual(result.allowed,['op','view'])
    assert.deepEqual(result.extra,['id','side','other'])
    assert(!JSON.stringify(result).includes('private-'))
  }
  for(const op of ['open','read'])assert.deepEqual((await execute({op,view})).extra,['view'])
  assert.deepEqual((await execute({op:'point'})).missing,['view','id'])
  assert.deepEqual((await execute({op:'point',view,id:'unknown',side:null})).invalid,['id','side'])
  assert.deepEqual((await execute({op:'guide'})).missing,['view'])
  assert.deepEqual((await execute({op:'stop',view:null})).invalid,['view'])
  assert.deepEqual((await execute({op:'bad'})).invalid,['op'])
  assert.deepEqual(m.state,before)
  assert.equal(m.version,version)
  const guide=await run({op:'guide',view,id:undefined,side:undefined})
  assert(guide.playing)
  assert.equal((await execute({op:'stop',view})).error,'stale')
  assert.deepEqual((await execute({op:'stop',view:guide.view,side:'A'})).extra,['side'])
  assert(m.state.playing)
  assert.equal((await run({op:'stop',view:guide.view})).playing,false)
  const pending=execute({op:'read'})
  assert.equal((await execute({op:'read'})).error,'pending')
  await send('leave')
  assert.equal((await pending).error,'unknown')
})
test('L2 left guide distinguishes destination, automatic arrival and coverage edge',async()=>{
  const {share,run,m}=await harness()
  await share()
  m.select('B','skunk')
  const right=structuredClone(m.state.views.B)
  const point=await run({op:'point',side:'A',id:'redwood',view:(await run({op:'read'})).view})
  let receipt=await run({op:'guide',view:point.view})
  for(const [remainingSteps,nextStop] of [[3,'redwood-45'],[2,'redwood-53'],[1,'redwood-60'],[0,null]]){
    assert.equal(receipt.side,'A')
    assert(!JSON.stringify(receipt).includes('skunk'))
    assert.deepEqual(receipt.routeProgress,{remainingSteps,nextStop,endpoint:'Pacific',atEnd:!remainingSteps})
    assert.equal(receipt.playing,!!remainingSteps)
    assert.deepEqual(m.state.views.B,right)
    if(nextStop){
      assert(m.advance(m.token))
      receipt=await run({op:'read'})
      assert.equal(receipt.id,nextStop)
    }
  }
  assert.equal(receipt.lastAction.action,'complete')
  assert.equal((await run({op:'guide',view:receipt.view})).error,'routeEnd')
  m.pan('A',30,0)
  const center=await run({op:'read'})
  assert.equal(center.routeProgress.atEnd,false)
  assert.equal((await run({op:'guide',view:center.view})).error,'noPoint')
  const edge=await run({op:'point',view:(await run({op:'read'})).view,id:'P115'})
  assert.deepEqual(edge.routeProgress,{remainingSteps:0,nextStop:null,endpoint:'coverageEdge',atEnd:true})
  assert.equal(edge.lastAction.action,'point')
  assert.deepEqual(m.state.views.B,right)
})
test('L2 open without consent never grants access',async()=>{
  const {run,execute}=await harness()
  assert.deepEqual(await run({op:'open'}),{ok:true,opened:true})
  assert.equal((await execute({op:'read'})).error,'private')
})
test('L2 read, move B, share only current evidence, reject stale and cross-session writes',async()=>{
  const {run,m,execute,channel,share}=await harness()
  await share()
  const initial=await run({op:'read'})
  assert.equal(initial.selectionEvidence.outlet,50000400115782)
  assert.equal(initial.id,'redwood')
  assert(!JSON.stringify(initial).includes('P109'))
  const next=await run({op:'point',side:'B',id:'P115',view:initial.view})
  assert.equal(next.previous,'P109')
  assert.equal(next.selectionEvidence.outlet,null)
  assert.equal(next.selectionEvidence.downstream,null)
  assert.equal((await execute({op:'home',view:initial.view})).error,'stale')
  assert.equal((await channel.execute('other',{op:'home',view:next.view})).error,'gone')
  m.pan('A',50,40)
  assert.equal((await run({op:'home',view:next.view})).error,'stale')
  assert.equal((await run({op:'read'})).here,'center')
})
test('L2 revoke pending move, reject late acknowledgement and old owner',async()=>{
  const {send,execute,run,share}=await harness()
  await share()
  const {view}=await run({op:'read'})
  const pending=execute({op:'guide',view})
  const {ticket}=await send('poll')
  await send('take',{ticket})
  await send('permission',{grant:2,shared:false})
  assert.equal((await pending).error,'stale')
  assert(!(await send('dispatch',{ticket})).ok)
  assert(!(await send('answer',{ticket,result:{ok:true}})).ok)
  await send('leave')
  assert((await send('join',{owner:'new'})).ok)
  assert((await send('permission',{grant:3,shared:true})).closed)
  assert.equal((await execute({op:'read'})).error,'private')
})
test('L2 fold requires a fresh permission on reopening',async()=>{
  const {share,run,execute}=await harness()
  await share()
  const {view}=await run({op:'read'})
  assert.equal((await run({op:'fold',view})).action,'fold')
  assert((await run({op:'open'})).opened)
  assert.equal((await execute({op:'read'})).error,'private')
})

test('W06 home restores the first Skunk guide snapshot until end',()=>{
  const m=createMap()
  m.select('B','skunk');m.zoom(.5)
  const start=structuredClone(m.state)
  assert(m.act({op:'guide'}))
  assert(m.advance(m.token))
  m.select('A','P015');m.zoom(2)
  assert(m.act({op:'guide'}))
  m.act({op:'home'})
  assert.deepEqual(m.state,start)
  m.act({op:'end'})
  m.act({op:'home'})
  assert.equal(m.summary().id,'redwood')
})
test('L2 stop survives automatic steps but rejects an earlier guide',async()=>{
  const {m,share,run}=await harness()
  await share()
  const point=await run({op:'point',view:(await run({op:'read'})).view,id:'skunk'})
  const guide=await run({op:'guide',view:point.view})
  assert(m.advance(m.token));assert(m.advance(m.token))
  const stopped=await run({op:'stop',view:guide.view})
  assert(stopped.ok&&!stopped.playing)
  const second=await run({op:'guide',view:stopped.view})
  assert(second.playing)
  m.stop();assert(m.act({op:'guide'}))
  assert.equal((await run({op:'stop',view:second.view})).error,'stale')
  assert(m.state.playing)
  const read=await run({op:'read'})
  assert(m.advance(m.token))
  assert.equal((await run({op:'home',view:read.view})).error,'stale')
})
test('W02 river segment midpoint snaps to a sample and misses stay empty',()=>{
  const [a,b]=routes.get('colorado'),view={id:a.id,center:a.xy}
  const [x,y]=project(b.xy,a.xy,100)
  assert(Math.hypot(x,y)>40)
  assert(['P015','P016'].includes(hitRiver(view,100,x/2,y/2)))
  assert.equal(hitRiver(view,100,x*.6,y*.6),'P016')
  assert.equal(hitRiver(view,100,100000,100000),undefined)
})
test('W03 Skunk route labels follow the current river through both confluences',()=>{
  const names=routes.get('skunk').map(q=>riverName(points.get(q.id)))
  assert.deepEqual([...new Set(names)],['Skunk Cabbage Creek','Prairie Creek','Redwood Creek'])
  assert.equal(names.at(-1),'Redwood Creek')
})

test('W02 live gesture survives fresh views, resize and stop until release',async()=>{
  const {run,m,share}=await harness()
  await share()
  const handle=m.begin('B')
  const held=await run({op:'read'})
  assert.equal(held.gesture,'press')
  assert.equal(held.lastManual.version,held.version)
  m.resize('B',500,300)
  m.pan('B',24,0,handle)
  for(const op of ['point','home','guide','fold','end']){
    const read=await run({op:'read'})
    assert.equal(read.gesture,'drag')
    assert.deepEqual(read.lastManual,{source:'user',action:'drag',version:read.version})
    assert.equal((await run({op,view:read.view,...(op==='point'?{id:'skunk',side:'A'}:{})})).error,'busy')
    assert.equal(m.gesture,handle)
  }
  const stop=await run({op:'stop',view:(await run({op:'read'})).view})
  assert.equal(stop.lastAction.source,'model')
  assert.equal(stop.gesture,'drag')
  m.pan('B',15,0,handle)
  const drag=await run({op:'read'})
  assert.equal(drag.selectionOffsetPx[0],-39)
  assert(m.finish(handle))
  assert.equal((await run({op:'home',view:drag.view})).error,'stale')
  const after=await run({op:'read'})
  assert.equal(after.gesture,null)
  assert(after.version>drag.version)
  const moved=await run({op:'point',view:after.view,id:'skunk'})
  assert.equal(moved.id,'skunk')
  assert.deepEqual(moved.lastManual,drag.lastManual)
  assert.equal(moved.lastAction.source,'model')
})
test('W02 user stop before first tick differs from automatic completion and model stop',async()=>{
  const {run,m,share}=await harness()
  await share()
  const read=()=>run({op:'read'})
  const guide=async()=>run({op:'guide',view:(await read()).view})
  assert((await guide()).playing)
  const old=m.token
  m.stop()
  const stopped=await read()
  assert.deepEqual(stopped.lastManual,{action:'stop',source:'user',version:stopped.version})
  assert.deepEqual(stopped.lastAction,stopped.lastManual)
  const resumed=await guide()
  assert(!m.advance(old))
  const model=await run({op:'stop',view:resumed.view})
  assert.deepEqual(model.lastAction,{action:'stop',source:'model',version:model.version})
  assert.deepEqual(model.lastManual,stopped.lastManual)
  assert((await guide()).playing)
  for(let n=0;n<10&&m.state.playing;n++)assert(m.advance(m.token))
  const done=await read()
  assert.deepEqual(done.lastAction,{action:'complete',source:'auto',version:done.version})
  assert.deepEqual(done.lastManual,stopped.lastManual)
  const tx=m.stage({op:'home',version:m.version,instance:m.instance})
  assert(tx.revert())
  assert.deepEqual((await read()).lastAction,done.lastAction)
  m.resetSharing()
  assert.equal((await read()).lastManual,null)
  m.zoom(2);m.act({op:'end'})
  assert.equal(m.summary().lastManual,null)
  assert.equal(m.summary().lastAction,null)
})
test('W02 channel rejects unbounded or misattributed manual facts',async()=>{
  const {m,share,send,execute,run}=await harness()
  await share()
  // Selecting the mouth directly must never be reported as a completed journey.
  for(const [source,action,offset] of [['auto','complete',0],['model','point',-1],['model','home',0]]){
    const {view}=await run({op:'read'})
    const pending=execute({op:'point',side:'A',id:'redwood-60',view})
    const {ticket}=await send('poll')
    await send('take',{ticket})
    const {command}=await send('dispatch',{ticket})
    const stage=m.stage(command)
    assert(stage)
    const lastAction={source,action,version:m.version+offset}
    await send('answer',{ticket,result:{ok:true,grant:1,instance:m.instance,version:m.version,...m.summary(),lastAction}})
    assert.equal((await pending).error,'unknown')
    assert(stage.revert())
  }
  const lastManual={source:'user',action:'stop',version:m.version}
  for(const bad of [{lastAction:{source:'auto',action:'complete',version:m.version}},
    {playing:true},{playing:true,id:'P115',lastAction:{source:'model',action:'guide',version:m.version}}]){
    const pending=execute({op:'read'})
    const {ticket}=await send('poll')
    await send('take',{ticket});await send('dispatch',{ticket})
    await send('answer',{ticket,result:{ok:true,grant:1,instance:m.instance,version:m.version,...m.summary(),...bad}})
    assert.equal((await pending).error,'unknown')
  }
  for(const lastAction of [null,{...lastManual,action:'drag'},...[m.version,m.version-1].map(version=>({source:'auto',action:'complete',version}))]){
    const pending=execute({op:'read'})
    const {ticket}=await send('poll')
    await send('take',{ticket});await send('dispatch',{ticket})
    await send('answer',{ticket,result:{ok:true,grant:1,instance:m.instance,version:m.version,...m.summary(),lastManual,lastAction}})
    assert.equal((await pending).error,'unknown')
  }
  for(const bad of [{source:'user',action:'stop',version:1,id:'P109'},{source:'auto',action:'complete',version:1},{source:'user',action:'stop',version:99}]){
    const pending=execute({op:'read'})
    const {ticket}=await send('poll')
    await send('take',{ticket});await send('dispatch',{ticket})
    await send('answer',{ticket,result:{ok:true,grant:1,instance:m.instance,version:m.version,...m.summary(),lastManual:bad}})
    assert.equal((await pending).error,'unknown')
  }
})

test('W02 concurrent manual controls keep the pointer and discard the old click',async()=>{
  const {run,m,share}=await harness()
  await share()
  for(const change of [()=>m.pan('A',35,0),()=>m.select('B','P015'),()=>m.zoom(1.5),()=>m.act({op:'home'})]){
    const handle=m.begin('A')
    change()
    const held=await run({op:'read'})
    assert.equal(held.gesture,'press')
    assert.equal(m.gesture,handle)
    assert(!m.act({op:'guide'}))
    assert.equal((await run({op:'end',view:held.view})).error,'busy')
    const id=m.summary('A').id
    assert(m.finish(handle,'skunk'))
    assert.equal(m.summary('A').id,id)
    const next=m.begin('B')
    assert(!m.finish(handle))
    assert.equal(m.gesture,next)
    assert(m.finish(next))
  }
})
test('W06 terminal receipts tolerate either revoke order and cannot replace a new grant',async()=>{
  for(const op of ['fold','end'])for(const order of ['permission','answer','newGrant','expired','missing','wrong']){
    const {send,execute,run,share,m,channel}=await harness()
    await share()
    const {view}=await run({op:'read'})
    const pending=execute({op,view})
    const {ticket}=await send('poll')
    await send('take',{ticket})
    const {command}=await send('dispatch',{ticket})
    if(order==='missing'||order==='wrong'){
      const result={ok:true,grant:1,instance:command.instance,version:m.version+1}
      if(order==='wrong')result.revoked=3
      await send('answer',{ticket,result})
      assert.equal((await pending).error,'unknown')
      continue
    }
    const tx=m.stage(command)
    assert(tx)
    assert(!tx.revert())
    const revoke=()=>send('permission',{ticket,grant:2,shared:false})
    const answer=()=>send('answer',{ticket,result:{ok:true,grant:1,revoked:2,instance:command.instance,version:m.version}})
    if(order==='expired'){
      channel.clock=()=>Date.now()+600
      assert(!(await answer()).confirmed)
      assert.equal((await pending).error,'unknown')
      assert.equal((await execute({op:'read'})).error,'private')
      continue
    }
    if(order!=='answer')assert((await revoke()).ok)
    if(order==='newGrant'){
      assert((await send('permission',{grant:3,shared:true})).ok)
      assert(!(await answer()).confirmed)
      assert.equal((await pending).error,'stale')
    }else{
      assert((await answer()).confirmed)
      assert.deepEqual(await pending,{ok:true,action:op})
      assert.equal((await execute({op:'read'})).error,'private')
      assert((await send('permission',{grant:3,shared:true})).ok)
    }
    assert(!(await revoke()).ok)
    assert(channel.sessions.get('s').shared)
    assert.equal((await execute({op:'home',view})).error,'stale')
  }
})
