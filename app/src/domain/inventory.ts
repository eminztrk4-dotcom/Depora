export type MovementKind = 'receipt' | 'issue' | 'return' | 'scrap' | 'transfer_out' | 'transfer_in' | 'reversal'

export type StockMovement = {
  id: string
  idempotencyKey: string
  warehouseId: string
  variantId: string
  kind: MovementKind
  quantity: number // signed: positive adds stock, negative deducts stock
  reference?: string
}

export type StockLedger = {
  movements: StockMovement[]
}

export function getWarehouseBalance(
  ledger: StockLedger,
  warehouseId: string,
  variantId: string,
): number {
  return ledger.movements
    .filter(m => m.warehouseId === warehouseId && m.variantId === variantId)
    .reduce((sum, m) => sum + m.quantity, 0)
}

/**
 * ST-02: Records a receipt idempotently. Re-sending the same idempotencyKey returns the existing movement.
 */
export function recordReceipt(
  ledger: StockLedger,
  input: {
    idempotencyKey: string
    warehouseId: string
    variantId: string
    quantity: number
    reference?: string
  },
): { ledger: StockLedger; movement: StockMovement; duplicate: boolean } {
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error('Kabul miktarı pozitif olmalıdır.')
  }
  const existing = ledger.movements.find(m => m.idempotencyKey === input.idempotencyKey)
  if (existing) {
    if (
      existing.warehouseId !== input.warehouseId ||
      existing.variantId !== input.variantId ||
      existing.quantity !== input.quantity
    ) {
      throw new Error('Aynı işlem anahtarı farklı içerikle kullanılamaz.')
    }
    return { ledger, movement: existing, duplicate: true }
  }

  const movement: StockMovement = {
    id: `mov-${ledger.movements.length + 1}`,
    idempotencyKey: input.idempotencyKey,
    warehouseId: input.warehouseId,
    variantId: input.variantId,
    kind: 'receipt',
    quantity: input.quantity,
    reference: input.reference,
  }
  return {
    ledger: { movements: [...ledger.movements, movement] },
    movement,
    duplicate: false,
  }
}

/**
 * ST-03: Atomic warehouse transfer. Either both out and in movements are recorded, or ledger stays untouched.
 */
export function transferStock(
  ledger: StockLedger,
  input: {
    idempotencyKey: string
    fromWarehouseId: string
    toWarehouseId: string
    variantId: string
    quantity: number
    failTarget?: boolean
  },
): StockLedger {
  if (input.fromWarehouseId === input.toWarehouseId) {
    throw new Error('Kaynak ve hedef depo farklı olmalıdır.')
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error('Transfer miktarı pozitif olmalıdır.')
  }
  const outgoing = ledger.movements.filter(m => m.idempotencyKey === `${input.idempotencyKey}:out`)
  const incoming = ledger.movements.filter(m => m.idempotencyKey === `${input.idempotencyKey}:in`)
  if (outgoing.length || incoming.length) {
    if (outgoing.length !== 1 || incoming.length !== 1) {
      throw new Error('Transferin tek bir çıkış ve giriş hareketi olmalıdır.')
    }
    const [source] = outgoing
    const [target] = incoming
    if (
      source.kind !== 'transfer_out' || target.kind !== 'transfer_in' ||
      source.warehouseId !== input.fromWarehouseId || target.warehouseId !== input.toWarehouseId ||
      source.variantId !== input.variantId || target.variantId !== input.variantId ||
      source.quantity !== -input.quantity || target.quantity !== input.quantity
    ) {
      throw new Error('Aynı transfer anahtarı farklı içerikle kullanılamaz.')
    }
    return ledger
  }
  const available = getWarehouseBalance(ledger, input.fromWarehouseId, input.variantId)
  if (available < input.quantity) {
    throw new Error('Kaynak depoda yeterli stok yok.')
  }
  if (input.failTarget) {
    throw new Error('Hedef depo işlemi başarısız olduğu için transfer iptal edildi.')
  }

  const outMove: StockMovement = {
    id: `mov-${ledger.movements.length + 1}`,
    idempotencyKey: `${input.idempotencyKey}:out`,
    warehouseId: input.fromWarehouseId,
    variantId: input.variantId,
    kind: 'transfer_out',
    quantity: -input.quantity,
  }
  const inMove: StockMovement = {
    id: `mov-${ledger.movements.length + 2}`,
    idempotencyKey: `${input.idempotencyKey}:in`,
    warehouseId: input.toWarehouseId,
    variantId: input.variantId,
    kind: 'transfer_in',
    quantity: input.quantity,
  }
  return { movements: [...ledger.movements, outMove, inMove] }
}

/**
 * ST-07: Calculates net stock deduction when issuing material to production with scrap and return.
 * Example: 10 issued, 8 used, 1 scrap, 1 returned -> net decrease is 9 (not 18).
 */
export function reconcileProductionIssue(input: {
  issued: number
  used: number
  scrap: number
  returned: number
}): { netDecrease: number } {
  const { issued, used, scrap, returned } = input
  if ([issued, used, scrap, returned].some(n => !Number.isFinite(n) || n < 0)) {
    throw new Error('Miktarlar negatif olamaz.')
  }
  if (used + scrap + returned !== issued) {
    throw new Error('Kullanılan, fire ve iade toplamı çıkılan miktara eşit olmalıdır.')
  }
  return { netDecrease: issued - returned }
}
