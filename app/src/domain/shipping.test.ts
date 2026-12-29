import { createCatalogStore } from '../catalogStore.ts'
import { createProductionStore } from '../productionStore.ts'
import { balance, createStockStore } from '../stockStore.ts'
import { createOrderStore } from '../orderStore.ts'
import { createBatchStore } from '../batchStore.ts'
import { createShippingStore } from '../shippingStore.ts'
import { demoParties } from '../partyStore.ts'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { checkPackagesReady, deliverShipment, isOrderFullyDelivered } from './shipping.ts'

describe('shipping: independent deliveries & packages (Sprint 12)', () => {
  it('Atlas Masa regression: delivering shipment 1 (12) keeps shipment 2 (4) in transit', () => {
    const initial = [
      { id: 'ship-1', dispatched: 12, delivered: 0 },
      { id: 'ship-2', dispatched: 4, delivered: 0 },
    ]
    const afterFirst = deliverShipment(initial, 'ship-1', 12, 20)
    assert.equal(afterFirst.deliveredTotal, 12)
    assert.equal(afterFirst.inTransitTotal, 4)
    assert.equal(afterFirst.notShipped, 4)
    assert.equal(afterFirst.orderOpen, true)

    assert.throws(() => deliverShipment(initial, 'ship-1', 13, 20))
  })

  it('SV-01: reports missing package name and blocks full delivery', () => {
    const check = checkPackagesReady([
      { id: 'p1', label: 'Koli 1 (Tabla)', ready: true },
      { id: 'p2', label: 'Koli 2 (Ayaklar)', ready: true },
      { id: 'p3', label: 'Koli 3 (Bağlantı)', ready: false },
    ])
    assert.equal(check.canDeliverFull, false)
    assert.deepEqual(check.missingLabels, ['Koli 3 (Bağlantı)'])
  })

  it('SV-03: keeps order open when one line is still short by 1 unit', () => {
    assert.equal(
      isOrderFullyDelivered([
        { ordered: 20, delivered: 20 },
        { ordered: 40, delivered: 39 },
      ]),
      false,
    )
    assert.equal(
      isOrderFullyDelivered([
        { ordered: 20, delivered: 20 },
        { ordered: 40, delivered: 40 },
      ]),
      true,
    )
  })
})

it('rejects delivery when combined dispatches exceed the order', () => {
  const shipments = [
    { id: 'ship-1', dispatched: 12, delivered: 0 },
    { id: 'ship-2', dispatched: 9, delivered: 0 },
  ]
  assert.throws(() => deliverShipment(shipments, 'ship-1', 12, 20))
})

it('rejects duplicate shipment IDs and inconsistent previous deliveries', () => {
  const row = { id: 'A', dispatched: 4, delivered: 0 }
  assert.throws(() => deliverShipment([row, row], 'A', 1, 10))
  for (const delivered of [-1, 5, NaN]) {
    assert.throws(() => deliverShipment([row, { ...row, id: 'B', delivered }], 'A', 1, 10))
  }
})

it('accepts finished production once, dispatches 12 and 4 without a second stock issue on delivery', async()=>{
  const catalog = createCatalogStore(null,'demo')
  const stock = createStockStore(null,'demo',catalog)
  const production = createProductionStore(null,'demo',catalog)
  const cards = demoParties([{id:'c',code:'C',kind:'customer',name:'Test'}])
  const started = new Map<string,number>()
  const orders = createOrderStore(null,'demo',cards,stock,production,started)
  const batches = createBatchStore(null,'demo',orders,stock,started)
  const shipping = createShippingStore(null,'demo',orders,batches,stock)
  for (const [variantId,quantity] of [['var-mdf',16],['var-vd',256]] as const)
    await stock.post({variantId,warehouseId:'main',kind:'receipt',quantity,requestId:variantId,reference:'IN'})
  await orders.approve({requestId:'order',customerId:'c',address:'Test',warehouseId:'main',dueDate:'2030-01-01',
    lines:[{variantId:'var-atl-cev',quantity:16,unitPrice:2500}]})
  const lineId=(await shipping.list()).lines[0].id
  const batch=await batches.start(lineId,16,'batch')
  await assert.rejects(shipping.accept(batch,1,'early'))
  for(const step of (await batches.list()).batches[0].steps) {
    if(step.position>1) await batches.report(step.id,'start',16,'s'+step.position)
    await batches.report(step.id,'good',16,'g'+step.position)
  }
  const totals=async()=>balance((await stock.list()).events,'main','var-atl-cev')
  const accepted=await shipping.accept(batch,16,'in')
  assert.equal(await shipping.accept(batch,16,'in'),accepted)
  assert.deepEqual(await totals(),{physical:16,reserved:16,available:0})
  const ids:string[]=[]
  for(const quantity of [12,4]) {
    const packages=Array.from({length:quantity},(_,i)=>['Tabla','Ayak','Vida'].map((name,j)=>({
      groupNo:i+1,name,loaded:j!==2,
    }))).flat()
    const id=await shipping.prepare({lineId,quantity,vehicle:'QA',requestId:String(quantity),packages})
    await assert.rejects(shipping.dispatch(id,packages))
    const loaded=packages.map(p=>({...p,loaded:true}))
    await shipping.dispatch(id,loaded)
    await shipping.dispatch(id,loaded)
    ids.push(id)
  }
  assert.equal((await totals()).physical,0)
  await assert.rejects(shipping.deliver(ids[0],'delivered',13,'','over'))
  await shipping.deliver(ids[0],'delivered',12,'','first')
  assert.equal((await shipping.list()).lines[0].closed,false)
  await shipping.deliver(ids[1],'delivered',4,'','second')
  assert.equal((await shipping.list()).lines[0].closed,true)
  await shipping.deliver(ids[0],'returned',1,'Hasar','return')
  assert.equal((await shipping.list()).lines[0].closed,false)
  assert.equal((await totals()).physical,0)
})
