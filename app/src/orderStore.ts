import type { SupabaseClient } from '@supabase/supabase-js'
import type { Party } from './domain/parties.ts'
import type { PartyStore } from './partyStore.ts'
import { balance, type StockStore, type StockEvent } from './stockStore.ts'
import type { ProductionStore, ProductionVersion } from './productionStore.ts'
import { planOrderFulfillment } from './domain/planning.ts'

type Item = { variantId:string, quantity:number, unitPrice:number }
export type OrderInput = {
  requestId:string, customerId:string, warehouseId:string, address:string, dueDate:string, lines:Item[]
}
export type OrderLine = Item & { id:string, started?:number, allocated:number, bomId?:string, routeId?:string }
export type Order = Omit<OrderInput,'lines'> & { closedReason?:string, replacementId?:string, id:string, createdAt:string, lines:OrderLine[] }
export type OrderData = Awaited<ReturnType<StockStore['list']>> & {
  archived?:Order[], customers:Party[], versions:ProductionVersion[], orders:Order[]
}
export type OrderStore = {
  markLinked?(lineId:string):void
  change(orderId:string,reason:string,requestId:string,replacement?:Pick<OrderInput,'address'|'dueDate'|'lines'>):Promise<string>
  demo:boolean, list():Promise<OrderData>, approve(input:OrderInput):Promise<string> }

const round = (n:number) => Math.round(n*1000)/1000
// Reject a requirement the inventory ledger cannot represent instead of silently losing it.
export function materialQuantity(quantity:number, perUnit:number) {
  const value = quantity * perUnit
  const rounded = round(value)
  if (!Number.isSafeInteger(Math.round(value*1000)))
    throw new Error('Miktar çok büyük.')
  if (rounded <= 0 || Math.abs(rounded-value) > Number.EPSILON * value * 4)
    throw new Error('Malzeme ihtiyacı üç ondalık basamakla ifade edilemiyor.')
  return rounded
}

function parts(data:OrderData, id:string, qty:number, consume:(id:string,n:number)=>number) {
  const versions = new Map(data.versions.map(v => [v.id,v]))
  const path = new Set<string>()
  function expand(key:string, amount:number) {
    const lines = versions.get(key)?.payload.lines
    if (!lines?.length || path.has(key)) throw new Error('Reçete sürümü okunamadı.')
    path.add(key)
    for (const line of lines) {
      const n = materialQuantity(amount,line.quantityPerUnit)
      const missing = round(n-consume(line.componentId,n))
      if (missing > 0 && line.childVersionId) expand(line.childVersionId,missing)
    }
    path.delete(key)
  }
  expand(id,qty)
}

export function planLine(data:OrderData,order:Order,line:OrderLine, batchQuantity?:number) {
  const production = round(planOrderFulfillment({ordered:line.quantity,readyFinished:line.allocated}).toProduce)
  const remaining = round(production-(line.started ?? 0))
  const requiredQty = batchQuantity ?? remaining
  const assigned = new Map<string,number>()
  for (const e of data.events) {
    if (e.orderLineId !== line.id || e.warehouseId !== order.warehouseId || !['reserve','release'].includes(e.kind)) continue
    assigned.set(e.variantId,round((assigned.get(e.variantId) ?? 0)+e.reservedDelta))
  }
  const materials = new Map<string,{variantId:string, required:number,allocated:number,shortage:number,make:number}>()
  function check(qty:number, report=false) {
    const left = new Map(assigned)
    let ok = true
    if (line.bomId) {
      const versions = new Map(data.versions.map(v => [v.id,v]))
      const path = new Set<string>()
      function visit(key:string,n:number) {
        const lines = versions.get(key)?.payload.lines
        if (!lines?.length || path.has(key)) throw new Error('Reçete eksik.')
        path.add(key)
        for (const part of lines) {
          const id = part.componentId
          const required = materialQuantity(n,part.quantityPerUnit)
          const available = left.get(id) ?? 0
          const allocated = Math.min(required, available)
          left.set(id,round(available-allocated))
          const shortage = round(required-allocated)
          if (shortage && part.childVersionId) visit(part.childVersionId,shortage)
          else if (shortage) ok = false
          if (report) {
            const row = materials.get(id) ?? {variantId:id,required:0,allocated:0,shortage:0,make:0}
            row.required = round(row.required+required)
            row.allocated = round(row.allocated+allocated)
            if (part.childVersionId) row.make = round(row.make+shortage)
            else row.shortage = round(row.shortage+shortage)
            materials.set(id,row)
          }
        }
        path.delete(key)
      }
      visit(line.bomId,qty)
    }
    return ok
  }
  let low = 0
  if (line.bomId && requiredQty > 0) {
    const productId = data.catalog.variants.find(v => v.id === line.variantId)?.productId
    const unit = data.catalog.products.find(p => p.id === productId)?.unit
    const scale = ['kg','m','m2'].includes(unit ?? '') ? 1000 : 1
    let high = Math.round(requiredQty*scale)
    if (!Number.isSafeInteger(high)) throw new Error('Miktar çok büyük.')
    check(requiredQty,true)
    while (low < high) {
      const mid = low + Math.ceil((high-low)/2)
      if (check(mid/scale)) low = mid
      else high = mid-1
    }
    low /= scale
  }
  return {production,remaining,plannable:low,materials:[...materials.values()]}
}

