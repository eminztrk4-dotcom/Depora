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
