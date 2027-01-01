import {createTypertRemoteInfo} from '@deepseek-ai/dsh-typert-protocol/remote-info'
import {z} from 'zod'

const codec={mode:'strict',typeSymbol:'string',create:()=>z.string(),jsonSchema:{type:'string'}}
const exchange={
  service:'worldTogether',invocation:{kind:'direct'},description:'Local atlas panel',
  parameters:[{name:'body',source:'json',codec,strictCodec:codec}],result:codec,
  sourceLocation:{file:'index.mjs',line:1,column:1}
}
export const remote=createTypertRemoteInfo({package:'dsh-world-together',methods:{'worldTogether/exchange':exchange}},z)
export const TYPERT={package:'dsh-world-together',face:'host',schemas:[],events:[],objects:[],
  get invocations(){return remote.descriptors},model:{services:[],events:[],objects:[]}}
