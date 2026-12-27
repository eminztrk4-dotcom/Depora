import type { SupabaseClient } from '@supabase/supabase-js'
import type { Catalog, CatalogStore } from './catalogStore.ts'

export type StockKind = 'receipt' | 'issue' | 'count' | 'transfer' | 'reserve' | 'release'
export type StockInput = {
  requestId: string, warehouseId: string, variantId: string, kind: StockKind,
  quantity: number, reference: string, destinationId?: string, reason?: string
}
export type StockEvent = StockInput & {
  id: string, orderLineId?: string, physicalDelta: number, reservedDelta: number, createdAt: string
}
export type Warehouse = { id: string, name: string }
export type StockStore = {
  demo: boolean
  list(): Promise<{catalog: Catalog, warehouses: Warehouse[], events: StockEvent[]}>
  demoTransaction?<T>(run: (events: StockEvent[]) => T): T | Promise<T>
  post(input: StockInput): Promise<StockEvent>
}

// Keep thousandths integral while summing fractional units.
function ticks(n: number) {
  const value = Math.round(n * 1000)
  if (!Number.isSafeInteger(value) || value / 1000 !== n) throw new Error('Miktar en fazla üç ondalık basamak içerebilir.')
  return value
}

export function balance(events: StockEvent[], warehouseId: string, variantId: string) {
  let physical = 0
  let reserved = 0
  for (const event of events) {
    if (event.variantId !== variantId) continue
    if (event.warehouseId === warehouseId) {
      physical += ticks(event.physicalDelta)
      reserved += ticks(event.reservedDelta)
    } else if (event.destinationId === warehouseId && event.kind === 'transfer') {
      physical -= ticks(event.physicalDelta)
    }
  }
  return {physical: physical / 1000, reserved: reserved / 1000, available: (physical - reserved) / 1000}
}

function demoStore(source: CatalogStore): StockStore {
  const warehouses = [{id:'main',name:'Merkez'}, {id:'shop',name:'Atölye'}]
  const events: StockEvent[] = []
  return {
    demo:true,
    demoTransaction(run) {
      const copy = structuredClone(events)
      const result = run(copy)
      events.splice(0, events.length, ...copy)
      return result
    },
    async list() { return {catalog:await source.list(), warehouses, events:structuredClone(events)} },
    async post(input) {
      const catalog = await source.list()
      const {warehouseId, variantId, kind, quantity, destinationId, requestId} = input
      const reference = input.reference.trim()
      if (reference.startsWith('order-line:')) throw new Error('Sipariş rezervasyonu elle değiştirilemez.')
      const reason = input.reason?.trim() || undefined
      const prior = events.find(e => e.requestId === requestId)
      if (prior) {
        if (prior.warehouseId !== warehouseId || prior.variantId !== variantId || prior.kind !== kind ||
          prior.quantity !== quantity || prior.reference !== reference || prior.destinationId !== destinationId ||
          prior.reason !== reason) throw new Error('Aynı işlem anahtarı farklı içerikle kullanılamaz.')
        return {...prior}
      }
      const variant = catalog.variants.find(v => v.id === variantId)
      const product = catalog.products.find(p => p.id === variant?.productId && p.active !== false)
      if (!product || !warehouses.some(w => w.id === warehouseId) || !reference || !requestId)
        throw new Error('Aktif ürün, depo ve belge numarası gereklidir.')
      if (kind === 'transfer' ? destinationId === warehouseId || !warehouses.some(w => w.id === destinationId) : !!destinationId)
        throw new Error('Hedef depoyu kontrol edin.')
      if (kind === 'count' && !reason) throw new Error('Sayım gerekçesi gerekli.')
      const n = ticks(quantity)
      if (n < 0 || (!n && kind !== 'count') || (['adet','paket','panel'].includes(product.unit) && n % 1000))
        throw new Error('Miktar ürün birimine uygun değil.')
      const before = balance(events, warehouseId, variantId)
      let physical = 0
      let reserved = 0
      switch (kind) {
        case 'receipt': physical = n; break
        case 'issue':
        case 'transfer': physical = -n; break
        case 'count': physical = n - ticks(before.physical); break
        case 'reserve': reserved = Math.min(n, ticks(before.available)); break
        case 'release': {
          const open = balance(events.filter(e => e.reference === reference), warehouseId, variantId).reserved
          if (quantity > open) throw new Error('Belgeye ayrılan miktar yetersiz.')
          reserved = -n
          break
        }
        default: throw new Error('İşlem türü geçersiz.')
      }
      if (ticks(before.available) + physical - reserved < 0) throw new Error('Serbest stok yetersiz.')
      const event = {...input, reference, reason, physicalDelta:physical/1000, reservedDelta:reserved/1000,
        id:crypto.randomUUID(), createdAt:new Date().toISOString()}
      events.unshift(event)
      return {...event}
    },
  }
}

type Row = {
  id:string, request_id:string, warehouse_id:string, variant_id:string, kind:StockKind, quantity:number,
  reference:string, destination_id?:string, reason?:string, physical_delta:number, reserved_delta:number,
  created_at:string, order_line_id?:string
}
function readEvent(row:Row): StockEvent {
  return {id:row.id,requestId:row.request_id,warehouseId:row.warehouse_id,variantId:row.variant_id,
    kind:row.kind,quantity:row.quantity,reference:row.reference,destinationId:row.destination_id,
    reason:row.reason,physicalDelta:row.physical_delta,reservedDelta:row.reserved_delta,
    createdAt:row.created_at,orderLineId:row.order_line_id}
}

export function createStockStore(client: SupabaseClient | null, organizationId: string, source: CatalogStore): StockStore {
  if (!client) return demoStore(source)
  const db = client
  const journal = () => db.from('stock_events').select('*').eq('organization_id', organizationId)
  async function history() {
    const rows: StockEvent[] = []
    for (;;) {
      // Offset paging can double-count a movement when a receipt arrives between pages.
      const last = rows.at(-1)
      const query = journal().order('created_at',{ascending:false}).order('id')
      if (last) query.or('created_at.lt.' + last.createdAt +
        ',and(created_at.eq.' + last.createdAt + ',id.gt.' + last.id + ')')
      const {data} = await query.limit(500).throwOnError()
      rows.push(...data.map(readEvent))
      if (data.length < 500) return rows
    }
  }
  return {
    demo:false,
    async list() {
      const [catalog, locations, events] = await Promise.all([source.list(),
        db.from('warehouses').select('id,name').eq('organization_id',organizationId).order('name').throwOnError(),
        history()])
      return {catalog, warehouses:locations.data, events}
    },
    async post(input) {
      const {data:id,error} = await db.rpc('post_stock_event',{
        p_organization_id:organizationId, p_request_id:input.requestId, p_warehouse_id:input.warehouseId,
        p_variant_id:input.variantId, p_kind:input.kind, p_quantity:input.quantity,
        p_reference:input.reference.trim(), p_destination_id:input.destinationId ?? null,
        p_reason:input.reason?.trim() || null,
      })
      if (error) throw new Error('İşlem doğrulanamadı. Serbest stoku, belgeyi ve miktarı kontrol edin.')
      const {data} = await journal().eq('id',id).single().throwOnError()
      return readEvent(data)
    },
  }
}
