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
      {ok:true,...m.summary(),instance:m.instance,version:m.version,grant:1}:{ok:false,reason:'stale'}
    await send('answer',{ticket,result})
    return pending
  }
  return {channel,send,execute,run,share,m}
}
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
