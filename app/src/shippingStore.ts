import type { SupabaseClient } from '@supabase/supabase-js'
import type { OrderStore } from './orderStore.ts'
import type { BatchStore } from './batchStore.ts'
import type { StockStore, StockEvent } from './stockStore.ts'
import { isOrderFullyDelivered } from './domain/shipping.ts'

export type Parcel = {groupNo:number,name:string,loaded:boolean}
export type DeliveryKind = 'delivered'|'damaged'|'rejected'|'missing'|'returned'
export type ShipmentInput = {requestId:string,lineId:string,vehicle:string,quantity:number,packages:Parcel[]}
export type Delivery = {kind:DeliveryKind,quantity:number,reason:string,createdAt:string}
export type Shipment = ShipmentInput & {id:string,createdAt:string,dispatchedAt?:string,events:Delivery[]}
export type ShippingData = {
  lines:{id:string,orderId:string,customer:string,product:string,address:string,quantity:number,
    available:number,delivered:number,closed:boolean}[]
  batches:{id:string,lineId:string,available:number}[]
  shipments:Shipment[]
}
export type ShippingStore = {
  demo:boolean
  list():Promise<ShippingData>
  accept(batchId:string,quantity:number,requestId:string):Promise<string>
  prepare(input:ShipmentInput):Promise<string>
  dispatch(id:string,packages:Parcel[]):Promise<string>
  deliver(id:string,kind:DeliveryKind,quantity:number,reason:string,requestId:string):Promise<string>
}
type Receipt = {batchId:string,quantity:number}
function positive(n:number) {
  if (!Number.isSafeInteger(n) || n<=0) throw new Error('Pozitif tam adet girin.')
}
function delivered(s:Shipment) {
  return s.events.reduce((n,e)=>n+(e.kind==='delivered'?e.quantity:e.kind==='returned'?-e.quantity:0),0)
}
function validatePackages(quantity:number,packages:Parcel[]) {
  const groups = new Map<number,Set<string>>()
  for (const parcel of packages) {
    positive(parcel.groupNo)
    const names = groups.get(parcel.groupNo) ?? new Set<string>()
    const name = parcel.name.trim().toLocaleLowerCase('tr-TR')
    if (!name || parcel.groupNo>quantity || names.has(name)) throw new Error('Koli adı veya grubu geçersiz.')
    names.add(name)
    groups.set(parcel.groupNo,names)
  }
  if (groups.size!==quantity) throw new Error('Her ürün için bir paket grubu gerekli.')
}

