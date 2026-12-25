export type BomLine = {
  componentId: string
  quantityPerUnit: number
  isSemiFinished?: boolean
  childVersionId?: string | null
}

export type BomVersion = {
  id: string
  productId: string
  version: number
  lines: readonly BomLine[]
}

/**
 * UR-02: Detects circular BOM references (e.g. A -> B -> A or A -> A).
 */
export function hasBomCycle(
  edges: ReadonlyArray<{ parentId: string; childId: string }>,
): boolean {
  const graph = new Map<string, string[]>()
  for (const { parentId, childId } of edges) {
    const list = graph.get(parentId) ?? []
    list.push(childId)
    graph.set(parentId, list)
  }

  const state = new Map<string, 'visiting' | 'visited'>()

  function dfs(node: string): boolean {
    const current = state.get(node)
    if (current === 'visiting') return true
    if (current === 'visited') return false
    state.set(node, 'visiting')
    for (const next of graph.get(node) ?? []) {
      if (dfs(next)) return true
    }
    state.set(node, 'visited')
    return false
  }

  for (const node of graph.keys()) {
    if (dfs(node)) return true
  }
  return false
}

/**
 * UR-03: Creates an immutable snapshot of a BOM version so later revisions never alter past orders.
 */
export function freezeBomVersion(bom: BomVersion): BomVersion {
  return Object.freeze({
    ...bom,
    lines: Object.freeze(bom.lines.map(line => Object.freeze({ ...line }))),
  })
}

/**
 * UR-01: Explodes material needs while subtracting ready semi-finished stock so its inputs are not requested twice.
 */
export function calculateNetRequirements(
  orderQuantity: number,
  topBom: BomVersion,
  semiBoms: ReadonlyMap<string, BomVersion>,
  readySemiStock: ReadonlyMap<string, number>,
): Map<string, number> {
  if (!Number.isFinite(orderQuantity) || orderQuantity <= 0) {
    throw new Error('Sipariş adedi pozitif olmalıdır.')
  }
  const totals = new Map<string, number>()
  const remainingStock = new Map(readySemiStock)

  const path = new Set<string>()
  function expand(bom: BomVersion, quantity: number) {
    if (path.has(bom.id)) throw new Error('Reçetede döngü var.')
    path.add(bom.id)
    for (const line of bom.lines) {
      const id = line.componentId
      let need = line.quantityPerUnit * quantity
      if (!Number.isFinite(need) || need <= 0) throw new Error('Geçersiz bileşen miktarı.')
      if (line.isSemiFinished) {
        const ready = remainingStock.get(id) ?? 0
        if (!Number.isFinite(ready) || ready < 0) throw new Error('Hazır miktar geçersiz.')
        remainingStock.set(id, Math.max(0, ready - need))
        need = Math.max(0, need - ready)
        if (!need) continue
        const child = semiBoms.get(line.childVersionId ?? id)
        if (line.childVersionId && (!child || child.productId !== id))
          throw new Error('Sabitlenen alt reçete bulunamadı.')
        if (child) {
          expand(child, need)
          continue
        }
      }
      totals.set(id, (totals.get(id) ?? 0) + need)
    }
    path.delete(bom.id)
  }
  expand(topBom, orderQuantity)
  return totals
}
