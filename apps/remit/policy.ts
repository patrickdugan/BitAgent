export type Facts = {
  region: string, fiat: string, destination: 'crypto'|'fiat'|'unknown',
  eligible: boolean, supported: boolean, funded: boolean,
  status: 'NONE'|'TRADING'|'BUYER_PAYED'|'IN_APPEAL'|'CANCELLED'|'COMPLETED'|'UNKNOWN',
  evidence: 'unchecked'|'missing'|'mismatch'|'matched',
  dispute: boolean
}

// Pure policy. The model can propose a prompt, never an exchange instruction.
export function act(o: Facts) {
  if (o.dispute || o.status === 'IN_APPEAL') return {action: 'support'}
  if (o.status === 'NONE') {
    if (o.destination === 'unknown') return {action: 'identify'}
    if (!/^[A-Z]{2}$/.test(o.region) || o.region === 'PS' || o.region === 'ZZ' ||
        !/^[A-Z]{3}$/.test(o.fiat) || o.fiat === 'ILS') return {action: 'provider'}
    if (o.destination !== 'fiat') return {action: 'identify'}
    if (o.eligible !== true || o.supported !== true) return {action: 'stop'}
    return {action: o.funded === true ? 'show_sell' : 'show_funding'}
  }
  if (o.status === 'CANCELLED' || o.region === 'PS' || o.fiat === 'ILS' ||
      o.destination !== 'fiat' || !/^[A-Z]{2}$/.test(o.region) || o.region === 'ZZ' ||
      !/^[A-Z]{3}$/.test(o.fiat)) return {action: 'support'}
  if (o.status === 'UNKNOWN') return {action: 'check_order'}
  if (o.evidence === 'mismatch') return {action: 'support'}
  if (o.status === 'TRADING') return {action: 'wait'}
  if (o.status !== 'BUYER_PAYED' && o.status !== 'COMPLETED') return {action: 'check_order'}
  if (o.evidence === 'unchecked') return {action: 'check_wallet'}
  if (o.evidence !== 'matched' || !o.eligible || !o.supported) return {action: 'support'}
  return {action: o.status === 'COMPLETED' ? 'reconciled' : 'manual_review'}
}
