import {remote} from '../wire.mjs'
import {createMap} from './map.js'
import {mountPanel} from './panel.js'
import {dictionaries} from './locale.js'

const key='dsh-world-together',kind='world-together'
export function start(require){
  const {createElement:h,useRef,useEffect}=require('react')
  return {inject:['connection','slots','sidebarRightTabs','sidebarRight','remote','locale'],apply(ctx){
    const bar=ctx.sidebarRight,connection=ctx.connection.state
    ctx.effect(()=>ctx.locale.register(key,dictionaries))
    const t=ctx.locale.bind(key),lang=()=>ctx.locale.getSnapshot().active
    const sessions=new Map()
    let disposed=false,active,api,unmount,retry,mountRetry,mountFailed=false
    function get(session){
      if(sessions.has(session))return sessions.get(session)
      const map=createMap()
      const c={session,map,t,lang,shared:false,grant:0,online:false,error:mountFailed?'gone':'',panels:new Set(),
        render(){for(const p of c.panels)p.render()},
        visible(){
          if(bar.mounted.getSnapshot()!==session||document.hidden)return false
          for(const {host} of c.panels){
            if(host.clientWidth>0&&host.clientHeight>0&&host.checkVisibility({visibilityProperty:true})&&
              !host.closest('[hidden],[inert],[aria-hidden="true"]'))return true
          }
          return false
        },
        permission(shared,ticket){
          c.grant++;c.shared=shared&&c.online&&c.visible();map.resetSharing()
          c.error='';c.render()
          if(c.online&&active?.c===c){
            const link=active
            const grant=c.grant
            void link.tell('permission',{grant,shared:c.shared,ticket}).catch(()=>{
              if(c.grant===grant)link.lost()
            })
          }
        },
        deactivate(ticket){
          for(const p of c.panels)p.cancel()
          c.permission(false,ticket)
        },
        hide(ticket){
          const tab=bar.active()
          c.deactivate(ticket)
          if(tab?.kind!==kind)return false
          const expanded=bar.isExpanded?.()
          bar.hide(tab.id)
          return bar.active()?.id!==tab.id||!c.visible()||(expanded===true&&!bar.isExpanded())
        },
        play(){
          const token=map.token
          function tick(){
            if(token!==map.token||!map.state.playing)return
            if(!c.visible()){c.permission(false);return}
            map.advance(token);c.render()
            if(map.state.playing)setTimeout(tick,1800)
          }
          setTimeout(tick,1800)
        }
      }
      sessions.set(session,c)
      return c
    }
    function Panel({sessionId}){
      const ref=useRef(null)
      useEffect(()=>{
        if(!sessionId)return
        const host=ref.current,c=get(sessionId)
        const p={...mountPanel(host,c),host}
        c.panels.add(p)
        sync()
        const changed=()=>{
          if((c.shared||c.map.state.playing||c.map.gesture)&&!c.visible())c.deactivate()
        }
        const attrs=new MutationObserver(changed),size=new ResizeObserver(changed)
        for(let n=host;n;n=n.parentElement)attrs.observe(n,{attributes:true,attributeFilter:['hidden','style','class','inert','aria-hidden']})
        size.observe(host)
        document.addEventListener('visibilitychange',changed)
        return ()=>{
          attrs.disconnect();size.disconnect();document.removeEventListener('visibilitychange',changed)
          c.panels.delete(p);p.dispose();changed()
        }
      },[sessionId])
      return h('div',{ref,style:{height:'100%',minWidth:0,overflow:'auto'}})
    }
    const icon=()=>h('svg',{width:21,height:21,viewBox:'0 0 24 24',stroke:'currentColor',strokeWidth:1.7,fill:'none'},
      h('circle',{cx:12,cy:12,r:9}),h('path',{d:'M3 12h18M12 3c-6 6-6 12 0 18 6-6 6-12 0-18'}))
    ctx.effect(()=>ctx.sidebarRightTabs.register({id:key,kind,title:()=>t('title'),keepMounted:true,
      guide:[{id:kind,order:33,title:()=>t('title'),description:()=>t('intro'),icon}]}))
    const name='sidebar.right.pane.tab'
    ctx.effect(()=>ctx.slots.inject(name,()=>ctx.slots.register({name,key},Panel)))
    function detach(){
      if(!active)return
      const {c,tell}=active
      active=null
      c.online=false;c.deactivate()
      void tell('leave').catch(()=>{})
    }
    function sync(){
      clearTimeout(retry)
      const session=bar.mounted.getSnapshot()
      for(const c of sessions.values()){
        if(c.map.gesture&&(document.hidden||session!==c.session))c.deactivate()
      }
      if(disposed||document.hidden||!api||!session||connection.getSnapshot()!=='connected'){detach();return}
      if(active?.c.session===session)return
      detach()
      const c=get(session),owner=crypto.randomUUID()
      const tell=async(kind,more={})=>{
        const res=await api.worldTogether.exchange(JSON.stringify({session,owner,kind,lang:lang(),...more}))
        if(!res.ok)throw Error('exchange')
        return JSON.parse(res.value)
      }
      const current=()=>active===link&&!disposed&&!document.hidden&&bar.mounted.getSnapshot()===session&&connection.getSnapshot()==='connected'
      function lost(){
        if(active!==link)return
        detach();c.error='unknown';c.render()
        retry=setTimeout(sync,1500)
      }
      const link=active={c,tell,lost}
      async function run(){
        const joined=await tell('join')
        if(!current()){if(joined.ok)await tell('leave');return}
        if(!joined.ok){
          active=null;c.error='gone';c.render()
          retry=setTimeout(sync,750)
          return
        }
        c.online=true;c.shared=false
        if(c.error==='gone')c.error=''
        c.render()
        while(current()){
          const notice=await tell('poll')
          if(!current())break
          if(notice.idle)continue
          const {ticket}=notice
          if(!ticket)throw Error('closed')
          const taken=await tell('take',{ticket})
          if(!current()||!taken.ok)continue
          const task=await tell('dispatch',{ticket})
          if(!current()||!task.ok||task.until<=Date.now())continue
          const cmd=task.command,map=c.map
          let result={ok:false,reason:'stale'},stage
          if(cmd.op==='open'){
            if(!document.hidden){
              bar.openTabIn(session,kind)
              for(let i=0;i<25&&current()&&!c.visible();i++)await new Promise(r=>setTimeout(r,32))
              if(current()&&c.visible())result={ok:true,opened:true}
            }
          }else if(c.shared&&cmd.grant===c.grant&&c.visible()){
            c.render()
            stage=map.stage(cmd)
            if(!stage)result.reason=map.rejection(cmd)
            else if(cmd.op==='fold'||cmd.op==='end'){
              // Commit locally before yielding. A late answer must never repeat or undo this action.
              stage=null
              let done
              if(cmd.op==='fold')done=c.hide(ticket)
              else{
                c.permission(false,ticket)
                done=map.instance!==cmd.instance
              }
              result={ok:done,instance:cmd.instance,version:map.version,grant:cmd.grant,revoked:c.grant}
            }else{
              c.render()
              result={ok:true,instance:map.instance,version:map.version,grant:c.grant,...map.summary()}
            }
          }
          if(!current())return
          const ack=await tell('answer',{ticket,result})
          if(!current()||!stage)continue
          if(!ack.confirmed){
            stage.revert();c.error='unknown';c.render()
          }else if(stage.owner===map.token){
            c.error=''
            if(cmd.op==='guide')c.play()
            c.render()
          }
        }
      }
      void run().catch(lost)
    }
    ctx.effect(()=>connection.subscribe(sync))
    ctx.effect(()=>bar.mounted.subscribe(sync))
    ctx.effect(()=>ctx.locale.subscribe(()=>{for(const c of sessions.values())c.render()}))
    ctx.effect(()=>{
      document.addEventListener('visibilitychange',sync)
      const hidePage=()=>{
        detach()
        for(const c of sessions.values())if(c.map.gesture)c.deactivate()
      }
      window.addEventListener('pagehide',hidePage)
      window.addEventListener('pageshow',sync)
      return ()=>{
        document.removeEventListener('visibilitychange',sync)
        window.removeEventListener('pagehide',hidePage)
        window.removeEventListener('pageshow',sync)
      }
    })
    ctx.effect(()=>async()=>{
      disposed=true;clearTimeout(retry);clearTimeout(mountRetry)
      detach();sessions.clear();await unmount?.()
    })
    async function connect(){
      try{
        unmount=await ctx.remote.$mount(remote)
        if(disposed){await unmount();return}
        mountFailed=false
        ctx.inject(['remote:worldTogether'],child=>{
          api=child.remote
          sync()
          child.effect(()=>()=>{if(api===child.remote){detach();api=undefined}})
        })
      }catch{
        if(disposed)return
        mountFailed=true
        for(const c of sessions.values()){c.error='gone';c.render()}
        mountRetry=setTimeout(connect,2000)
      }
    }
    void connect()
  }}
}
