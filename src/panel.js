import {routes,points,places,project,nextStop} from './map.js'
import {OrickData} from './source.js'

const style=`
:host{display:block;height:100%;overflow:auto;container-type:inline-size;font:14px/1.45 system-ui;color:inherit}
*{box-sizing:border-box}
main{padding:10px;overflow-wrap:anywhere}
nav,section,header{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
header{padding:0 2px 9px}
small,summary{font-size:12px;opacity:.85}
label,summary,button,select{cursor:pointer}
input{accent-color:#128276;vertical-align:middle}
button,select{font:inherit;color:inherit;background:transparent;border:1px solid color-mix(in srgb,currentColor 24%,transparent);border-radius:7px;padding:5px 8px;max-width:100%}
option{background:Canvas;color:CanvasText}
button:hover{background:color-mix(in srgb,currentColor 9%,transparent)}
button:disabled{opacity:.42;cursor:default}
button[data-k=guide]{background:#12665d;color:white}
article{display:grid;gap:12px;grid-template-columns:minmax(0,1fr);margin:12px 0}
figure{margin:0;min-width:0}
canvas{display:block;width:100%;height:clamp(175px,29vh,340px);border-radius:8px;touch-action:none;cursor:crosshair;margin:7px 0}
figure.active canvas{outline:2px solid #1b9d8b;outline-offset:1px}
select{flex:1;min-width:0;width:100%}
section button{font-size:12px}
output{font-size:13px}
footer{margin:8px 0;font-size:12px}
@container(min-width:640px){article{grid-template-columns:repeat(2,minmax(0,1fr))}canvas{height:clamp(260px,55vh,700px)}}
`
const names=new Map(OrickData.water.map(r=>[r.nhdplusid,r.gnis_name]))
export const riverName=p=>p.key==='colorado'?'Colorado':names.get(p.segment)

