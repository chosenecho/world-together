import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {AtlasChannel} from '../channel.mjs'

// Run separately with an isolated Chromium profile and a supplied Playwright installation.
const {chromium}=createRequire(import.meta.url)(process.argv[2]||'playwright-core')
const browser=await chromium.launch({executablePath:process.argv[3]})
const channel=new AtlasChannel({timeout:2500})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  let pause
  function hold(kind,after=false){
    const arrived=Promise.withResolvers(),release=Promise.withResolvers()
    pause={kind,after,arrived,release}
    return {waiting:arrived.promise,resume:release.resolve}
  }
  await page.exposeFunction('exchange',async body=>{
    const msg=JSON.parse(body)
    const gate=pause?.kind===msg.kind?pause:null
    if(gate){
      pause=null
      gate.arrived.resolve(msg)
      if(!gate.after)await gate.release.promise
    }
    const value=await channel.exchange(msg)
    if(gate?.after)await gate.release.promise
    return {ok:true,value:JSON.stringify(value)}
  })
  page.setDefaultTimeout(4000)
  await page.route('https://panel.test/**',route=>route.fulfill({contentType:'text/html',body:'<div id="host" style="height:680px"></div>'}))
  await page.goto('https://panel.test/')
  await page.evaluate(()=>{
    window.__ModuleLoader__={load({factory}){
      let mount,Panel,changed,session='s'
      const plugin=factory(()=>({useRef:()=>({current:host}),useEffect:f=>mount=f,createElement(){}}))
      const store=value=>({getSnapshot:()=>value,subscribe(){}})
      const remote={$mount:async()=>()=>{},worldTogether:{exchange}}
      const effect=f=>f()
      plugin.apply({effect,remote,inject:(_,f)=>f({effect,remote}),
        sidebarRight:{mounted:{getSnapshot:()=>session,subscribe:f=>changed=f},
          active:()=>({kind:'world-together',id:'map'}),isExpanded:()=>!host.hidden,
          hide(id){if(id==='map'&&!window.ignoreHide)host.hidden=true},openTabIn(){host.hidden=false}},
        connection:{state:store('connected')},sidebarRightTabs:{register(){}},
        slots:{inject:(_,f)=>f(),register:(_,f)=>Panel=f},
        locale:{...store({active:'zh'}),register(){},bind:()=>k=>k}})
      Panel({sessionId:session})
      window.disposePanel=mount()
      window.switchTo=id=>{session=id;changed()}
    }}
  })
  await page.addScriptTag({path:'bundle.js'})
  assert.deepEqual(errors,[])
  const canvas=page.locator('canvas').first(),share=page.locator('input')
  const call=args=>channel.execute('s',args)
  const read=()=>call({op:'read'})
  const grant=async()=>{
    await page.waitForFunction(()=>!document.querySelector('#host').shadowRoot.querySelector('input').disabled)
    await share.press('Space')
    await page.waitForFunction(()=>document.querySelector('#host').shadowRoot.querySelector('input').checked)
    for(let n=0;n<100&&!channel.sessions.get('s')?.shared;n++)await new Promise(r=>setTimeout(r,10))
    assert(channel.sessions.get('s').shared)
  }
  await grant()
  await page.locator('[data-k=guide]').click()
  await page.locator('[data-k=stop]').click()
  assert.equal((await read()).lastManual.action,'stop')
  await canvas.click()
  const clicked=await read()
  assert.equal(clicked.lastManual.action,'point')
  assert.equal(clicked.gesture,null)
  const rect=await canvas.boundingBox()
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2
  const down=async()=>{await page.mouse.move(x,y);await page.mouse.down()}
  await down()
  assert.equal((await read()).gesture,'press')
  await page.keyboard.press('ArrowRight')
  const keyed=await read()
  assert.equal(keyed.gesture,'press')
  assert.equal(keyed.lastManual.action,'pan')
  assert.equal((await call({op:'point',id:'skunk',view:keyed.view})).error,'busy')
  await page.keyboard.press('Home')
  assert.equal((await read()).gesture,'press')
  assert(await page.locator('[data-k=guide]').isDisabled())
  await page.mouse.move(x+22,y)
  for(const op of ['point','guide','fold','end','home']){
    const r=await read()
    assert.equal(r.gesture,'drag')
    const result=await call({op,view:r.view,...(op==='point'?{id:'skunk'}:{})})
    assert.equal(result.error,'busy')
    assert(result.message)
  }
  assert.equal((await call({op:'stop',view:(await read()).view})).gesture,'drag')
  await canvas.dispatchEvent('pointercancel',{pointerId:17})
  await page.mouse.move(x+50,y)
  const drag=await read()
  assert.equal(drag.selectionOffsetPx[0],50)
  await page.mouse.up()
  assert.equal((await call({op:'home',view:drag.view})).error,'stale')
  const released=await read()
  assert.equal(released.gesture,null)
  assert.equal((await call({op:'point',id:'skunk',view:released.view})).id,'skunk')
  // Hold the answer before delivery through the real job timeout.
  const oldView=(await read()).view
  const timeout=hold('answer')
  const ended=call({op:'end',view:oldView})
  await timeout.waiting
  assert(!await share.isChecked())
  await down()
  assert.equal((await ended).error,'unknown')
  assert.equal((await read()).error,'private')
  timeout.resume()
  await grant()
  const fresh=await read()
  assert.equal(fresh.id,'redwood')
  assert.equal(fresh.gesture,'press')
  assert.equal(fresh.lastManual,null)
  await page.mouse.up()
  for(const op of ['fold','end']){
    const view=(await read()).view
    const ack=hold('answer',true)
    assert.deepEqual(await call({op,view}),{ok:true,action:op})
    assert(!await share.isChecked())
    assert.equal(await page.evaluate(()=>host.hidden),op==='fold')
    assert.equal((await read()).error,'private')
    await page.evaluate(()=>host.hidden=false)
    await grant()
    await down()
    ack.resume()
    assert.equal((await read()).gesture,'press')
    assert(await share.isChecked())
    await page.mouse.up()
  }
  // Take over after local completion but before the server even receives the answer.
  for(const op of ['fold','end']){
    const {view}=await read()
    const gate=hold('answer')
    const pending=call({op,view})
    await gate.waiting
    assert(!await share.isChecked())
    assert.equal(await page.evaluate(()=>host.hidden),op==='fold')
    await page.evaluate(()=>host.hidden=false)
    await down()
    gate.resume()
    assert.deepEqual(await pending,{ok:true,action:op})
    assert.equal((await read()).error,'private')
    await grant()
    assert.equal((await read()).gesture,'press')
    await page.mouse.up()
  }
  // Answer overtakes permission. A delayed revoke cannot cancel a newer grant.
  const before=await read()
  const revoke=hold('permission')
  assert.equal((await call({op:'fold',view:before.view})).action,'fold')
  await revoke.waiting
  assert.equal((await read()).error,'private')
  assert((await call({op:'open'})).opened)
  await grant()
  revoke.resume()
  assert((await read()).ok)
  await page.evaluate(()=>window.ignoreHide=true)
  assert.equal((await call({op:'fold',view:(await read()).view})).error,'unknown')
  assert(!await share.isChecked())
  await grant()
  assert((await call({op:'home',view:(await read()).view})).ok)
  for(const event of ['pointercancel','loss','hidden','session','dispose']){
    await down()
    await page.mouse.move(x+10,y)
    assert.equal((await read()).gesture,'drag')
    if(event==='pointercancel')await canvas.dispatchEvent(event,{pointerId:1})
    if(event==='loss')await canvas.evaluate(c=>c.releasePointerCapture(1))
    if(event==='hidden')await page.evaluate(()=>host.hidden=true)
    if(event==='session')await page.evaluate(()=>switchTo('other'))
    if(event==='dispose')await page.evaluate(()=>disposePanel())
    await page.mouse.move(x+60,y)
    if(event==='hidden'||event==='session'){
      if(event==='hidden')await page.evaluate(()=>host.hidden=false)
      else await page.evaluate(()=>switchTo('s'))
      await grant()
    }
    if(event!=='dispose'){
      const r=await read()
      assert.equal(r.gesture,null,event)
      assert.equal(r.selectionOffsetPx[0],10,event)
      if(['hidden','session'].includes(event))assert.equal(r.lastManual,null)
      assert((await call({op:'home',view:r.view})).ok)
    }else assert.equal((await read()).error,'private')
    await page.mouse.up()
  }
  assert.deepEqual(errors,[])
  console.log('PASS compiled panel',browser.version())
}finally{
  await browser.close()
  channel.close()
}
