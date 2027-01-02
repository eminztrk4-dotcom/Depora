import type { SupabaseClient } from '@supabase/supabase-js'
import type { Catalog } from './catalogStore.ts'
import type { Party } from './domain/parties.ts'
import type { PartyStore } from './partyStore.ts'
import { balance, type Warehouse, type StockStore } from './stockStore.ts'
import { planLine, type OrderData, type OrderStore } from './orderStore.ts'
import { receivePurchaseLine } from './domain/purchasing.ts'

export type PurchaseInput = {
  requestId:string, supplierId:string, warehouseId:string, variantId:string, quantity:number,
  unitPrice:number, currency:string, expectedDate:string, orderLineId?:string
}
export type Purchase = PurchaseInput & {id:string, createdAt:string, received:number}
export type Need = {
  orderLineId:string, variantId:string, warehouseId:string, customer:string, dueDate:string,
  shortage:number, onTime:number, late:number, free:number, toBuy:number
}
export type PurchaseData = {
  catalog:Catalog, warehouses:Warehouse[], suppliers:Party[], purchases:Purchase[], needs:Need[]
}
export type PurchaseStore = {
  demo:boolean
  list():Promise<PurchaseData>
  create(input:PurchaseInput):Promise<string>
  allocate(orderLineId:string,variantId:string,quantity:number,requestId:string):Promise<string>
  receive(purchaseId:string,quantity:number,requestId:string):Promise<string>
}

const round = (x:number) => Math.round(x*1000)/1000
export function purchaseNeeds(data:OrderData, purchases:Purchase[], today:string) {
  const needs:Need[] = []
  const remaining = new Map<string,number>()
  for (const order of [...data.orders].sort((a,b) => a.dueDate.localeCompare(b.dueDate) || a.createdAt.localeCompare(b.createdAt))) {
    const {warehouseId,dueDate} = order
    const customer = data.customers.find(c => c.id === order.customerId)?.name ?? order.customerId
    for (const line of order.lines) {
      for (const {variantId,shortage} of planLine(data,order,line).materials) {
        if (!shortage) continue
        let onTime = 0, late = 0
        for (const p of purchases) {
          if (p.orderLineId !== line.id || p.variantId !== variantId || p.warehouseId !== warehouseId) continue
          const open = round(p.quantity-p.received)
          if (p.expectedDate < today || p.expectedDate > dueDate) late = round(late+open)
          else onTime = round(onTime+open)
        }
        const key = warehouseId + ':' + variantId
        const available = remaining.get(key) ?? balance(data.events,warehouseId,variantId).available
        const net = Math.max(0,round(shortage-onTime))
        const free = Math.min(available,Math.max(0,round(net-late)))
        remaining.set(key,round(available-free))
        needs.push({orderLineId:line.id,variantId,warehouseId,customer,dueDate,shortage,onTime,late,free,toBuy:round(net-free)})
      }
    }
  }
  return needs
}

