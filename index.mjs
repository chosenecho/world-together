import {Service} from '@deepseek-ai/cordis'
import {TypertRemoteService,Remote,principalOf} from '@deepseek-ai/dsh-typert-protocol'
import {defineTool} from '@deepseek-ai/dsh-tools'
import {AtlasChannel} from './channel.mjs'
import {dictionaries} from './src/locale.js'

export default class WorldTogether extends TypertRemoteService {
  static inject=['tools']
  constructor(ctx){
    super(ctx,'worldTogether')
    this.channel=new AtlasChannel()
    Remote('exchange')(this.exchange,{kind:'method',name:'exchange',addInitializer:fn=>fn.call(this)})
  }
  async [Service.init](){
    const ctx=this.ctx
    ctx.effect(()=>()=>this.channel.close())
    const channel=this.channel
    const tool=defineTool({
      name:'world_view',host:'independent',
      description:dictionaries.en.tool+'. open shows the sidebar. read returns the focused map only. point selects id (redwood, prairie, skunk, P015–P115) on side A or B. US 101 has three crossings, ask which if unclear. guide follows the selected river. gesture is press/drag while held. Wait for release and read again on busy. Compare lastManual and lastAction versions with version. Never infer why movement stopped. After manual takeover wait for explicit permission to resume. home resets both maps. fold hides, end clears. Use the latest view on all except open/read. Never infer present water flow.',
      parameters:{
        op:{type:'string',required:true,enum:['open','read','point','guide','stop','home','fold','end']},
        id:{type:'string'},side:{type:'string',enum:['A','B']},view:{type:'string'}
      },
      output:{schema:{type:'string'},render:(_,t)=>[{type:'text',text:t}]},
      execute:async(args,exec)=>JSON.stringify(await channel.execute(exec.agent?.session?.id,args,exec.signal))
    })
    ctx.effect(()=>ctx.tools.register(tool))
  }
  async exchange(body){
    if(principalOf(this.ctx.invocation)||typeof body!=='string'||body.length>2500)throw Error('world_view: local client only')
    return JSON.stringify(await this.channel.exchange(JSON.parse(body)))
  }
}
