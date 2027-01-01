import {randomUUID} from 'node:crypto'
import {points,routes,nextStop} from './src/map.js'
import {dictionaries} from './src/locale.js'

const err=error=>({ok:false,error})
const gone=()=>err('gone'),again=()=>err('stale'),unknown=()=>err('unknown')
const ref=id=>typeof id==='string'&&id.length>0&&id.length<192
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
const only=(data,allowed)=>obj(data)&&Object.keys(data).every(k=>allowed.includes(k))
const num=n=>Number.isSafeInteger(n)&&n>=0
const schema={open:['op'],read:['op'],point:['op','view','id','side'],guide:['op','view'],stop:['op','view'],fold:['op','view'],home:['op','view'],end:['op','view']}
function validate(input){
  const {op}=input
  if(typeof op!=='string'||!Object.hasOwn(schema,op))
    return {...err('arguments'),allowedOps:Object.keys(schema),[op===undefined?'missing':'invalid']:['op']}
  const allowed=schema[op]
  const missing=allowed.filter(k=>k!=='side'&&!Object.hasOwn(input,k))
  const extra=Object.keys(input).filter(k=>!allowed.includes(k)).map(k=>schema.point.includes(k)?k:'other')
  const invalid=[]
  if('view' in input&&!ref(input.view)&&allowed.includes('view'))invalid.push('view')
  if(op==='point'){
    if('id' in input&&!points.has(input.id))invalid.push('id')
    if('side' in input&&!['A','B'].includes(input.side))invalid.push('side')
  }
  if(missing.length||extra.length||invalid.length)
    return {...err('arguments'),op,allowed:[...allowed],missing,extra:[...new Set(extra)],invalid}
}
function progress(p,here){
  const next=nextStop(p)
  let remainingSteps=0
  for(let q=next;q;q=nextStop(points.get(q.id)))remainingSteps++
  return {nextStop:next?.id??null,remainingSteps,atEnd:here==='point'&&!next,
    endpoint:p.key==='colorado'?'coverageEdge':'Pacific'}
}
const actions={
  user:['press','drag','point','pan','zoom','home','stop','guide'],
  model:['point','guide','home','stop'],
  auto:['advance','complete']
}
function fact(value,version,manual=false){
  if(!only(value,['action','source','version']))return null
  const {source,action,version:at}=value
  if(typeof source!=='string'||!Object.hasOwn(actions,source)||!actions[source].includes(action)||
    !num(at)||at>version||manual&&(source!=='user'||action==='guide'))return null
  return {source,action,version:at}
}
function project(req,r){
  if(req.op==='open')return r.opened===true?{ok:true,opened:true}:null
  if(req.grant!==r.grant||!ref(r.instance)||!num(r.version))return null
  if(req.op!=='read'&&(req.instance!==r.instance||r.version<=req.version))return null
  if(req.op==='fold'||req.op==='end')return num(r.revoked)&&r.revoked===req.grant+1?{ok:true,action:req.op}:null
  const {side,id,previous,here,scale,playing,width,height,x,y,visible,hasRiver}=r
  if(!['A','B'].includes(side)||!points.has(id)||!(previous===null||points.has(previous))||
    !['point','center','none'].includes(here)||!num(scale)||scale<2||scale>500||
    ![width,height].every(n=>num(n)&&n>0&&n<=100000)||![x,y].every(Number.isSafeInteger)||
    ![playing,visible,hasRiver].every(v=>typeof v==='boolean'))return null
  if(req.op==='point'&&(id!==req.id||side!==req.side||playing||here!=='point'))return null
  if(req.op==='guide'&&!playing||req.op==='stop'&&playing)return null
  const p=points.get(id),list=routes.get(p.key)
  const routeProgress=progress(p,here)
  if(playing&&(here!=='point'||!routeProgress.nextStop))return null
  if(['guide','stop'].includes(req.op)&&req.side!==side)return null
  const {gesture,version}=r
  const lastManual=fact(r.lastManual,version,true),lastAction=fact(r.lastAction,version)
  if(![null,'press','drag'].includes(gesture)||gesture&&playing||
    r.lastManual!==null&&!lastManual||r.lastAction!==null&&!lastAction)return null
  if(req.op!=='read'&&(lastAction?.source!=='model'||lastAction.action!==req.op||lastAction.version!==version))return null
  if(lastAction?.action==='complete'&&!routeProgress.atEnd)return null
  if(playing&&!['guide','advance'].includes(lastAction?.action))return null
  if(lastManual&&(!lastAction||lastManual.version>lastAction.version))return null
  if(lastAction?.source==='user'&&lastAction.action!=='guide'){
    if(lastManual?.version!==lastAction.version||lastManual.action!==lastAction.action)return null
  }else if(lastManual&&lastManual.version===lastAction.version)return null
  return {ok:true,version,gesture,lastManual,lastAction,side,id,previous,here,metersPerPixel:scale,playing,routeProgress,width,height,
    selectionOffsetPx:[x,y],visible,hasRiver,selectionEvidence:{
      route:p.key,segment:p.segment,upstream:list[p.i-1]?.id??null,downstream:list[p.i+1]?.id??null,
      source:p.key==='colorado'?'Natural Earth 10m Colorado 163River part 2 / NPS':'USGS NHDPlus HR orick-2026-12-31',
      outlet:p.key==='colorado'?null:50000400115782,imagery:false,liveFlow:false}}
}

