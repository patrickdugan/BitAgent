import { createHmac } from 'node:crypto'

const flags = ['enableWithdrawals','enableInternalTransfer','enableMargin',
  'enableFutures','permitsUniversalTransfer','enableVanillaOptions',
  'enableFixApiTrade','enableSpotAndMarginTrading','enablePortfolioMarginTrading']
const allowed = new Set([...flags,'enableReading','enableFixReadOnly','ipRestrict','createTime'])
export function readOnly(p: Record<string, unknown>) {
  return p?.enableReading === true && flags.every(k => p[k] === false)
    && Object.keys(p).every(k => allowed.has(k))
}

export function matchSell(body: any, id: string) {
  if (body?.success !== true || body.code !== '000000' || !Array.isArray(body.data)
      || !/^\d{1,40}$/.test(id)) return null
  const found = body.data.filter((x: any) => x?.orderNumber === id)
  if (found.length !== 1) return null
  const row = found[0]
  if (row.tradeType !== 'SELL' || row.additionalKycVerify === 1 ||
      ![0,2].includes(row.additionalKycVerify) ||
      ![row.asset,row.fiat].every(x => typeof x === 'string' && /^[A-Z0-9]{2,12}$/.test(x)) ||
      ![row.amount,row.totalPrice].every(x => typeof x === 'string' &&
          /^\d{1,22}(\.\d{1,18})?$/.test(x) && /[1-9]/.test(x))) return null
  const status = row.orderStatus === 'CANCELLED_BY_SYSTEM' ? 'CANCELLED' : row.orderStatus
  if (!['TRADING','BUYER_PAYED','IN_APPEAL','CANCELLED','COMPLETED'].includes(status)) return null
  return {status, asset:row.asset, amount:row.amount, fiat:row.fiat, total:row.totalPrice}
}

const reads = {
  permissions:['/sapi/v1/account/apiRestrictions',''],
  sales:['/sapi/v1/c2c/orderMatch/listUserOrderHistory','tradeType=SELL&page=1&rows=100&'],
  coins:['/sapi/v1/capital/config/getall',''],
  bitcoin:['/sapi/v1/capital/deposit/address','coin=BTC&network=BTC&'],
  bitcoinList:['/sapi/v1/capital/deposit/address/list','coin=BTC&network=BTC&']
} as const

async function reader(env:NodeJS.ProcessEnv, request:typeof fetch) {
  const key = env.BINANCE_API_KEY, secret = env.BINANCE_API_SECRET
  if (!key || !secret) return null
  async function get(name:keyof typeof reads) {
    const [path,params] = reads[name]
    const q = params + 'recvWindow=5000&timestamp=' + Date.now()
    const signature = createHmac('sha256', secret!).update(q).digest('hex')
    const r = await request('https://api.binance.com'+path+'?'+q+'&signature='+signature, {
      method:'GET', headers:{'X-MBX-APIKEY':key!}, redirect:'error', signal:AbortSignal.timeout(8000)
    })
    if (!r.ok) throw new Error('Unavailable')
    return r.json()
  }
  return readOnly(await get('permissions')) ? get : null
}

export async function lookup(id:string, env=process.env, request=fetch) {
  if (!/^\d{1,40}$/.test(id)) return null
  try {
    const get = await reader(env, request)
    return get ? matchSell(await get('sales'), id) : null
  } catch { return null }
}

// Compare the display on the recipient's device only. Never return a payment target.
// A matching string is insufficient to authorize spending or validate a Bitcoin script.
export async function compareBitcoin(display:string, env=process.env, request=fetch) {
  if (!/^(?:bc1[a-z0-9]{11,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(display))
    return 'unavailable'
  try {
    const get = await reader(env, request)
    if (!get) return 'unavailable'
    const coins = await get('coins')
    const btc = coins.filter((c:any)=>c?.coin==='BTC')
    if (btc.length!==1 || btc[0].depositAllEnable!==true) return 'unavailable'
    const networks = btc[0].networkList.filter((n:any)=>n?.network==='BTC')
    const n = networks[0]
    if (networks.length!==1 || n.coin!=='BTC' || n.depositEnable!==true ||
        n.busy!==false || n.resetAddressStatus!==false) return 'unavailable'
    const target = await get('bitcoin')
    if (target?.coin!=='BTC' || target.tag!=='' || typeof target.address!=='string' ||
        ('network' in target && target.network!=='BTC')) return 'unavailable'
    if(display!==target.address) return 'different_display'
    // A listed non-default address alone does not confirm availability.
    const list = await get('bitcoinList')
    if (!Array.isArray(list) || list.some(r=>r?.coin!=='BTC' ||
        typeof r.address!=='string' || ![0,1].includes(r.isDefault) ||
        (r.network!==undefined && r.network!=='BTC'))) return 'unavailable'
    const current = list.filter(r=>r.isDefault===1)
    if(current.length!==1 || current[0].tag!=='' || current[0].address!==display ||
       list.filter(r=>r.address===display).length!==1) return 'unavailable'
    return 'same_display'
  } catch { return 'unavailable' }
}
