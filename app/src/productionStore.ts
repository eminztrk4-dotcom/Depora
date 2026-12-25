import type { SupabaseClient } from '@supabase/supabase-js'
import type { Catalog, CatalogStore } from './catalogStore.ts'
import { calculateNetRequirements, hasBomCycle, type BomVersion } from './domain/bom.ts'

export type Line = { componentId: string, quantityPerUnit: number, childVersionId?: string | null }
export type Cut = {
  name: string, width: number, length: number, thickness: number, quantity: number,
  material: string, edges: string, workOrder: string
}
export type Payload = { lines?: Line[], cuts?: Cut[], steps?: string[] }
type Kind = 'bom' | 'route'
export type ProductionVersion = { id: string, variantId: string, kind: Kind, version: number, payload: Payload }
export type ProductionStore = {
  demo: boolean
  list(): Promise<{catalog: Catalog, versions: ProductionVersion[]}>
  save(variantId: string, kind: Kind, payload: Payload): Promise<void>
}

export function preview(versions: ProductionVersion[], root: ProductionVersion, quantity: number,
  ready: Map<string, number>) {
  function bom(v: ProductionVersion): BomVersion {
    if (v.kind !== 'bom' || !v.payload.lines?.length) throw new Error('Reçete bulunamadı.')
    return { id: v.id, version: v.version, productId: v.variantId,
      lines: v.payload.lines.map(line => ({ ...line,
        isSemiFinished: !!line.childVersionId || ready.has(line.componentId) })) }
  }
  const byId = new Map(versions.filter(v => v.kind === 'bom').map(v => [v.id, bom(v)]))
  return calculateNetRequirements(quantity, bom(root), byId, ready)
}

function publish(catalog: Catalog, versions: ProductionVersion[], variantId: string, kind: Kind, input: Payload) {
  const active = (id: string) => {
    const variant = catalog.variants.find(v => v.id === id)
    return catalog.products.find(p => p.id === variant?.productId && p.active !== false)
  }
  const target = active(variantId)
  if (!target || !['semi','finished'].includes(target.kind)) throw new Error('Aktif bir üretim varyantı seçin.')
  const latest = new Map<string, ProductionVersion>()
  for (const v of versions) {
    if (v.kind === kind && v.version > (latest.get(v.variantId)?.version ?? 0)) latest.set(v.variantId, v)
  }
  const version = (latest.get(variantId)?.version ?? 0) + 1
  const payload = structuredClone(input)
  if (kind === 'route') {
    if (!payload.steps?.length || payload.steps.some(s => !s.trim())) throw new Error('Rota adımı gerekli.')
  } else {
    if (!payload.lines?.length) throw new Error('Reçeteye bileşen ekleyin.')
    const seen = new Set<string>()
    for (const line of payload.lines) {
      const part = active(line.componentId)
      if (!part || !['raw','semi'].includes(part.kind) || seen.has(line.componentId))
        throw new Error('Bileşen geçersiz veya tekrarlı.')
      seen.add(line.componentId)
      const n = line.quantityPerUnit
      if (!Number.isFinite(n) || n <= 0 || (['adet','panel','paket'].includes(part.unit) && !Number.isSafeInteger(n)))
        throw new Error('Bileşen miktarı birime uygun değil.')
      line.childVersionId = latest.get(line.componentId)?.id ?? null
    }
    for (const cut of payload.cuts ?? []) {
      if (!cut.name.trim() || !cut.material.trim() || !Number.isSafeInteger(cut.quantity) ||
        [cut.width,cut.length,cut.thickness,cut.quantity].some(n => !Number.isFinite(n) || n <= 0))
        throw new Error('Kesim satırını kontrol edin.')
    }
    latest.delete(variantId)
    const edges = [...latest.values(), { variantId, payload }].flatMap(v =>
      (v.payload.lines ?? []).map(l => ({parentId: v.variantId, childId: l.componentId})))
    if (hasBomCycle(edges)) throw new Error('Reçete döngü oluşturuyor.')
  }
  versions.push({ id: crypto.randomUUID(), variantId, version, kind, payload })
}

export function createProductionStore(client: SupabaseClient | null, organization: string,
  source: CatalogStore): ProductionStore {
  if (!client) {
    const versions: ProductionVersion[] = []
    const seed = source.list().then(catalog => {
      const id = (sku: string) => catalog.variants.find(v => v.sku === sku)!.id
      publish(catalog, versions, id('TBL'), 'bom', {
        lines: [{componentId:id('MDF'), quantityPerUnit:1}],
        cuts: [{name:'Tabla', width:800, length:1400, thickness:18, quantity:1,
          material:'MDF', edges:'Dört kenar', workOrder:''}],
      })
      publish(catalog, versions, id('ATL-CEV'), 'bom', { lines:[
        {componentId:id('TBL'), quantityPerUnit:1}, {componentId:id('VD'), quantityPerUnit:16},
      ], cuts:[] })
      publish(catalog, versions, id('ATL-CEV'), 'route', { steps:['Kesim','Bantlama','Montaj','Paketleme'] })
    })
    return {
      demo: true,
      async list() { await seed; return {catalog: await source.list(), versions:structuredClone(versions)} },
      async save(id, kind, payload) { await seed; publish(await source.list(), versions, id, kind, payload) },
    }
  }
  const db = client
  async function read() {
    const versions: ProductionVersion[] = []
    for (;;) {
      const {data} = await db.from('production_versions').select('id,variantId:variant_id,kind,version,payload')
        .eq('organization_id', organization).order('id').range(versions.length,versions.length + 499).throwOnError()
      versions.push(...data)
      if (data.length < 500) return versions
    }
  }
  return {
    demo:false,
    async list() {
      const [catalog, versions] = await Promise.all([source.list(),read()])
      return {catalog, versions}
    },
    async save(variantId, kind, payload) {
      const {error} = await db.rpc('save_production_version', {
        p_organization_id:organization, p_variant_id:variantId, p_kind:kind, p_payload:payload,
      })
      if (error) throw new Error('Sürüm kaydedilemedi. Yetkiyi, bileşenleri ve miktarları kontrol edin.')
    },
  }
}
