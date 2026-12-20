import test from 'node:test'
import assert from 'node:assert/strict'
import { compareBitcoin, lookup, matchSell, readOnly } from './history.ts'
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

const fixture='bc1'+'q'.repeat(39)
const network={coin:'BTC',network:'BTC',depositEnable:true,busy:false,resetAddressStatus:false}
const target={coin:'BTC',tag:'',address:fixture}
function fake(networks:unknown[],data:unknown=target,permissions:unknown=p,
              inventory:unknown=[{...target,isDefault:1}]){
  const paths:string[]=[]
  const mock:typeof fetch=async (url,options)=>{
    assert.equal(options?.method,'GET')
    assert.equal(options?.redirect,'error')
    const u=new URL(String(url))
    paths.push(u.pathname)
    if(paths.length===1) return Response.json(permissions)
    if(paths.length===2) return Response.json([{coin:'BTC',depositAllEnable:true,networkList:networks}])
    assert.equal(u.searchParams.get('coin'),'BTC')
    assert.equal(u.searchParams.get('network'),'BTC')
    return Response.json(paths.length===4 ? inventory : data)
  }
  return {paths,mock}
}
test('BTC check compares strings, never returns a destination',async()=>{
  const {paths,mock}=fake([network])
  assert.equal(await compareBitcoin(fixture,env,mock),'same_display')
  assert.deepEqual(paths,['/sapi/v1/account/apiRestrictions','/sapi/v1/capital/config/getall',
    '/sapi/v1/capital/deposit/address','/sapi/v1/capital/deposit/address/list'])
  assert.equal(await compareBitcoin(fixture,env,fake([network],{...target,address:'other'}).mock),'different_display')
})
test('refuse suspended, ambiguous, tagged, changing or cross-network targets',async()=>{
  for(const networks of [[],[network,network],...[{depositEnable:false},{network:'BSC'},{busy:true},
    {resetAddressStatus:true}].map(changes=>[{...network,...changes}])]){
    const {paths,mock}=fake(networks)
    assert.equal(await compareBitcoin(fixture,env,mock),'unavailable')
    assert.equal(paths.length,2)
  }
  for(const mod of [{coin:'USDC'},{network:'BSC'},{tag:'1234'}])
    assert.equal(await compareBitcoin(fixture,env,fake([network],{...target,...mod}).mock),'unavailable')
})
test('broad permissions stop before account inventory',async()=>{
  const {paths,mock}=fake([network],target,{...p,enableWithdrawals:true})
  assert.equal(await compareBitcoin(fixture,env,mock),'unavailable')
  assert.equal(paths.length,1)
})
test('a prior deposit or ambiguous listing cannot confirm the current display',async()=>{
  const previous={...target,isDefault:0}
  const current={...target,isDefault:1}
  const other={...current,address:'bc1'+'z'.repeat(39)}
  for(const entries of [[],[previous],[previous,other],[current,other],[current,previous],
      [{...current,tag:'extra'}],[{...current,network:'BSC'}],[{...current,coin:'USDC'}]]){
    assert.equal(await compareBitcoin(fixture,env,fake([network],target,p,entries).mock),'unavailable')
  }
  const same=[current,{...other,isDefault:0}]
  assert.equal(await compareBitcoin(fixture,env,fake([network],target,p,same).mock),'same_display')
})
