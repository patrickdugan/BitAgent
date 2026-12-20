import { createInterface } from 'node:readline/promises'
import { compareBitcoin } from './history.ts'

const io=createInterface({input:process.stdin,output:process.stdout})
try {
  console.log('Local comparison only. Never enter a key or recovery phrase.')
  const display=await io.question('BTC address shown in your own Binance Bitcoin deposit screen: ')
  const result=await compareBitcoin(display)
  console.log(result==='same_display'
    ? 'Displayed values match. Check expiry, minimum, account restrictions and sender eligibility in Binance. No payment authorized.'
    : 'Stop. Addresses differ or the check is unavailable. Check the deposit screen and contact Binance support.')
  if(result!=='same_display') process.exitCode=1
} catch {
  console.error('Check unavailable.')
  process.exitCode=1
} finally {io.close()}
