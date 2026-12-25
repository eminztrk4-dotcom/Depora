export type Shipment = {
  id: string
  dispatched: number
  delivered: number
}

/**
 * SV-02 & V2 regression fix: Delivers ONLY against the specified shipment.
 * Never merges two separate shipments (e.g. 12 and 4) into a single delivery confirmation.
 */
export function deliverShipment(
  shipments: readonly Shipment[],
  shipmentId: string,
  quantity: number,
  orderedTotal: number,
): {
  shipments: Shipment[]
  deliveredTotal: number
  inTransitTotal: number
  notShipped: number
  orderOpen: boolean
} {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error('Teslim miktarı pozitif olmalıdır.')
  }
  if (!Number.isFinite(orderedTotal) || orderedTotal <= 0) {
    throw new Error('Sipariş miktarı pozitif olmalıdır.')
  }
  const ids = new Set<string>()
  let dispatchedTotal = 0
  for (const { id, dispatched, delivered } of shipments) {
    if (!id.trim() || ids.has(id)) {
      throw new Error('Sevkiyat kimliği boş veya tekrarlı olamaz.')
    }
    ids.add(id)
    if (
      !Number.isFinite(dispatched) || dispatched <= 0 ||
      !Number.isFinite(delivered) || delivered < 0 || delivered > dispatched
    ) {
      throw new Error('Sevk ve teslim miktarları tutarsız.')
    }
    dispatchedTotal += dispatched
  }
  if (dispatchedTotal > orderedTotal) {
    throw new Error('Toplam sevk miktarı sipariş miktarını aşamaz.')
  }
  const target = shipments.find(s => s.id === shipmentId)
  if (!target) {
    throw new Error(`Sevkiyat bulunamadı: ${shipmentId}`)
  }
  const openInShipment = target.dispatched - target.delivered
  if (quantity > openInShipment) {
    throw new Error(`Teslim miktarı bu sevkiyatın kalanından (${openInShipment}) fazla olamaz.`)
  }

  const next = shipments.map(s =>
    s.id === shipmentId ? { ...s, delivered: s.delivered + quantity } : s,
  )
  const deliveredTotal = next.reduce((sum, s) => sum + s.delivered, 0)
  const inTransitTotal = dispatchedTotal - deliveredTotal
  const notShipped = orderedTotal - dispatchedTotal
  return {
    shipments: next,
    deliveredTotal,
    inTransitTotal,
    notShipped,
    orderOpen: deliveredTotal < orderedTotal,
  }
}

/**
 * SV-01: Blocks full delivery confirmation when any package is missing.
 */
export function checkPackagesReady(
  packages: ReadonlyArray<{ id: string; label: string; ready: boolean }>,
): { canDeliverFull: boolean; missingLabels: string[] } {
  const missingLabels = packages.filter(p => !p.ready).map(p => p.label)
  return { canDeliverFull: missingLabels.length === 0, missingLabels }
}

/**
 * SV-03: An order stays open until every line is fully delivered.
 */
export function isOrderFullyDelivered(
  lines: ReadonlyArray<{ ordered: number; delivered: number }>,
): boolean {
  return lines.length > 0 && lines.every(line => line.delivered >= line.ordered)
}
