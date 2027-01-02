import { createTaskStore } from '../taskStore.ts'
import { createBatchStore } from '../batchStore.ts'
import { createCatalogStore } from '../catalogStore.ts'
import { createProductionStore } from '../productionStore.ts'
import { createStockStore } from '../stockStore.ts'
import { createOrderStore, planLine, materialQuantity } from '../orderStore.ts'
import { demoParties } from '../partyStore.ts'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { calculatePurchaseNeed, planOrderFulfillment } from './planning.ts'

describe('order planning & supply need (Sprint 08)', () => {
  it('ST-04: reserves ready finished goods and schedules only the remainder', () => {
    const plan = planOrderFulfillment({ ordered: 20, readyFinished: 8 })
    assert.equal(plan.reservedFinished, 8)
    assert.equal(plan.toProduce, 12)
  })

  it('ST-05: keeps physical availability separate from inbound supply', () => {
    const need = calculatePurchaseNeed({ required: 100, freeStock: 60, inboundOnTime: 30 })
    assert.equal(need.physicalAvailable, 60)
    assert.equal(need.newPurchaseNeed, 10)
  })
})

it('links a repeated approval once and limits production to available components', async () => {
  const catalog = createCatalogStore(null,'demo')
  const inventory = createStockStore(null,'demo',catalog)
  const production = createProductionStore(null,'demo',catalog)
  const customers = demoParties([{id:'c',code:'C',name:'Test',kind:'customer'}])
  const orders = createOrderStore(null,'demo',customers,inventory,production)
  const warehouseId = 'main'
  for (const [variantId, quantity] of [['var-atl-cev',8],['var-tbl',4],['var-mdf',6],['var-vd',192]] as const) {
    await inventory.post({warehouseId,variantId,quantity,reference:'IN',kind:'receipt',requestId:crypto.randomUUID()})
  }
  const input = {warehouseId,requestId:'req',customerId:'c',address:'A',dueDate:'2030-01-01',
    lines:[{variantId:'var-atl-cev',quantity:20,unitPrice:2500}]}
  const ids = await Promise.all([orders.approve(input),orders.approve(input)])
  assert.equal(ids[0],ids[1])
  await assert.rejects(orders.approve({...input,address:'B'}))
  const data = await orders.list()
  assert.equal(data.orders.length,1)
  const order = data.orders[0]
  const line = order.lines[0]
  assert.equal(data.events.filter(e => e.orderLineId === line.id).length,4)
  const plan = planLine(data,order,line)
  assert.equal(plan.production,12)
  assert.equal(plan.plannable,10)
  assert.equal(plan.materials.find(m => m.variantId === 'var-tbl')?.shortage,0)
  assert.equal(plan.materials.find(m => m.variantId === 'var-tbl')?.make,8)
  assert.equal(plan.materials.find(m => m.variantId === 'var-mdf')?.shortage,2)
  await assert.rejects(inventory.post({warehouseId,variantId:'var-atl-cev',quantity:1,
    reference:'order-line:'+line.id,kind:'release',requestId:'manual'}))
})


it('does not drop a positive sub-milligram requirement', () => {
  assert.throws(() => materialQuantity(0.1,0.001))
  assert.equal(materialQuantity(0.1,0.2),0.02)
})

