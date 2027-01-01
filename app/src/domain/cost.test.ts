import test from 'node:test'
import assert from 'node:assert/strict'
import { calculate } from './cost.ts'
import { createCostStore } from '../costStore.ts'
import type { OrderStore } from '../orderStore.ts'

const table = () => ({
  materials:['850','480','32','40','20'].map((rate,i)=>({rate,name:'Parça '+i,quantity:'1'})),
  minutes:'120',hourly:'125',packaging:'50',extraWaste:'30',overhead:'100'
})

test('table cost, contribution and margin remain tied to the saved rates', async ()=>{
  const orders = {list:async()=>({catalog:{variants:[]},orders:[{id:'o',lines:[
    {id:'l',variantId:'v',unitPrice:2500,quantity:1}]}]})} as unknown as OrderStore
  const store = createCostStore(null,'firm',orders)
  const input = {sale:'2500',plan:table(),actual:table()}
  await store.save('l',input,'s')
  input.actual.materials[0].rate='999'
  const {snapshot} = (await store.list()).reports[0]
  assert.deepEqual(calculate(snapshot.actual,snapshot.sale),{total:1852,contribution:648,margin:25.92})
  assert.equal(calculate(input.actual,input.sale).total,2001)
  await assert.rejects(store.save('foreign',input,'t'))
  await assert.rejects(store.save('l',input,'s'))
})
test('missing costs, zero sale, fractional quantities and invalid inputs',()=>{
  assert.equal(calculate({...table(),hourly:''},'2500').contribution,null)
  assert.equal(calculate(table(),'0').margin,null)
  const data = table()
  data.materials[0]={name:'Panel',quantity:'0,125',rate:'0.04'}
  assert.equal(calculate(data,'1000').total,1002.01)
  assert.throws(()=>calculate({...data,minutes:'-1'},'2500'))
  assert.throws(()=>calculate(data,'1.001'))
})


test('history continues after a capped page even with identical timestamps',async()=>{
  const orders = {list:async()=>({orders:[]})} as unknown as OrderStore
  const createdAt='2027-01-01T10:00:00Z'
  const snapshot={plan:table(),actual:table(),sale:'2500'}
  let page=0
  const db={from(name:string){
    assert.equal(name,'cost_reports')
    let cursor=''
    return {
      select(){return this},
      eq(key:string,value:string){assert.deepEqual([key,value],['organization_id','firm']);return this},
      order(){return this},
      or(expression:string){cursor=expression;return this},
      limit(){
        assert.ok(page<=2)
        if(page) assert.equal(cursor,'created_at.lt.'+createdAt+',and(created_at.eq.'+createdAt+',id.gt.'+page+')')
        page++
        return {data:page<=2?[{id:String(page),lineId:'l',createdAt,snapshot}]:[],error:null}
      }
    }
  }} as unknown as Parameters<typeof createCostStore>[0]
  const {reports}=await createCostStore(db,'firm',orders).list()
  assert.deepEqual(reports.map(r=>r.id),['1','2'])
})
