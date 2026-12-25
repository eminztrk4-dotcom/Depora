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