export function createShippingStore(client:SupabaseClient|null,org:string,orders:OrderStore,
  production:BatchStore,stock:StockStore):ShippingStore {
  const shipments:Shipment[] = [], receipts:Receipt[] = []
  const requests = new Map<string,{key:string,id:string}>()
  const scope = {p_organization_id:org}
  async function rpc(name:string,params:Record<string,unknown>) {
    if (!client) throw new Error('Bağlantı yok.')
    const {data} = await client.rpc(name,{...scope,...params}).throwOnError()
    return data as string
  }
  async function rows<T>(table:string,fields:string) {
    const result:T[] = []
    if (!client) return result
    for (;;) {
      const {data} = await client.from(table).select(fields).eq('organization_id',org).order('id')
        .range(result.length,result.length+499).throwOnError()
      result.push(...data as unknown as T[])
      if (data.length<500) return result
    }
  }
  async function list():Promise<ShippingData> {
    const [data,work,trips,accepted] = await Promise.all([orders.list(),production.list(),
      client ? rows<Shipment>('shipments','id,requestId:request_id,lineId:order_line_id,vehicle,quantity,packages,createdAt:created_at,dispatchedAt:dispatched_at,events:delivery_events(kind,quantity,reason,createdAt:created_at)') : structuredClone(shipments),
      client ? rows<Receipt>('finished_receipts','batchId:batch_id,quantity') : structuredClone(receipts)])
    const received = (id:string) => accepted.reduce((n,r)=>n+(r.batchId===id?r.quantity:0),0)
    const batches = work.batches.map(b=>({id:b.id,lineId:b.lineId,available:(b.steps.at(-1)?.good ?? 0)-received(b.id)}))
    const lines = data.orders.flatMap(o=>{
      const customer = data.customers.find(c=>c.id===o.customerId)?.name ?? o.customerId
      const items = o.lines.map(l=>{
        const v = data.catalog.variants.find(v=>v.id===l.variantId)
        const product = [data.catalog.products.find(p=>p.id===v?.productId)?.name,v?.label,v?.sku].join(' · ')
        const prepared = trips.filter(t=>t.lineId===l.id)
        const ready = work.batches.filter(b=>b.lineId===l.id).reduce((n,b)=>n+received(b.id),l.allocated)
        return {id:l.id,orderId:o.id,customer,product,address:o.address,quantity:l.quantity,
          available:ready-prepared.reduce((n,t)=>n+t.quantity,0),delivered:prepared.reduce((n,t)=>n+delivered(t),0)}
      })
      const closed = isOrderFullyDelivered(items.map(i=>({ordered:i.quantity,delivered:i.delivered})))
      return items.map(i=>({...i,closed}))
    })
    return {lines,batches,shipments:trips.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))}
  }

  let queue = Promise.resolve()
  function transact(request:string,key:string,fn:()=>Promise<string>) {
    const result = queue.then(async()=>{
      const prior = requests.get(request)
      if (prior && prior.key!==key) throw new Error('İstek içeriği değişti.')
      if (prior) return prior.id
      const id = await fn()
      requests.set(request,{key,id})
      return id
    })
    queue = result.then(()=>{},()=>{})
    return result
  }
  async function move(lineId:string,quantity:number,ref:string,enter:boolean) {
    const data = await orders.list()
    const order = data.orders.find(o=>o.lines.some(l=>l.id===lineId))
    const line = order?.lines.find(l=>l.id===lineId)
    if (!line || !order || !stock.demoTransaction) throw new Error('Sipariş bulunamadı.')
    await stock.demoTransaction(events=>{
      const reserved = events.reduce((n,e)=>n+(e.orderLineId===lineId && e.variantId===line.variantId?e.reservedDelta:0),0)
      if (!enter && quantity>reserved) throw new Error('Ayrılmış mamul yetersiz.')
      const common = {warehouseId:order.warehouseId,variantId:line.variantId,quantity,createdAt:new Date().toISOString()}
      const physical:StockEvent = {...common,id:crypto.randomUUID(),requestId:crypto.randomUUID(),reference:ref,
        kind:enter?'receipt':'issue',physicalDelta:enter?quantity:-quantity,reservedDelta:0}
      const allocation:StockEvent = {...common,id:crypto.randomUUID(),requestId:crypto.randomUUID(),reference:'order-line:'+lineId,
        orderLineId:lineId,kind:enter?'reserve':'release',physicalDelta:0,reservedDelta:enter?quantity:-quantity}
      events.unshift(...(enter?[allocation,physical]:[physical,allocation]))
    })
  }
  return {
    demo:!client,list,
    async accept(batchId,quantity,requestId) {
      if (client) return rpc('accept_finished',{p_batch_id:batchId,p_quantity:quantity,p_request_id:requestId})
      return transact(requestId,JSON.stringify(['accept',batchId,quantity]),async()=>{
        positive(quantity)
        const batch = (await list()).batches.find(b=>b.id===batchId)
        if (!batch || quantity>batch.available) throw new Error('Sağlam miktar yetersiz.')
        const id = crypto.randomUUID()
        await move(batch.lineId,quantity,'finished:'+id,true)
        receipts.push({batchId,quantity})
        return id
      })
    },
    async prepare(input) {
      if (client) return rpc('prepare_shipment',{p_order_line_id:input.lineId,p_request_id:input.requestId,
        p_vehicle:input.vehicle,p_quantity:input.quantity,p_packages:input.packages})
      return transact(input.requestId,JSON.stringify(input),async()=>{
        positive(input.quantity)
        const line = (await list()).lines.find(l=>l.id===input.lineId)
        if (!line || !input.vehicle.trim() || input.quantity>line.available) throw new Error('Sevke uygun miktar yetersiz.')
        validatePackages(input.quantity,input.packages)
        const id = crypto.randomUUID()
        orders.markLinked?.(input.lineId)
        shipments.unshift({...structuredClone(input),id,events:[],createdAt:new Date().toISOString()})
        return id
      })
    },
    async dispatch(id,packages) {
      if (client) return rpc('dispatch_shipment',{p_shipment_id:id,p_packages:packages})
      return transact('dispatch:'+id,JSON.stringify(packages),async()=>{
        const trip = shipments.find(t=>t.id===id)
        if (!trip || trip.packages.length!==packages.length || packages.some((p,i)=>!p.loaded ||
          p.groupNo!==trip.packages[i].groupNo || p.name!==trip.packages[i].name)) throw new Error('Koli listesi eksik veya farklı.')
        await move(trip.lineId,trip.quantity,'shipment:'+id,false)
        trip.packages=structuredClone(packages)
        trip.dispatchedAt=new Date().toISOString()
        return id
      })
    },
    async deliver(id,kind,quantity,reason,requestId) {
      if (client) return rpc('record_delivery',{p_shipment_id:id,p_kind:kind,p_quantity:quantity,p_reason:reason,p_request_id:requestId})
      return transact(requestId,JSON.stringify([id,kind,quantity,reason]),async()=>{
        positive(quantity)
        const trip = shipments.find(t=>t.id===id)
        if (!trip?.dispatchedAt || (kind!=='delivered' && !reason.trim())) throw new Error('Sevk ve gerekçe gerekli.')
        const left = trip.quantity-trip.events.reduce((n,e)=>n+(e.kind==='returned'?0:e.quantity),0)
        if (quantity>(kind==='returned'?delivered(trip):left)) throw new Error('Sefer miktarı aşıldı.')
        trip.events.push({kind,quantity,reason,createdAt:new Date().toISOString()})
        return crypto.randomUUID()
      })
    },
  }
}