it('starts 16 of 20 once, hands off 8 good pieces, and keeps the remaining four open',async()=>{
  const catalog = createCatalogStore(null,'demo')
  const stock = createStockStore(null,'demo',catalog)
  const production = createProductionStore(null,'demo',catalog)
  const cards = demoParties([{id:'c',code:'C',kind:'customer',name:'Test'}])
  const started = new Map<string,number>()
  const orders = createOrderStore(null,'demo',cards,stock,production,started)
  const batches = createBatchStore(null,'demo',orders,stock,started)
  for (const [variantId,quantity] of [['var-mdf',16],['var-vd',500]] as const)
    await stock.post({variantId,warehouseId:'main',kind:'receipt',quantity,requestId:variantId,reference:'IN'})
  await orders.approve({requestId:'order',customerId:'c',address:'Test',warehouseId:'main',dueDate:'2030-01-01',
    lines:[{variantId:'var-atl-cev',quantity:20,unitPrice:2500}]})
  const [plan] = (await batches.list()).plans
  assert.equal(plan.plannable,16)
  await assert.rejects(batches.start(plan.lineId,17,'bad'))
  const id = await batches.start(plan.lineId,16,'batch')
  assert.equal(await batches.start(plan.lineId,16,'batch'),id)
  const {batches:[batch],plans:[after]} = await batches.list()
  assert.equal(after.remaining,4)
  assert.equal(after.plannable,0)
  const [cut,edge] = batch.steps
  await batches.report(cut.id,'good',8,'g')
  await assert.rejects(batches.report(edge.id,'start',9,'bad'))
  await batches.report(edge.id,'start',8,'ok')
  const data = await orders.list()
  const order = data.orders[0]
  const {materials} = planLine(data,order,order.lines[0])
  assert.equal(materials.find(m=>m.variantId==='var-mdf')?.shortage,4)
  assert.equal(materials.find(m=>m.variantId==='var-vd')?.allocated,64)
})

it('UR-04 and UR-05 separate work outcomes and exclude paused minutes',async()=>{
  let now=0
  const worker=createTaskStore(null,'demo',false,null,new Map(),()=>now*60000)
  const [{workId}] = (await worker.list()).tasks
  await assert.rejects(worker.log('other','begin',0,'','x'))
  await worker.log(workId,'begin',0,'','a')
  now=45
  await worker.log(workId,'pause',0,'','p')
  await assert.rejects(worker.log(workId,'good',1,'','invalid'))
  now=75
  await worker.log(workId,'resume',0,'','r')
  await worker.log(workId,'issue',0,'Bant','i')
  await worker.log(workId,'good',6,'','g')
  await worker.log(workId,'good',6,'','g')
  await worker.log(workId,'scrap',1,'','s')
  await worker.log(workId,'rework',1,'','w')
  await assert.rejects(worker.log(workId,'good',1,'','overflow'))
  now=120
  await worker.log(workId,'finish',0,'','f')
  const [task]=(await worker.list()).tasks
  assert.deepEqual([task.minutes,task.good,task.scrap,task.rework,task.issue],[90,6,1,1,'Bant'])
})


it('rolls back invalid revisions and releases the revised reservation only once',async()=>{
  const catalog=createCatalogStore(null,'demo')
  const stock=createStockStore(null,'demo',catalog)
  const cards=demoParties([{id:'c',code:'C',name:'Test',kind:'customer'}])
  const store=createOrderStore(null,'demo',cards,stock,createProductionStore(null,'demo',catalog))
  const variantId='var-atl-cev',warehouseId='main'
  await stock.post({warehouseId,variantId,quantity:10,reference:'IN',kind:'receipt',requestId:'in'})
  const replacement=(quantity:number)=>({address:'A',dueDate:'2030-01-01',lines:[{variantId,quantity,unitPrice:50}]})
  const first=await store.approve({...replacement(8),requestId:'a',customerId:'c',warehouseId})
  const reserved=async()=>(await stock.list()).events.reduce((n,e)=>n+e.reservedDelta,0)
  await assert.rejects(store.change(first,'bad','bad',replacement(-1)))
  assert.equal(await reserved(),8)
  const next=await store.change(first,'reduce','b',replacement(3))
  assert.equal(await store.change(first,'reduce','b',replacement(3)),next)
  assert.equal(await store.change(first,'reduce','b',{lines:replacement(3).lines,dueDate:'2030-01-01',address:'A'}),next)
  assert.equal((await stock.list()).events.find(e=>e.kind==='release')?.reason,'reduce')
  assert.equal(await reserved(),3)
  await assert.rejects(store.change(first,'different','b'))
  await store.change(next,'cancel','c')
  await store.change(next,'cancel','c')
  assert.equal(await reserved(),0)
  const state=await store.list()
  assert.equal(state.orders.length,0)
  assert.equal(state.archived?.length,2)
  assert.equal(state.archived?.find(o=>o.id===first)?.replacementId,next)
})
