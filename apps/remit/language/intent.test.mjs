import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {fit,data} from './fit.mjs'
import {prompts} from '../language-probe.ts'

const source=readFileSync(new URL('intent.js',import.meta.url),'utf8')
const context={}
runInNewContext(source,context)
const classify=context.bitRemitIntent
test('replayed training regenerates exactly the JS bundled in the guide',()=>{
  assert.equal(fit(),source)
  assert.doesNotMatch(source,/<\/script|fetch\(|localStorage|XMLHttpRequest|document\./i)
})
test('220 public training lines across five locales exclude literal development sentences',()=>{
  assert.equal(data.length,220)
  const dev=new Set(prompts.flatMap(p=>p.slice(1)))
  for(const row of data)assert.equal(dev.has(row.text),false)
  for(const locale of ['en','ar','ar-PS','es','mixed'])assert.equal(data.filter(r=>r.locale===locale).length,44)
})
test('only allowlisted help labels, including for malformed input',()=>{
  for(const t of ['',null,[],true,{},undefined,'a'.repeat(301),'????','<><><>'])assert.equal(classify(t),'clarify')
  for(const t of data)assert.ok(['wallet','provider','support','receipt','clarify'].includes(classify(t.text)))
})
test('support suggestions on multilingual examples',()=>{
  for(const t of ['missing payment','المبلغ ناقص','ما وصلني مصاري','no recibí el dinero','طلب release قبل الدفع'])assert.equal(classify(t),'support')
})
