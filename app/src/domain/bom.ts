export type BomLine = {
  componentId: string
  quantityPerUnit: number
  isSemiFinished?: boolean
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

  for (const line of topBom.lines) {
    const grossNeed = line.quantityPerUnit * orderQuantity
    const subBom = semiBoms.get(line.componentId)
    if (line.isSemiFinished && subBom) {
      const ready = Math.max(0, remainingStock.get(line.componentId) ?? 0)
      remainingStock.set(line.componentId, Math.max(0, ready - grossNeed))
      const toProduce = Math.max(0, grossNeed - ready)
      if (toProduce > 0) {
        for (const subLine of subBom.lines) {
          totals.set(
            subLine.componentId,
            (totals.get(subLine.componentId) ?? 0) + subLine.quantityPerUnit * toProduce,
          )
        }
      }
    } else {
      totals.set(line.componentId, (totals.get(line.componentId) ?? 0) + grossNeed)
    }
  }

  return totals
}