export class AtlasChannel {
  sessions=new Map()
  constructor({clock=Date.now,lease=18000,timeout=7200,poll=2300}={}){
    Object.assign(this,{clock,lease,timeout,poll})
  }
  remove(session,b){
    if(this.sessions.get(session)!==b)return
    this.sessions.delete(session)
    b.wait?.({closed:true})
    b.job?.finish(unknown())
    b.current=null
  }
  close(){for(const [sid,box] of this.sessions)this.remove(sid,box)}
  sweep(){for(const [sid,b] of this.sessions)if(this.clock()-b.last>=this.lease)this.remove(sid,b)}
  notify(b){
    if(!b.wait||b.job?.state!=='queued')return
    b.job.state='notice'
    b.wait({ticket:b.job.ticket})
  }
  async exchange(msg){
    this.sweep()
    const {session,owner,kind,ticket}=msg??{}
    if(!ref(session)||!ref(owner))return {closed:true}
    let b=this.sessions.get(session)
    if(kind==='join'){
      if(b&&b.owner!==owner)return {closed:true}
      if(!b)this.sessions.set(session,{owner,last:this.clock(),grant:0,shared:false,lang:msg.lang})
      return {ok:true}
    }
    if(!b||owner!==b.owner)return {closed:true}
    b.last=this.clock()
    if(Object.hasOwn(dictionaries,msg.lang))b.lang=msg.lang
    if(kind==='leave'){this.remove(session,b);return {closed:true}}
    // A terminal answer repeats the revoke so either delivery order closes access.
    const rGrant=msg.result?.grant
    const revoke=kind==='answer'&&num(rGrant)&&msg.result.revoked===rGrant+1
    if(kind==='permission'||revoke){
      const grant=revoke?msg.result.revoked:msg.grant,shared=revoke?false:msg.shared
      if(!num(grant)||typeof shared!=='boolean')return {ok:false}
      if(grant>b.grant){
        const pending=b.job
        const closing=!shared&&pending?.state==='sent'&&pending.ticket===ticket&&
          ['fold','end'].includes(pending.command.op)&&grant===pending.command.grant+1
        b.current=null
        b.grant=grant
        b.shared=shared
        if(!closing)pending?.finish(again())
        if(kind==='permission')return {ok:true}
      }else if(kind==='permission')return {ok:false}
    }
    if(kind==='poll'){
      if(b.wait)return {closed:true}
      return new Promise(done=>{
        const timer=setTimeout(()=>finish({idle:true}),this.poll)
        const finish=x=>{clearTimeout(timer);if(b.wait===finish)b.wait=null;done(x)}
        b.wait=finish
        this.notify(b)
      })
    }
    const j=b.job
    if(!j||j.ticket!==ticket||this.clock()>=j.end)return {ok:false}
    if(kind==='take'&&j.state==='notice'){
      j.state='preparing'
      return {ok:true,grant:b.grant,until:j.end}
    }
    if(kind==='decline'&&j.state==='preparing'){
      j.finish(again())
      return {ok:true}
    }
    if(kind==='dispatch'&&j.state==='preparing'){
      if((!b.shared&&j.command.op!=='open')||b.grant!==j.command.grant||j.signal?.aborted){
        j.finish(again())
        return {ok:false}
      }
      j.state='sent'
      j.until=Math.min(this.clock()+1400,j.end)
      return {ok:true,command:structuredClone(j.command),until:j.until}
    }
    if(kind!=='answer'||j.state!=='sent')return {ok:false}
    if(this.clock()>=j.until){j.finish(unknown());return {ok:false}}
    const r=msg.result
    if(r?.ok!==true){
      const reasons=['busy','private','stale']
      if(j.command.op==='guide')reasons.push('noPoint','routeEnd')
      j.finish(reasons.includes(r?.reason)?err(r.reason):unknown())
      return {ok:true}
    }
    const summary=project(j.command,r)
    if(!summary){j.finish(unknown());return {ok:false}}
    if(['open','end','fold'].includes(j.command.op)){
      b.current=null
      if(j.command.op!=='open')b.shared=false
      j.finish(summary)
      return {ok:true,confirmed:true}
    }
    const view=randomUUID()
    b.current={view,instance:r.instance,version:r.version,grant:r.grant,side:r.side}
    j.finish({...summary,view})
    return {ok:true,confirmed:true}
  }
  async execute(session,args,signal){
    const lang=this.sessions.get(session)?.lang
    const t=Object.hasOwn(dictionaries,lang)?dictionaries[lang]:dictionaries.en
    const r=await this.run(session,args,signal)
    if(!r.ok)return {...r,message:t[r.error]}
    if(r.selectionEvidence)r.limit=r.selectionEvidence.outlet?t.destination+' '+t.mouth:t.inferred+' / P115 '+t.edge
    return r
  }
  async run(session,args,signal){
    this.sweep()
    const b=this.sessions.get(session)
    if(!b)return gone()
    if(!b.shared&&args?.op!=='open')return err('private')
    if(signal?.aborted)return unknown()
    if(b.job)return err('pending')
    // Hosts may supply explicitly undefined optional fields.
    const input=Object.fromEntries(Object.entries(obj(args)?args:{}).filter(([,v])=>v!==undefined))
    const problem=validate(input)
    if(problem)return problem
    const {op}=input
    let command={op,grant:b.grant}
    if(op!=='read'&&op!=='open'){
      const previous=b.current
      if(!previous||input.view!==previous.view)return again()
      const {view,...stamp}=previous
      command={...stamp,op,...(op==='point'?{id:input.id,side:input.side??stamp.side}:{})}
    }
    b.current=null
    return new Promise(done=>{
      const ticket=randomUUID(),end=this.clock()+this.timeout
      const abort=()=>finish(unknown())
      const timer=setTimeout(abort,this.timeout)
      const finish=result=>{
        if(b.job?.ticket!==ticket)return
        clearTimeout(timer)
        signal?.removeEventListener('abort',abort)
        b.job=null
        done(result)
      }
      signal?.addEventListener('abort',abort,{once:true})
      b.job={ticket,command,signal,end,finish,state:'queued'}
      this.notify(b)
    })
  }
}
