import { createInterface } from 'node:readline/promises'
import { stdin, stdout, argv } from 'node:process'
import { lookup } from './history.ts'
import { act, type Facts } from './policy.ts'

const ar = !argv.includes('--en')
const t = (en:string, arabic:string) => ar ? arabic : en
const messages = {
  identify: t('Which app received the last payment, and which currency appeared? Trust Wallet receives crypto. Ask only for the app name and currency.',
    'شو اسم التطبيق اللي وصلك عليه آخر تحويل؟ وبأي عملة ظهر الرصيد؟ محفظة Trust Wallet بتستقبل عملات رقمية. بكفّي اسم التطبيق والعملة.'),
  provider: t('For local spending, ask a licensed remittance provider whether it pays directly into that account in your name. Check the net amount and fee before sending. The Palestine P2P route is unverified. Binance discontinued ILS P2P.',
    'للدفع محلياً، اسأل شركة حوالات مرخّصة إذا بتقدر تحوّل مباشرة لحساب باسمك في هالتطبيق. تأكّد من المبلغ اللي رح يوصلك بعد الرسوم قبل الإرسال. ما تأكّدنا من السماح بتداول P2P في فلسطين، وباينانس أوقفت التداول بالشيكل على P2P.'),
  stop: t('Pause until eligibility and a supported payout in your own name are confirmed.',
    'توقّف لحد ما تتأكّد إن الخدمة مسموحة وإن حساب الاستلام باسمك ومدعوم.'),
  show_funding: t('Open Assets → Funding in Binance. Review the asset and available balance. If needed, check the internal Transfer screen yourself.',
    'افتح الأصول ثم التمويل في باينانس. راجع العملة والرصيد المتاح. إذا لزم، افتح شاشة التحويل الداخلي بنفسك.'),
  show_sell: t('Open Trade → P2P → Sell. Match asset and currency. Filter by your own payment method. Check limits, buyer history, terms and net proceeds. Place the order yourself in Binance. Keep chat there.',
    'افتح تداول ثم P2P ثم بيع. اختَر العملة الرقمية وعملة الاستلام وطريقة دفع باسمك. راجع حدود العرض وسجل المشتري والشروط وصافي المبلغ. افتح الطلب بنفسك وخلي المحادثة داخل باينانس.'),
  check_order: t('Check the exact order in Binance. Hold the crypto. If anything is unclear, contact order support.',
    'راجع نفس الطلب في باينانس. خليك محتفظ بالعملة وتواصل مع دعم الطلب إذا في أي التباس.'),
  support: t('Hold any remaining crypto. Use Help or Appeal in the order now. Keep payment records private for official support.',
    'لا تحرّر العملة. افتح المساعدة أو الاستئناف داخل الطلب الآن. احتفظ بالإثباتات للدعم الرسمي فقط.'),
  wait: t('Keep escrow intact. Watch the order and deadline in Binance. Use order support if there is a problem.',
    'خلّي العملة في الضمان. راقب الوقت وحالة الطلب في باينانس. إذا صار أي إشكال، تواصل مع دعم الطلب.'),
  check_wallet: t('Open your receiving bank or payment app directly. Ignore screenshots and messages. Check the new, settled credit for this order.',
    'افتح تطبيق البنك أو محفظة الاستلام بنفسك. الصور والرسائل ما بتكفي. تأكّد إن الحوالة الجديدة الخاصة بهالطلب وصلت وصارت متاحة.'),
  manual_review: t('Reopen the same order in Binance. Recheck settled funds and buyer identity. Only you decide whether to confirm receipt there. If unsure, appeal.',
    'ارجع لنفس الطلب في باينانس وراجع وصول المبلغ واسم المشتري مرة ثانية. إنت وحدك بتقرّر إذا بتأكّد الاستلام. إذا شكّيت، افتح استئناف.'),
  reconciled: t('Binance shows completion and you confirmed the credit. Keep the receipt privately.',
    'الطلب مكتمل حسب باينانس وإنت أكّدت وصول المبلغ. احتفظ بالإيصال عندك.')
}
const show = (o: Facts) => {
  const {action} = act(o)
  console.log(messages[action as keyof typeof messages])
  return action
}
const io = createInterface({input:stdin,output:stdout})
const yes = async (en:string, arabic:string) =>
  (await io.question(t(en+' [1=yes] ',arabic+' [١=نعم] '))).trim().match(/^[1١]$/) !== null

async function main() {
  const o: Facts = {region:'PS', fiat:'ILS', destination:'unknown', eligible:false,
    supported:false, funded:false, status:'NONE', evidence:'unchecked', dispute:false}
  console.log(t('Keep account numbers, passwords and recovery words private.',
    'خلّي أرقام الحسابات وكلمات السر وكلمات الاسترداد عندك.'))
  if (!argv.includes('--p2p')) {
    show(o)
    show({...o,destination:'crypto'})
    return
  }
  o.region = (await io.question(t('Country code of residence (2 letters): ','رمز بلد الإقامة بحرفين: '))).trim().toUpperCase()
  o.fiat = (await io.question(t('Payout currency (3 letters): ','رمز عملة الاستلام بثلاثة أحرف: '))).trim().toUpperCase()
  o.destination = 'fiat'
  if (act(o).action === 'provider') return show(o)
  o.eligible = await yes('Local rules and Binance allow this sale, KYC and 2FA complete?', 'هل البيع مسموح محلياً وفي باينانس وأكملت توثيق الهوية والتحقق بخطوتين؟')
  if (o.eligible) o.supported = await yes('Is this fiat payment method available in P2P in your own verified name?', 'طريقة استلام المبلغ متاحة على P2P وباسمك الموثّق؟')
  if (!o.supported) return show(o)
  if (!argv.includes('--lookup')) {
    o.funded = await yes('Is the asset already available in Funding?', 'العملة متاحة في محفظة التمويل؟')
    return show(o)
  }
  const id = (await io.question(t('Existing SELL order number, local only: ','رقم طلب البيع الحالي، محلياً فقط: '))).trim()
  const row = await lookup(id)
  if (!row || row.fiat !== o.fiat) return show({...o,status:'UNKNOWN'})
  console.log(row.amount,row.asset,'→',row.total,row.fiat,row.status)
  if (!await yes('Does the open Binance order match this ID, status, asset, amount and currency?', 'هل رقم الطلب وحالته والعملات والمبالغ مطابقة للطلب المفتوح في باينانس؟')) return show({...o,status:'UNKNOWN'})
  o.status = row.status
  if (show(o) !== 'check_wallet') return
  const credit = await yes('Full settled amount in the right currency in your own account, uniquely matched to this order?', 'وصل المبلغ بالكامل بنفس العملة في حسابك وهو خاص بهالطلب وحده؟')
  const name = credit && await yes('Does the payer name match the verified Binance buyer, with no dispute or pressure?', 'اسم الدافع يطابق اسم المشتري الموثّق وما في نزاع أو ضغط عليك؟')
  show({...o,evidence:name ? 'matched' : 'mismatch'})
}
try { await main() } catch { console.error(messages.check_order); process.exitCode=1 }
finally { io.close() }
