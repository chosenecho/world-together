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
      description:dictionaries.en.tool+' open shows sidebar only. read returns focus only. Use latest single-use view. point selects Orick redwood (bridge), prairie, skunk, Colorado P015–P115 or returned point id. US 101 has three crossings, ask if unclear. guide starts automatic steps on focused selection only. stop halts in place. Read progress without restarting. routeProgress.endpoint is the destination, atEnd confirms selection there. Only lastAction auto/complete indicates automatic completion. Never infer live flow or why movement stopped. Compare lastManual and lastAction versions with version. On press/drag wait for release and read again. Resume after takeover only with explicit permission. home restores both maps, fold hides, end clears.',
      parameters:{
        op:{type:'string',required:true,enum:['open','read','point','guide','stop','home','fold','end']},
        id:{type:'string',description:'Required for point only.'},
        side:{type:'string',enum:['A','B'],description:'Optional for point only. A left, B right. Defaults to focus.'},
        view:{type:'string',description:'Latest single-use view, required except open/read where forbidden.'}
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
