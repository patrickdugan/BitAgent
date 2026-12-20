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

// These are the only two network reads. No arbitrary endpoint, redirect or raw error logging.
export async function lookup(id: string, env = process.env, request = fetch) {
  const key = env.BINANCE_API_KEY, secret = env.BINANCE_API_SECRET
  if (!key || !secret || !/^\d{1,40}$/.test(id)) return null
  async function get(history: boolean) {
    const path = history ? '/sapi/v1/c2c/orderMatch/listUserOrderHistory' : '/sapi/v1/account/apiRestrictions'
    const q = (history ? 'tradeType=SELL&page=1&rows=100&' : '') + 'recvWindow=5000&timestamp=' + Date.now()
    const signature = createHmac('sha256', secret!).update(q).digest('hex')
    const r = await request('https://api.binance.com'+path+'?'+q+'&signature='+signature, {
      method:'GET', headers:{'X-MBX-APIKEY':key!}, redirect:'error', signal:AbortSignal.timeout(8000)
    })
    if (!r.ok) throw new Error('Unavailable')
    return r.json()
  }
  try {
    if (!readOnly(await get(false))) return null
    return matchSell(await get(true), id)
  } catch { return null }
}
