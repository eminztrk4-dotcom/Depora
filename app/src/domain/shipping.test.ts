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