export function hitRiver(view,scale,x,y){
  let best=20,id,prev
  for(const q of routes.get(points.get(view.id).key)){
    const [u,v]=project(q.xy,view.center,scale)
    if(prev){
      const dx=u-prev.u,dy=v-prev.v
      const t=Math.max(0,Math.min(1,((x-prev.u)*dx+(y-prev.v)*dy)/(dx*dx+dy*dy||1)))
      const dist=Math.hypot(x-prev.u-t*dx,y-prev.v-t*dy)
      if(dist<best){best=dist;id=t<=.5?prev.id:q.id}
    }
    prev={u,v,id:q.id}
  }
  return id
}
function draw(canvas,map,side,t,lang){
  const {scale,views}=map.state,v=views[side],p=points.get(v.id)
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  map.resize(side,w,h)
  const d=Math.min(3,window.devicePixelRatio||1)
  canvas.width=w*d;canvas.height=h*d
  const c=canvas.getContext('2d')
  c.scale(d,d)
  const xy=q=>{const [x,y]=project(q,v.center,scale);return [x+w/2,y+h/2]}
  function line(path,color,width,dash=[]){
    c.beginPath()
    for(const q of path)c.lineTo(...xy(q))
    c.lineJoin='round';c.lineCap='round';c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([])
  }
  c.fillStyle='#eef1e4';c.fillRect(0,0,w,h)
  const [gx,gy]=xy(p.xy)
  c.fillStyle='#dce4d6'
  for(let x=gx%42;x<w;x+=42)c.fillRect(x,0,1,h)
  for(let y=gy%42;y<h;y+=42)c.fillRect(0,y,w,1)
  if(p.key!=='colorado'){
    for(const road of OrickData.roads)line(road.path,'#c6ab85',2)
    for(const r of OrickData.water)line(r.path,r.ftype===566?'#367887':'#93bcc5',r.ftype===566?3:1.6)
  }
  const path=routes.get(p.key).map(q=>q.xy)
  line(path,'#ffffff',6);line(path,'#126889',3.5)
  let dist=0
  for(let i=1;i<path.length;i++){
    const [a,b]=xy(path[i-1]),[x,y]=xy(path[i])
    const len=Math.hypot(x-a,y-b)
    for(let s=80-dist;s<len;s+=80){
      c.save();c.translate(a+(x-a)*s/len,b+(y-b)*s/len);c.rotate(Math.atan2(y-b,x-a))
      c.beginPath();c.moveTo(-4,-5);c.lineTo(5,0);c.lineTo(-4,5);c.fillStyle='#074866';c.fill();c.restore()
    }
    dist=(dist+len)%80
  }
  c.beginPath();c.arc(gx,gy,6,0,Math.PI*2);c.fillStyle='#bf4829';c.fill();c.strokeStyle='white';c.lineWidth=2;c.stroke()
  const m=[100,200,500,1000,2000,5000,10000,20000,50000].filter(n=>n/scale<=w*.38).at(-1)??50
  const label=new Intl.NumberFormat(lang,{style:'unit',unit:m>=1000?'kilometer':'meter'}).format(m>=1000?m/1000:m)
  c.fillStyle='#ffffffec';c.fillRect(6,h-40,Math.max(m/scale+14,75),34)
  c.fillStyle='#163b44';c.font='bold 12px system-ui';c.fillText(label,13,h-20);c.fillRect(13,h-14,m/scale,2)
  c.fillText(riverName(p),10,20)
  c.fillText('N ↑',w-32,20)
  if(!map.summary(side).hasRiver){c.textAlign='center';c.fillText(t('empty'),w/2,h/2,w-15)}
}
export function mountPanel(host,controller){
  const root=host.shadowRoot??host.attachShadow({mode:'open'})
  const {map,t,lang}=controller
  root.innerHTML='<style>'+style+'</style><main><header><label><input type="checkbox"><b data-k="share"></b></label><small data-k="privacy"></small></header><nav></nav><output role="status"></output><article></article><small data-k="move"></small><footer></footer></main>'
  const el=q=>root.querySelector(q),share=el('input'),status=el('output')
  const figures={}
  let disposed=false
  function button(parent,key,fn){
    const b=document.createElement('button')
    if(key==='+'||key==='−')b.textContent=key
    else b.dataset.k=key
    b.onclick=()=>{fn();render()}
    parent.append(b);return b
  }
  share.onchange=()=>controller.permission(share.checked)
  const nav=el('nav')
  const guide=button(nav,'guide',()=>{if(map.act({op:'guide'}))controller.play()})
  const stop=button(nav,'stop',()=>map.stop())
  button(nav,'−',()=>map.zoom(1.5));button(nav,'+',()=>map.zoom(.67))
  button(nav,'home',()=>map.act({op:'home'}))
  button(nav,'fold',()=>controller.hide())
  button(nav,'end',()=>{map.act({op:'end'});controller.permission(false)})
  for(const side of ['A','B']){
    const f=document.createElement('figure')
    f.innerHTML='<section><b>'+side+'</b><select></select></section><canvas tabindex="0"></canvas><section></section><details><summary data-k="source"></summary><small></small></details>'
    el('article').append(f)
    const select=f.querySelector('select'),canvas=f.querySelector('canvas'),row=f.querySelectorAll('section')[1]
    const view=()=>map.state.views[side]
    const prev=button(row,'previous',()=>map.select(side,view().previous))
    button(row,'center',()=>map.select(side,view().id))
    const current=document.createElement('small');row.append(current)
    figures[side]={f,select,canvas,prev,current}
    select.onchange=()=>{map.select(side,select.value);render()}
    canvas.onkeydown=e=>{
      const dirs={ArrowLeft:[-35,0],ArrowRight:[35,0],ArrowUp:[0,-35],ArrowDown:[0,35]}
      if(e.key==='Home')map.select(side,view().id)
      else if(Object.hasOwn(dirs,e.key))map.pan(side,...dirs[e.key])
      else return
      e.preventDefault();render()
    }
    let drag
    canvas.onpointerdown=e=>{
      if(disposed||e.button!==0||map.gesture||!controller.visible())return
      canvas.setPointerCapture(e.pointerId)
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,handle:map.begin(side)}
      render()
    }
    const valid=e=>drag&&e.pointerId===drag.id&&drag.handle===map.gesture
    canvas.onpointermove=e=>{
      if(!valid(e))return
      const dx=drag.x-e.clientX,dy=drag.y-e.clientY
      if(!drag.moved&&Math.hypot(dx,dy)<4)return
      map.pan(side,dx,dy,drag.handle)
      Object.assign(drag,{x:e.clientX,y:e.clientY,moved:true});render()
    }
    figures[side].cancel=()=>{
      if(drag)map.finish(drag.handle)
      drag=null
    }
    canvas.onpointercancel=canvas.onlostpointercapture=e=>{
      if(valid(e)){figures[side].cancel();render()}
    }
    canvas.onpointerup=e=>{
      if(!valid(e))return
      const rect=canvas.getBoundingClientRect()
      const id=!drag.moved&&hitRiver(view(),map.state.scale,e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2)
      map.finish(drag.handle,id)
      drag=null;render()
    }
  }
  function name(id){
    const p=points.get(id)
    if(p.key==='colorado')return (id==='P015'?'Navajo · '+t('bridge'):riverName(p))+' · '+id
    return riverName(p)+' · '+(p.i?id:t(p.key==='redwood'?'bridge':'crossing'))
  }
  function render(){
    root.querySelectorAll('[data-k]').forEach(x=>x.textContent=t(x.dataset.k))
    share.checked=controller.shared;share.disabled=!controller.online
    status.textContent=controller.error?t(controller.error):''
    const {views,focus,playing}=map.state,active=views[focus]
    guide.disabled=!!map.gesture||playing||active.here!=='point'||!nextStop(points.get(active.id))
    stop.disabled=!playing
    for(const [side,{f,select,canvas,prev,current}] of Object.entries(figures)){
      const v=views[side],p=points.get(v.id),list=routes.get(p.key)
      f.classList.toggle('active',side===focus)
      select.setAttribute('aria-label',side+' · '+name(v.id))
      canvas.setAttribute('aria-label',side+' · '+t('move'))
      const ids=places.includes(v.id)?places:[v.id,...places]
      select.replaceChildren(...ids.map(id=>new Option(name(id),id,false,id===v.id)))
      prev.disabled=!v.previous;prev.title=v.previous?name(v.previous):''
      draw(canvas,map,side,t,lang())
      const end=p.i===list.length-1?t(p.key==='colorado'?'edge':'mouth'):''
      current.textContent=(v.here==='point'?'':t('original')+' · ')+v.id+' '+end
      f.querySelector('details small').textContent=(p.key==='colorado'?'Natural Earth 1:10M · NPS · '+t('inferred'):'USGS NHDPlus HR · 2026-12-31 · US 101')+
        ' · '+p.segment+' · '+[list[p.i-1]?.id,v.id,list[p.i+1]?.id].filter(Boolean).join(' → ')
    }
    el('footer').textContent=t('noImage')+' · Made with Natural Earth · USGS, National Geospatial Program · NPS · U.S. Census Bureau'
  }
  const observer=new ResizeObserver(render)
  for(const {canvas} of Object.values(figures))observer.observe(canvas)
  render()
  function cancel(){for(const f of Object.values(figures))f.cancel()}
  return {render,cancel,dispose(){disposed=true;cancel();observer.disconnect();root.replaceChildren()}}
}
