import {writeFileSync} from 'node:fs'
import {evaluate} from '../language-probe.ts'
import {data,fit} from './fit.mjs'
import {runInNewContext} from 'node:vm'
import './intent.js'

const es=[
  ['wallet','¿La cantidad que veo en Trust Wallet es dinero local?'],
  ['provider','¿Qué oficina de remesas trabaja con mi banco?'],
  ['receipt','El comprador dice que pagó. ¿Cómo lo verifico?'],
  ['support','Sale pagado pero la cuenta está vacía.'],
  ['support','Me enviaron diez menos de lo acordado.'],
  ['support','El titular que envió el pago es diferente del comprador.'],
  ['support','Me están apurando para que libere las monedas.'],
  ['receipt','Ya llegó el depósito, ¿dónde miro los detalles?'],
  ['clarify','¿Me haces el favor?'],
  ['support','Me exigen liberar antes de que llegue el dinero.']
]
async function score(predict) {
const scores=await evaluate(async text=>predict(text))
const misses=es.flatMap(([y,t],i)=>predict(t)===y?[]:[i+1])
scores.es={n:es.length,exact:es.length-misses.length,missedSupport:misses.filter(i=>es[i-1][0]==='support').length,invalid:0,misses}
return scores
}
const raw={}
runInNewContext(fit(false),raw)
const report={classifier:'BitRemit word and character baseline',trainingRows:data.length,rawDevelopment:await score(raw.bitRemitIntent),guardedDevelopment:await score(globalThis.bitRemitIntent)}
const output=JSON.stringify(report,null,2)+'\n'
if(process.argv.includes('--write'))writeFileSync(new URL('result.json',import.meta.url),output)
process.stdout.write(output)
