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
