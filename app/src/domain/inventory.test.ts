import { createCatalogStore } from '../catalogStore.ts'
import { balance, createStockStore, type StockInput } from '../stockStore.ts'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  getWarehouseBalance,
  reconcileProductionIssue,
  recordReceipt,
  transferStock,
  type StockLedger,
} from './inventory.ts'

describe('inventory: movements, idempotency, transfer (Sprint 07)', () => {
  it('ST-02: ignores duplicate receipt with same idempotencyKey and rejects mismatched payload', () => {
    const empty: StockLedger = { movements: [] }
    const first = recordReceipt(empty, {
      idempotencyKey: 'rcp-1',
      warehouseId: 'wh-a',
      variantId: 'panel',
      quantity: 4,
    })
    const second = recordReceipt(first.ledger, {
      idempotencyKey: 'rcp-1',
      warehouseId: 'wh-a',
      variantId: 'panel',
      quantity: 4,
    })
    assert.equal(second.duplicate, true)
    assert.equal(second.ledger.movements.length, 1)
    assert.equal(getWarehouseBalance(second.ledger, 'wh-a', 'panel'), 4)

    assert.throws(() =>
      recordReceipt(second.ledger, {
        idempotencyKey: 'rcp-1',
        warehouseId: 'wh-a',
        variantId: 'panel',
        quantity: 6,
      }),
    )
  })

  it('ST-03: keeps ledger unchanged if target warehouse fails during transfer', () => {
    const seeded = recordReceipt(
      { movements: [] },
      { idempotencyKey: 'seed-1', warehouseId: 'wh-a', variantId: 'panel', quantity: 10 },
    ).ledger

    assert.throws(() =>
      transferStock(seeded, {
        idempotencyKey: 'tr-1',
        fromWarehouseId: 'wh-a',
        toWarehouseId: 'wh-b',
        variantId: 'panel',
        quantity: 6,
        failTarget: true,
      }),
    )
    assert.equal(getWarehouseBalance(seeded, 'wh-a', 'panel'), 10)
    assert.equal(getWarehouseBalance(seeded, 'wh-b', 'panel'), 0)

    const moved = transferStock(seeded, {
      idempotencyKey: 'tr-1',
      fromWarehouseId: 'wh-a',
      toWarehouseId: 'wh-b',
      variantId: 'panel',
      quantity: 6,
    })
    assert.equal(getWarehouseBalance(moved, 'wh-a', 'panel'), 4)
    assert.equal(getWarehouseBalance(moved, 'wh-b', 'panel'), 6)
  })

  it('ST-07: reconciles issued, used, scrap, and return without double-deducting', () => {
    const result = reconcileProductionIssue({ issued: 10, used: 8, scrap: 1, returned: 1 })
    assert.equal(result.netDecrease, 9)

    assert.throws(() =>
      reconcileProductionIssue({ issued: 10, used: 8, scrap: 2, returned: 1 }),
    )
  })
})

describe('ST-03: transfer retries', () => {
  const request = {
    idempotencyKey: 'transfer-1', fromWarehouseId: 'a', toWarehouseId: 'b',
    variantId: 'panel', quantity: 3,
  }
  function firstTransfer() {
    const seeded = recordReceipt(
      { movements: [] },
      { idempotencyKey: 'seed', warehouseId: 'a', variantId: 'panel', quantity: 10 },
    )
    return transferStock(seeded.ledger, request)
  }

  it('adds no movements for an identical retry', () => {
    const ledger = firstTransfer()
    const before = structuredClone(ledger)
    assert.deepEqual(transferStock(ledger, request), before)
  })

  it('rejects a changed quantity with the same key', () => {
    const ledger = firstTransfer()
    assert.throws(() => transferStock(ledger, { ...request, quantity: 4 }))
  })

  it('rejects a changed destination with the same key', () => {
    const ledger = firstTransfer()
    assert.throws(() => transferStock(ledger, { ...request, toWarehouseId: 'c' }))
  })

  it('rejects a transfer missing either movement', () => {
    const { movements } = firstTransfer()
    for (const missing of ['transfer_out', 'transfer_in']) {
      const ledger = { movements: movements.filter(m => m.kind !== missing) }
      assert.throws(() => transferStock(ledger, request))
    }
  })
})

it('limits reservations, preserves references and reconciles counts and transfers', async () => {
  const store = createStockStore(null, 'demo', createCatalogStore(null,'demo'))
  const {catalog, warehouses:[a,b]} = await store.list()
  const variantId = catalog.variants.find(v => v.sku === 'MDF')!.id
  const receipt: StockInput = {requestId:'r',warehouseId:a.id,variantId,kind:'receipt',quantity:10,reference:'IN'}
  const [one,two] = await Promise.all([store.post(receipt),store.post(receipt)])
  assert.equal(one.id,two.id)
  await assert.rejects(store.post({...receipt,quantity:4}))
  const post = (input:Partial<StockInput>) => store.post({...receipt,requestId:crypto.randomUUID(),...input})
  const allocations = await Promise.all(['A','B'].map(reference => post({kind:'reserve',quantity:8,reference})))
  assert.deepEqual(allocations.map(e => e.reservedDelta).sort(),[2,8])
  await assert.rejects(post({kind:'release',reference:'X',quantity:1}))
  await assert.rejects(post({kind:'issue',quantity:1}))
  await assert.rejects(post({kind:'count',quantity:9,reason:'audit'}))
  await post({kind:'release',reference:'A',quantity:6})
  await assert.rejects(post({kind:'transfer',quantity:6,destinationId:'missing'}))
  await post({kind:'transfer',quantity:6,destinationId:b.id})
  await assert.rejects(post({kind:'count',quantity:5}))
  await post({kind:'count',quantity:5,reason:'audit'})
  const {events} = await store.list()
  assert.equal(events.length,6)
  assert.deepEqual(balance(events,a.id,variantId),{physical:5,reserved:4,available:1})
  assert.equal(balance(events,b.id,variantId).physical,6)
})

it('sums fractional stock without floating-point residue', async () => {
  const catalog = createCatalogStore(null,'demo')
  await catalog.create({code:'KG',name:'Tutkal',kind:'raw',unit:'kg',
    variants:[{sku:'KG',label:'Standart',attributes:{},components:[]}]})
  const store = createStockStore(null,'demo',catalog)
  const variantId = (await catalog.list()).variants.find(v => v.sku === 'KG')!.id
  for (const quantity of [0.1,0.2]) await store.post({requestId:crypto.randomUUID(),kind:'receipt',
    warehouseId:'main',variantId,quantity,reference:'kg'})
  assert.equal(balance((await store.list()).events,'main',variantId).available,0.3)
})
