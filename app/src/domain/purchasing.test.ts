import { createCatalogStore } from '../catalogStore.ts'
import { createProductionStore } from '../productionStore.ts'
import { balance, createStockStore } from '../stockStore.ts'
import { createOrderStore } from '../orderStore.ts'
import { demoParties } from '../partyStore.ts'
import { createPurchaseStore } from '../purchaseStore.ts'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { receivePurchaseLine } from './purchasing.ts'

describe('purchasing: partial receipts (Sprint 09)', () => {
  it('leaves 4 open and adds 6 to stock when 6 of 10 are received', () => {
    const result = receivePurchaseLine({ id: 'pl-1', variantId: 'panel', ordered: 10, received: 0 }, 6)
    assert.equal(result.remaining, 4)
    assert.equal(result.stockDelta, 6)
    assert.equal(result.line.received, 6)
  })

  it('rejects receiving more than the remaining open quantity', () => {
    assert.throws(() =>
      receivePurchaseLine({ id: 'pl-1', variantId: 'panel', ordered: 10, received: 6 }, 5),
    )
  })
})

it('separates inbound, late and physically received stock, retries without duplicating', async () => {
  const catalog = createCatalogStore(null,'demo')
  const stock = createStockStore(null,'demo',catalog)
  const cards = demoParties([{id:'c',code:'C',name:'Buyer',kind:'customer'},{id:'s',code:'S',name:'Seller',kind:'supplier'}])
  const orders = createOrderStore(null,'demo',cards,stock,createProductionStore(null,'demo',catalog))
  const buying = createPurchaseStore(null,'demo',cards,stock,orders)
  const warehouseId = 'main'
  await orders.approve({requestId:'a',customerId:'c',warehouseId,address:'Test',dueDate:'2099-01-02',
    lines:[{variantId:'var-atl-cev',quantity:10,unitPrice:35}]})
  const variantId = 'var-mdf'
  const need = async () => (await buying.list()).needs.find(n=>n.variantId===variantId)!
  const input = {requestId:'b',supplierId:'s',variantId,warehouseId,quantity:10,unitPrice:5,
    currency:'TRY',expectedDate:'2099-01-01',orderLineId:(await need()).orderLineId}
  const id = await buying.create(input)
  assert.equal(await buying.create(input),id)
  await assert.rejects(buying.create({...input,requestId:'overflow'}))
  const totals = async () => balance((await stock.list()).events,warehouseId,variantId)
  assert.equal((await totals()).physical,0)
  assert.equal((await need()).onTime,10)
  const [a,b] = await Promise.all([buying.receive(id,6,'r'),buying.receive(id,6,'r')])
  assert.equal(a,b)
  await assert.rejects(buying.receive(id,5,'too-many'))
  assert.deepEqual(await totals(),{physical:6,reserved:6,available:0})
  assert.equal((await need()).shortage,4)
  assert.equal((await need()).onTime,4)
  assert.equal((await need()).toBuy,0)
  await buying.create({...input,variantId:'var-vd',requestId:'late',expectedDate:'2099-01-03'})
  const bolts = (await buying.list()).needs.find(n=>n.variantId==='var-vd')!
  assert.equal(bolts.late,10)
  assert.equal(bolts.toBuy,160)
  await buying.receive(id,4,'end')
  assert.equal(await need(),undefined)
  assert.equal(receivePurchaseLine({id,variantId,ordered:0.3,received:0.1},0.2).remaining,0)
})


it('assigns later independent receipts once and protects open purchases', async ()=>{
  const catalog = createCatalogStore(null,'demo')
  const stock = createStockStore(null,'demo',catalog)
  const cards = demoParties([{id:'c',code:'C',name:'Buyer',kind:'customer'},{id:'s',code:'S',name:'Seller',kind:'supplier'}])
  const orders = createOrderStore(null,'demo',cards,stock,createProductionStore(null,'demo',catalog))
  const buying = createPurchaseStore(null,'demo',cards,stock,orders)
  await orders.approve({requestId:'a',customerId:'c',warehouseId:'main',address:'Test',dueDate:'2099-01-02',
    lines:[{variantId:'var-atl-cev',quantity:10,unitPrice:35}]})
  const variantId='var-mdf'
  const need = async () => (await buying.list()).needs.find(n=>n.variantId===variantId)!
  const {orderLineId} = await need()
  await buying.create({requestId:'b',supplierId:'s',variantId,warehouseId:'main',quantity:4,unitPrice:5,
    currency:'TRY',expectedDate:'2099-01-03',orderLineId})
  await stock.post({requestId:'r',warehouseId:'main',variantId,quantity:10,kind:'receipt',reference:'later'})
  assert.equal((await need()).free,6)
  const reserve=(n:number,id:string)=>buying.allocate(orderLineId,variantId,n,id)
  await assert.rejects(reserve(7,'too-many'))
  const [one,two]=await Promise.all([reserve(6,'same'),reserve(6,'same')])
  assert.equal(one,two)
  await assert.rejects(reserve(1,'same'))
  await assert.rejects(reserve(1,'again'))
  assert.equal((await need()).shortage,4)
  assert.deepEqual(balance((await stock.list()).events,'main',variantId),{physical:10,reserved:6,available:4})
})