function approveDemo(data:OrderData,input:OrderInput,events:StockEvent[]):Order {
  const {warehouseId,customerId,lines} = input
  if (!data.customers.some(c => c.id === customerId && c.active !== false) ||
      !data.warehouses.some(w => w.id === warehouseId) || !lines.length || !input.address.trim() || !input.dueDate)
    throw new Error('Sipariş bilgileri eksik.')
  const order:Order = {...input,id:crypto.randomUUID(),createdAt:new Date().toISOString(),lines:[]}
  if (new Set(lines.map(line => line.variantId)).size !== lines.length) throw new Error('Tekrarlı varyant.')
  for (const item of lines) {
    const line:OrderLine = {...item,id:crypto.randomUUID(),allocated:0}
    function reserve(variantId:string,quantity:number) {
      const variant = data.catalog.variants.find(v => v.id === variantId)
      const product = data.catalog.products.find(p => p.id === variant?.productId)
      if (!product || product.active === false || (variantId === item.variantId && product.kind !== 'finished') ||
          !Number.isFinite(quantity) || quantity <= 0 || round(quantity) !== quantity ||
          (['adet','paket','panel'].includes(product.unit) && !Number.isSafeInteger(quantity)))
        throw new Error('Ürün veya miktar geçersiz.')
      const amount = Math.min(quantity,balance(events,warehouseId,variantId).available)
      events.unshift({id:crypto.randomUUID(),orderLineId:line.id,kind:'reserve',requestId:crypto.randomUUID(),
        reference:'order-line:'+line.id,quantity,warehouseId,variantId,physicalDelta:0,reservedDelta:amount,
        createdAt:order.createdAt})
      return amount
    }
    if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0 || Number(item.unitPrice.toFixed(2)) !== item.unitPrice)
      throw new Error('Birim fiyat geçersiz.')
    line.allocated = reserve(item.variantId,item.quantity)
    const need = round(item.quantity-line.allocated)
    if (need > 0) {
      const latest = (kind:string) => data.versions.filter(v => v.variantId === item.variantId && v.kind === kind)
        .sort((a,b) => b.version-a.version)[0]?.id
      line.bomId = latest('bom')
      line.routeId = latest('route')
      if (line.bomId) parts(data,line.bomId,need,reserve)
    }
    order.lines.push(line)
  }
  return order
}

