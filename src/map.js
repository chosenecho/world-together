import {OrickNetwork} from './network.js'
import {OrickData} from './source.js'
import {river} from './river.js'

const east = lat => 111320 * Math.cos(lat * Math.PI / 180)
export const project = ([x,y],[u,v],m) => [(x-u)*east(v)/m,(v-y)*111000/m]
export const shift = ([u,v],dx,dy,m) => [u+dx*m/east(v),v-dy*m/111000]
export const routes = new Map()
export const points = new Map()
const stops = [0,22,44,55,76,94,100]
function add(key, list){
  routes.set(key,list)
  list.forEach((p,i)=>points.set(p.id,{...p,i,key}))
}
add('colorado',river.map((xy,i)=>({xy,id:'P'+String(i+15).padStart(3,'0'),segment:'163River'})))
for(const key of ['redwood','prairie','skunk']){
  const result=OrickNetwork.trace(OrickData,key)
  if(!result.ok)continue
  const list=[]
  result.segments.forEach(({id,path},n)=>{
    path.forEach((xy,j)=>{
      if(n && !j){list.at(-1).segment=id;return}
      list.push({xy,id:list.length?key+'-'+list.length:key,segment:id})
    })
  })
  add(key,list)
}
export const places=[...routes.keys()].filter(x=>x!=='colorado').concat(stops.map(i=>routes.get('colorado')[i].id))
export function nextStop(p){
  const list=routes.get(p.key)
  if(p.key==='colorado')return list[stops.find(i=>i>p.i)]
  return list.slice(p.i+1).find(q=>q.segment!==p.segment)??(p.i<list.length-1?list.at(-1):undefined)
}
export function intersects([x,y],[u,v],w,h){
  let a=0,b=1
  for(const [p,d,m] of [[x,u-x,w],[y,v-y,h]]){
    if(!d){if(p<0||p>m)return false;continue}
    const t=-p/d,r=(m-p)/d
    a=Math.max(a,Math.min(t,r)); b=Math.min(b,Math.max(t,r))
  }
  return a<=b
}
function makeView(id){return {id,previous:null,center:points.get(id).xy,here:'point'}}
export function createMap(){
  const initial=()=>({focus:'A',scale:25,playing:false,views:{A:makeView(places[0]),B:makeView('P109')}})
  let origin,guideVersion, state=initial(),version=0,token=0,instance=crypto.randomUUID(),sizes={}
  let gesture=null,lastManual=null,lastAction=null
  function record(action,source='user'){
    lastAction={action,source,version}
    if(source==='user'&&action!=='guide')lastManual=lastAction
  }
  function interrupt(){token++;version++;state.playing=false}
  function resetSharing(){
    interrupt()
    lastManual=lastAction=null
  }
  function finish(handle,id){
    if(!gesture||gesture!==handle)return false
    gesture=null
    if(id&&!handle.changed)return select(handle.side,id)
    version++
    return true
  }
  function stop(){interrupt();record('stop')}
  function select(side,id,source){
    if(!points.has(id)||!['A','B'].includes(side))return false
    if(gesture)gesture.changed=true
    interrupt();record('point',source)
    const old=state.views[side]
    state.views[side]={...makeView(id),previous:id===old.id?old.previous:old.id}
    state.focus=side
    return true
  }
  function pan(side,x,y,handle){
    if(handle&&handle!==gesture)return
    if(handle)gesture.kind='drag'
    else if(gesture)gesture.changed=true
    interrupt();record(handle?'drag':'pan');state.focus=side
    const v=state.views[side],p=points.get(v.id)
    const [lon,lat]=shift(v.center,x,y,state.scale)
    v.center=[Math.max(p.xy[0]-2,Math.min(p.xy[0]+2,lon)),Math.max(p.xy[1]-2,Math.min(p.xy[1]+2,lat))]
    v.here='center'
  }
  function summary(side=state.focus){
    const v=state.views[side],p=points.get(v.id),list=routes.get(p.key)
    const [width,height]=sizes[side]??[0,0]
    const [x,y]=project(p.xy,v.center,state.scale)
    const xy=list.map(q=>{const [a,b]=project(q.xy,v.center,state.scale);return [a+width/2,b+height/2]})
    return {gesture:gesture?.kind??null,lastManual,lastAction,side,id:v.id,previous:v.previous,here:v.here,scale:state.scale,playing:state.playing,
      width,height,x:Math.round(x),y:Math.round(y),visible:Math.abs(x)<=width/2&&Math.abs(y)<=height/2,
      hasRiver:xy.some((q,i)=>i&&intersects(xy[i-1],q,width,height))}
  }
  function act({op,id,side=state.focus},source='user'){
    if(op==='read')return true
    if(gesture&&(op==='guide'||source==='model'&&op!=='stop'))return false
    if(op==='point')return select(side,id,source)
    if(op==='guide'){
      const v=state.views[state.focus]
      if(v.here!=='point'||!nextStop(points.get(v.id)))return false
      interrupt()
      origin??=structuredClone(state)
      guideVersion=version
      state.playing=true
    }else if(op==='home'){interrupt();state=origin?structuredClone(origin):initial()}
    else if(op==='end'){resetSharing();origin=undefined;state=initial();instance=crypto.randomUUID()}
    else if(op==='stop'||op==='fold')interrupt()
    else return false
    if(op==='end'||op==='fold')gesture=null
    if(gesture&&op==='home')gesture.changed=true
    if(op!=='end')record(op,source)
    return true
  }
  return {
    get state(){return state},get version(){return version},get instance(){return instance},get token(){return token},
    summary,select,pan,act,stop,finish,resetSharing,get gesture(){return gesture},
    resize(side,w,h){if(sizes[side]?.join()!==[w,h].join()){sizes[side]=[w,h];version++;if(state.playing)guideVersion=version}},
    zoom(f){if(gesture)gesture.changed=true;interrupt();record('zoom');state.scale=Math.min(500,Math.max(2,Math.round(state.scale*f)))},
    begin(side){
      if(gesture)return null
      interrupt();record('press')
      state.focus=side;state.views[side].here='none'
      return gesture={side,kind:'press'}
    },
    advance(owner){
      if(!state.playing||owner!==token)return false
      const side=state.focus,v=state.views[side],next=nextStop(points.get(v.id))
      if(!next){interrupt();record('complete','auto');return false}
      v.previous=v.id;v.id=next.id;v.center=next.xy;version++
      state.playing=!!nextStop(points.get(v.id))
      record(state.playing?'advance':'complete','auto')
      return true
    },
    rejection(cmd){
      if(cmd.instance!==instance||cmd.version!==version)return 'stale'
      if(gesture)return 'busy'
      if(cmd.op==='guide')return state.views[state.focus].here==='point'?'routeEnd':'noPoint'
      return 'stale'
    },
    stage(cmd){
      const sameGuide=cmd.op==='stop'&&state.playing&&Number.isSafeInteger(cmd.version)&&
        cmd.version>=guideVersion&&cmd.version<version
      if(cmd.op!=='read'&&(cmd.instance!==instance||(cmd.version!==version&&!sameGuide)))return null
      const before=structuredClone(state),original=instance,oldOrigin=origin
      const manual=lastManual,action=lastAction
      if(!act(cmd,'model'))return null
      const owner=token
      return {owner,revert(){
        if(owner!==token||['read','fold','end'].includes(cmd.op))return false
        state=before;origin=oldOrigin;instance=original;interrupt()
        lastManual=manual;lastAction=action;return true
      }}
    }
  }
}
