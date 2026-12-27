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
  const ticks = (n:number) => Math.round(n*1000)
  if (![line.ordered,line.received,quantity].every(n => Number.isSafeInteger(ticks(n)) && ticks(n)/1000 === n)
    || line.received < 0 || line.ordered <= 0) throw new Error('Alım miktarları geçersiz.')
  const open = (ticks(line.ordered) - ticks(line.received))/1000
  if (quantity > open) {
    throw new Error(`Kabul miktarı kalan açık siparişten (${open}) fazla olamaz.`)
  }
  const next: PurchaseLine = { ...line, received: (ticks(line.received)+ticks(quantity))/1000 }
  return {
    line: next,
    remaining: (ticks(next.ordered)-ticks(next.received))/1000,
    stockDelta: quantity,
  }
}
