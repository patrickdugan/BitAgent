import test from 'node:test'
import assert from 'node:assert/strict'
import { lookup, matchSell, readOnly } from './history.ts'
import { act, type Facts } from './policy.ts'

const p = {enableReading:true, enableWithdrawals:false, enableInternalTransfer:false,
  enableMargin:false, enableFutures:false, permitsUniversalTransfer:false,
  enableVanillaOptions:false, enableFixApiTrade:false, enableFixReadOnly:true,
  enableSpotAndMarginTrading:false, enablePortfolioMarginTrading:false}
const row = {tradeType:'SELL', orderNumber:'12345678912345678901', orderStatus:'BUYER_PAYED',
  amount:'2.000', asset:'USDC', fiat:'USD', totalPrice:'2.00', additionalKycVerify:0,
  counterPartNickName:'must stay local'}
const body = {success:true,code:'000000',data:[row]}
const env = {BINANCE_API_KEY:'dummy',BINANCE_API_SECRET:'fixture'}
const facts: Facts = {region:'AA',fiat:'USD',destination:'fiat',eligible:true,
  supported:true,funded:true,status:'BUYER_PAYED',evidence:'unchecked',dispute:false}
test('missing, extended and write permissions fail closed',()=>{
  assert.ok(readOnly(p))
  for (const key of Object.keys(p).filter(k=>!p[k as keyof typeof p])) {
    assert.equal(readOnly({...p,[key]:true}),false)
    assert.equal(readOnly({...p,[key]:undefined}),false)
  }
  assert.equal(readOnly({...p,enableOther:true}),false)
})
test('only fixed GETs and exact ID with minimal fields',async()=>{
  const paths:string[]=[]
  const got = await lookup(row.orderNumber,env,async (url,opts)=>{
    const u=new URL(String(url))
    assert.equal(u.origin,'https://api.binance.com')
    assert.equal(opts?.redirect,'error')
    assert.equal(opts?.method,'GET')
    assert.match(u.searchParams.get('signature')!,/^[0-9a-f]{64}$/)
    paths.push(u.pathname)
    return Response.json(paths.length===1?p:body)
  })
  assert.deepEqual(paths,['/sapi/v1/account/apiRestrictions','/sapi/v1/c2c/orderMatch/listUserOrderHistory'])
  assert.deepEqual(got,{status:'BUYER_PAYED',asset:'USDC',fiat:'USD',total:'2.00',amount:'2.000'})
})
test('no history call after permission failure, no raw errors',async()=>{
  let calls=0
  assert.equal(await lookup(row.orderNumber,env,async()=>{calls++;return Response.json({...p,enableWithdrawals:true})}),null)
  assert.equal(calls,1)
  assert.equal(await lookup(row.orderNumber,env,async()=>{throw new Error('private')}),null)
})
test('ambiguous or incomplete histories stay unknown',()=>{
  for (const data of [[],[row,row],...[{tradeType:'BUY'},{additionalKycVerify:1},
    {orderStatus:'OTHER'},{totalPrice:'0'},{asset:'\nBAD'},{orderNumber:'7'}].map(x=>[{...row,...x}])])
    assert.equal(matchSell({...body,data},row.orderNumber),null)
})
test('PS, ILS and crypto-only destination cannot trigger sell or review',()=>{
  for (const mod of [{region:'PS'},{fiat:'ILS'},{destination:'crypto' as const}]) {
    assert.ok(['identify','provider'].includes(act({...facts,...mod,status:'NONE'}).action))
    assert.equal(act({...facts,...mod,evidence:'matched'}).action,'support')
  }
})
test('a buyer claim or a completed order still requires checking the wallet',()=>{
  assert.equal(act(facts).action,'check_wallet')
  assert.equal(act({...facts,status:'COMPLETED'}).action,'check_wallet')
  assert.equal(act({...facts,evidence:'missing'}).action,'support')
  assert.equal(act({...facts,evidence:'matched'}).action,'manual_review')
  assert.equal(act({...facts,evidence:'matched',dispute:true}).action,'support')
})
