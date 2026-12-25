/**
 * ST-04: Calculates how much of an order can be fulfilled from finished-goods stock
 * and how much must be produced.
 */
export function planOrderFulfillment(input: {
  ordered: number
  readyFinished: number
}): { reservedFinished: number; toProduce: number } {
  const { ordered, readyFinished } = input
  if (!Number.isFinite(ordered) || ordered <= 0 || !Number.isFinite(readyFinished) || readyFinished < 0) {
    throw new Error('Sipariş adedi pozitif, hazır stok sıfır veya pozitif olmalıdır.')
  }
  const reservedFinished = Math.min(ordered, readyFinished)
  return { reservedFinished, toProduce: ordered - reservedFinished }
}

/**
 * ST-05: Separates currently available physical stock from on-the-way inbound supply.
 */
export function calculatePurchaseNeed(input: {
  required: number
  freeStock: number
  inboundOnTime: number
}): { physicalAvailable: number; newPurchaseNeed: number } {
  const { required, freeStock, inboundOnTime } = input
  if ([required, freeStock, inboundOnTime].some(n => !Number.isFinite(n) || n < 0)) {
    throw new Error('Stok ve ihtiyaç miktarları negatif olamaz.')
  }
  const physicalAvailable = Math.min(required, freeStock)
  const newPurchaseNeed = Math.max(0, required - freeStock - inboundOnTime)
  return { physicalAvailable, newPurchaseNeed }
}
