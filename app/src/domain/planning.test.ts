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
