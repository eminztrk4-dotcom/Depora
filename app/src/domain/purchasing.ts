export type PurchaseLine = {
  id: string
  variantId: string
  ordered: number
  received: number
}

/**
 * Sprint 09: Records a partial or full goods receipt against a purchase line.
 * Rejects receipts exceeding the remaining open quantity.
 */
export function receivePurchaseLine(
  line: PurchaseLine,
  quantity: number,
): { line: PurchaseLine; remaining: number; stockDelta: number } {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error('Kabul miktarı pozitif olmalıdır.')
  }
  const open = line.ordered - line.received
  if (quantity > open) {
    throw new Error(`Kabul miktarı kalan açık siparişten (${open}) fazla olamaz.`)
  }
  const next: PurchaseLine = { ...line, received: line.received + quantity }
  return {
    line: next,
    remaining: next.ordered - next.received,
    stockDelta: quantity,
  }
}
