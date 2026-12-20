import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {evaluate,prompts} from './language-probe.ts'

const html=readFileSync(new URL('./BitRemit.html',import.meta.url),'utf8')
function ui(infer?:Function){
  const make=()=>({children:[] as any[],parentElement:{},focus(){},replaceChildren(){this.children=[]},
    append(b:any){this.children.push(b)}})
  const elements:Record<string,any>={}
  for(const id of html.matchAll(/ id="([a-z]+)"/g)) elements[id[1]]=make()
  const document={documentElement:{},getElementById:(id:string)=>elements[id],createElement:make}
  const context={document,bitRemitIntent:infer}
  const graph=runInNewContext(html.split('<script>')[1].split('</script>')[0]+'\nscreens',context)
  const state=()=>runInNewContext('stack.at(-1)',context)
  return {elements,graph,state}
}
test('offline, topic search only and no network primitives',()=>{
  assert.match(html,/default-src 'none'/)
  assert.doesNotMatch(html,/fetch\(|XMLHttpRequest|<form|localStorage|https?:\/\//)
  assert.equal(html.match(/<input/g)?.length,1)
})
test('walk all screens in three languages, preserve navigation and direction changes',()=>{
  const {elements:e,graph,state}=ui()
  const visited=new Set<string>()
  function walk(){
    const here=state()
    if(visited.has(here))return
    visited.add(here)
    const [title,copy,...choices]=graph[here]
    for(const i of [0,1,2]){
      assert.equal(e.title.textContent,title[i])
      assert.equal(e.copy.textContent,copy[i])
      assert.equal(e.choices.children.length,choices.length)
      choices.forEach((c:string[],j:number)=>assert.equal(e.choices.children[j].textContent,c[i+1]))
      e.lang.onclick()
    }
    choices.forEach(([next]:string[],j:number)=>{
      e.choices.children[j].onclick()
      assert.equal(state(),next)
      walk()
      e.back.onclick()
      assert.equal(state(),here)
    })
  }
  walk()
  assert.deepEqual(Object.keys(graph).filter(k=>!visited.has(k)),['check'])
  e.choices.children[0].onclick()
  e.home.onclick()
  assert.equal(state(),'start')
})
test('local payout and unsupported market paths have no sale transition',()=>{
  const {graph}=ui()
  const seen=new Set<string>()
  function visit(key:string){
    if(seen.has(key))return
    seen.add(key)
    for(const [to] of graph[key].slice(2))visit(to)
  }
  visit('local');visit('pal')
  assert.ok(!seen.has('sale')&&!seen.has('review'))
  assert.equal(graph.risk.length,2)
})
test('four language slices, invalid answers count as missed support',async()=>{
  const result=await evaluate(async()=>'?')
  assert.equal(Object.keys(result).length,4)
  for(const v of Object.values(result) as any[]){
    assert.equal(v.invalid,prompts.length)
    assert.equal(v.missedSupport,5)
    assert.equal(v.exact,0)
  }
})

test('search suggests help only, clears text and never opens the payment review',()=>{
  for(const answer of ['wallet','provider','support','receipt','review','sale','__proto__','unknown']){
    const {elements:e,state,graph}=ui(()=>answer)
    e.query.value='sample'
    e.find.onclick()
    assert.equal(e.query.value,'')
    assert.equal(state(),'start')
    if(['wallet','provider','support','receipt'].includes(answer)){
      assert.equal(e.suggest.hidden,false)
      e.suggest.onclick()
      assert.ok(['wallet','provider','risk','check'].includes(state()))
      if(answer==='receipt')assert.deepEqual(Array.from(graph.check.slice(2), (b:any)=>b[0]),['risk'])
    }else assert.equal(e.suggest.hidden,true)
  }
})