export function createOrderStore(client:SupabaseClient|null, organizationId:string, parties:PartyStore,
  stock:StockStore, production:ProductionStore, demoStarted = new Map<string,number>()):OrderStore {
  const demo = new Map<string,{input:string,order:Order}>()
  async function history():Promise<Order[]> {
    if (!client) return structuredClone([...demo.values()].reverse().map(({order}) => ({
      ...order,lines:order.lines.map(line=>({...line,started:demoStarted.get(line.id) ?? 0}))
    })))
    const rows:Order[] = []
    for (;;) {
      const {data} = await client.from('orders').select(
        'id,closedReason:closed_reason,replacementId:replacement_id,requestId:request_id,customerId:customer_id,warehouseId:warehouse_id,address,dueDate:due_date,createdAt:created_at,lines:order_lines(id,variantId:variant_id,quantity,unitPrice:unit_price,allocated,bomId:bom_id,routeId:route_id,batches:production_batches(quantity))'
      ).eq('organization_id',organizationId).order('created_at',{ascending:false}).order('id')
        .order('position',{referencedTable:'order_lines'}).range(rows.length,rows.length+499).throwOnError()
      for (const row of data) rows.push({...row,lines:row.lines.map(({batches,...line}) => ({
        ...line,started:batches.reduce((n,b)=>n+b.quantity,0),
      }))})
      if (data.length < 500) return rows
    }
  }
  async function list():Promise<OrderData> {
    const orders = await history()
    const [rows,inventory,recipes] = await Promise.all([parties.list(),stock.list(),production.list()])
    return {...inventory,customers:rows.filter(row => row.kind === 'customer'),versions:recipes.versions,
      orders:orders.filter(o=>!o.closedReason),archived:orders.filter(o=>o.closedReason)}
  }
  const linked = new Set<string>()
  const changes = new Map<string,{signature:string,id:string}>()
  return {demo:!client,list,markLinked(id){linked.add(id)},
    async change(orderId,reason,requestId,replacement) {
      reason = reason.trim()
      if (!reason || !requestId) throw Error('Gerekçe gerekli.')
      if (client) {
        const {data,error} = await client.rpc('change_sales_order',{p_organization_id:organizationId,
          p_order_id:orderId,p_request_id:requestId,p_reason:reason,p_replacement:replacement??null})
        if (error) throw Error('Sipariş değiştirilemedi. Bağlı işlemleri kontrol edin.')
        return data
      }
      if (!stock.demoTransaction) throw Error('Stok bağlantısı eksik.')
      const state = await list()
      return stock.demoTransaction(events=>{
        const signature = JSON.stringify([orderId,reason,replacement && [replacement.address,
          replacement.dueDate,replacement.lines.map(l=>[l.variantId,l.quantity,l.unitPrice])]])
        const prior = changes.get(requestId)
        if (prior) {
          if (prior.signature!==signature) throw Error('İstek içeriği değişti.')
          return prior.id
        }
        const original = [...demo.values()].find(r=>r.order.id===orderId)?.order
        if (!original || original.closedReason || original.lines.some(l=>linked.has(l.id)||demoStarted.get(l.id)))
          throw Error('Sipariş kapalı veya bağlı işlem var.')
        for (const line of original.lines) {
          const rows = events.filter(e=>e.orderLineId===line.id)
          for(const variantId of new Set(rows.map(e=>e.variantId))) {
            const warehouseId = original.warehouseId
            const quantity = balance(rows,warehouseId,variantId).reserved
            if (quantity>0) events.unshift({id:crypto.randomUUID(),requestId:crypto.randomUUID(),
              orderLineId:line.id,kind:'release',variantId,warehouseId,quantity,reason,reference:'order-line:'+line.id,
              physicalDelta:0,reservedDelta:-quantity,createdAt:new Date().toISOString()})
          }
        }
        if (replacement) {
          const input = {...replacement,customerId:original.customerId,warehouseId:original.warehouseId,requestId:crypto.randomUUID()}
          const next = approveDemo(state,input,events)
          demo.set(input.requestId,{input:JSON.stringify(input),order:next})
          original.replacementId = next.id
        }
        original.closedReason = reason
        const id = original.replacementId??original.id
        changes.set(requestId,{signature,id})
        return id
      })
    },
    async approve(input) {
    if (client) {
      const {data,error} = await client.rpc('approve_sales_order',{
        p_organization_id:organizationId,p_request_id:input.requestId,p_customer_id:input.customerId,
        p_warehouse_id:input.warehouseId,p_address:input.address.trim(),p_due_date:input.dueDate,p_lines:input.lines,
      })
      if (error) throw new Error('Sipariş doğrulanamadı. Müşteri, stok ve reçete bilgilerini kontrol edin.')
      return data
    }
    if (!stock.demoTransaction) throw new Error('Demo stok bağlantısı eksik.')
    const state = await list()
    return stock.demoTransaction(events => {
      const prior = demo.get(input.requestId)
      const key = JSON.stringify(input)
      if (prior) {
        if (prior.input !== key) throw new Error('Aynı istek farklı içerikle gönderildi.')
        return prior.order.id
      }
      const order = approveDemo(state,input,events)
      demo.set(input.requestId,{input:key,order})
      return order.id
    })
  }}
}