export function createPurchaseStore(client:SupabaseClient|null, organizationId:string, parties:PartyStore,
  stock:StockStore, orders:OrderStore):PurchaseStore {
  const demo:Purchase[] = []
  const receipts = new Map<string,{id:string,purchaseId:string,quantity:number}>()
  async function history():Promise<Purchase[]> {
    if (!client) return structuredClone(demo)
    const purchases:Purchase[] = []
    for (;;) {
      const {data} = await client.from('purchase_orders').select(
        'id,requestId:request_id,supplierId:supplier_id,warehouseId:warehouse_id,variantId:variant_id,quantity,unitPrice:unit_price,currency,expectedDate:expected_date,orderLineId:order_line_id,createdAt:created_at,receipts:purchase_receipts(quantity)'
      ).eq('organization_id',organizationId).order('created_at',{ascending:false}).order('id')
        .range(purchases.length,purchases.length+499).throwOnError()
      for (const {receipts,...row} of data) {
        purchases.push({...row,received:round(receipts.reduce((n,r) => n+r.quantity,0))})
      }
      if (data.length < 500) return purchases
    }
  }
  async function list() {
    const [rows,purchases,data] = await Promise.all([parties.list(),history(),orders.list()])
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'}).format(new Date())
    return {purchases,catalog:data.catalog,warehouses:data.warehouses,suppliers:rows.filter(p=>p.kind==='supplier'),
      needs:purchaseNeeds(data,purchases,today)}
  }
  function validate(catalog:Catalog, variantId:string, quantity:number) {
    const product = catalog.products.find(p=>p.id===catalog.variants.find(v=>v.id===variantId)?.productId)
    if (!product || !['raw','semi'].includes(product.kind) || product.active===false || !Number.isFinite(quantity)
      || quantity<=0 || round(quantity)!==quantity || (['adet','paket','panel'].includes(product.unit) && !Number.isSafeInteger(quantity)))
      throw new Error('Malzeme veya miktar geçersiz.')
  }
  return {
    demo:!client,list,
    async create(input) {
      if (client) {
        const {data,error} = await client.rpc('create_purchase',{p_organization_id:organizationId,
          p_request_id:input.requestId,p_supplier_id:input.supplierId,p_warehouse_id:input.warehouseId,
          p_variant_id:input.variantId,p_quantity:input.quantity,p_unit_price:input.unitPrice,p_currency:input.currency,
          p_expected_date:input.expectedDate,p_order_line_id:input.orderLineId ?? null})
        if (error) throw new Error('Alım kaydedilemedi. Açık ihtiyacı ve tedarikçiyi kontrol edin.')
        return data
      }
      const state = await list()
      const prior = demo.find(p=>p.requestId===input.requestId)
      if (prior) {
        if ((Object.keys(input) as (keyof PurchaseInput)[]).some(k=>prior[k]!==input[k]) || prior.orderLineId!==input.orderLineId)
          throw new Error('İstek içeriği değişti.')
        return prior.id
      }
      validate(state.catalog,input.variantId,input.quantity)
      if (!state.suppliers.some(p=>p.id===input.supplierId && p.active!==false) ||
          !state.warehouses.some(w=>w.id===input.warehouseId) || !input.expectedDate ||
          !['TRY','USD','EUR'].includes(input.currency) || !Number.isFinite(input.unitPrice) ||
          input.unitPrice<0 || Number(input.unitPrice.toFixed(2))!==input.unitPrice) throw new Error('Alım bilgileri geçersiz.')
      if (input.orderLineId) {
        const match = (r:{orderLineId?:string,variantId:string,warehouseId:string}) =>
          r.orderLineId===input.orderLineId && r.variantId===input.variantId && r.warehouseId===input.warehouseId
        const need = state.needs.find(match)
        const open = demo.filter(match).reduce((n,p)=>n+p.quantity-p.received,0)
        if (!need || input.quantity > round(need.shortage-open)) throw new Error('Açık ihtiyaç aşılamaz.')
      }
      const id = crypto.randomUUID()
      if (input.orderLineId) orders.markLinked?.(input.orderLineId)
        demo.unshift({...input,id,createdAt:new Date().toISOString(),received:0})
      return id
    },
    async allocate(orderLineId,variantId,quantity,requestId) {
      if (client) {
        const {data,error} = await client.rpc('allocate_material',{p_organization_id:organizationId,
          p_request_id:requestId,p_order_line_id:orderLineId,p_variant_id:variantId,p_quantity:quantity})
        if (error) throw new Error('Malzeme ayrılamadı.')
        return data
      }
      if (!stock.demoTransaction) throw new Error('Stok bağlantısı eksik.')
      const data = await orders.list()
      return stock.demoTransaction(events=>{
        const prior = events.find(e=>e.requestId===requestId)
        if (prior) {
          if (prior.kind!=='reserve'||prior.orderLineId!==orderLineId||prior.variantId!==variantId||
              prior.reservedDelta!==quantity) throw new Error('İstek içeriği değişti.')
          return prior.id
        }
        validate(data.catalog,variantId,quantity)
        const need = purchaseNeeds({...data,events},demo,'').find(n=>n.orderLineId===orderLineId&&n.variantId===variantId)
        if (!need || quantity>need.free) throw new Error('Serbest stok veya açık ihtiyaç yetersiz.')
        const id = crypto.randomUUID()
        events.unshift({id,requestId,orderLineId,variantId,quantity,warehouseId:need.warehouseId,
          reference:'order-line:'+orderLineId,kind:'reserve',physicalDelta:0,reservedDelta:quantity,
          createdAt:new Date().toISOString()})
        return id
      })
    },
    async receive(purchaseId,quantity,requestId) {
      if (client) {
        const {data,error} = await client.rpc('receive_purchase',{p_organization_id:organizationId,
          p_request_id:requestId,p_purchase_id:purchaseId,p_quantity:quantity})
        if (error) throw new Error('Kabul tamamlanamadı. Kalan miktarı kontrol edin.')
        return data
      }
      const {catalog} = await stock.list()
      if (!stock.demoTransaction) throw new Error('Stok bağlantısı eksik.')
      return stock.demoTransaction(events=>{
        const prior = receipts.get(requestId)
        if (prior) {
          if (prior.purchaseId!==purchaseId || prior.quantity!==quantity) throw new Error('İstek içeriği değişti.')
          return prior.id
        }
        const p = demo.find(p=>p.id===purchaseId)
        if (!p) throw new Error('Alım bulunamadı.')
        const {variantId,warehouseId,orderLineId} = p
        validate(catalog,variantId,quantity)
        const next = receivePurchaseLine({id:p.id,variantId,ordered:p.quantity,received:p.received},quantity)
        const id = crypto.randomUUID()
        const common = {warehouseId,variantId,quantity,createdAt:new Date().toISOString()}
        events.unshift({...common,id:crypto.randomUUID(),requestId,kind:'receipt',reference:'purchase:'+purchaseId,
          physicalDelta:quantity,reservedDelta:0})
        if (orderLineId) events.unshift({...common,id:crypto.randomUUID(),requestId:crypto.randomUUID(),kind:'reserve',
          orderLineId,reference:'order-line:'+orderLineId,physicalDelta:0,reservedDelta:quantity})
        p.received = round(next.line.received)
        receipts.set(requestId,{id,purchaseId,quantity})
        return id
      })
    },
  }
}
