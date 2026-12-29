import type { SupabaseClient } from '@supabase/supabase-js'
import { planLine, type OrderStore } from './orderStore.ts'
import type { StockStore } from './stockStore.ts'

export type Plan = {lineId:string,customer:string,product:string,dueDate:string,production:number,
  started:number,remaining:number,plannable:number,warning?:string}
export type Work = {id:string,position:number,name:string,target:number,started:number,good:number,available:number,assigned?:boolean}
export type Batch = {id:string,lineId:string,quantity:number,createdAt:string,steps:Work[]}
export type BatchData = {plans:Plan[],batches:Batch[]}
export type BatchStore = {
  demo:boolean
  list():Promise<BatchData>
  start(lineId:string,quantity:number,requestId:string):Promise<string>
  report(workId:string,kind:'start'|'good',quantity:number,requestId:string):Promise<string>
}

function updateLimits(batch:Batch) {
  batch.steps.forEach((step,i) => {
    step.available = (i ? batch.steps[i-1].good : batch.quantity)-step.started
  })
  return batch
}

export function createBatchStore(client:SupabaseClient|null,organizationId:string,orders:OrderStore,
  stock:StockStore,started:Map<string,number>, assignments=new Map<string,string>()):BatchStore {
  const demo:Batch[] = []
  const requests = new Map<string,{signature:string,id:string}>()
  function prior(key:string,signature:string) {
    const result = requests.get(key)
    if (result && result.signature!==signature) throw new Error('İstek içeriği değişti.')
    return result?.id
  }
  async function history() {
    if (!client) return structuredClone(demo).map(b=>({...b,steps:b.steps.map(step=>({...step,assigned:assignments.has(step.id)}))}))
    const rows:Batch[] = []
    for (;;) {
      const {data} = await client.from('production_batches').select(
        'id,lineId:order_line_id,quantity,createdAt:created_at,steps:work_orders(*,events:work_events(kind,quantity))'
      ).eq('organization_id',organizationId).order('created_at',{ascending:false}).order('id')
        .range(rows.length,rows.length+499).throwOnError()
      for (const row of data) rows.push(updateLimits({...row,steps:row.steps.sort((a,b)=>a.position-b.position)
        .map(({events,...step})=>{
          const sum = (kind:string) => events.reduce((n:number,e:{kind:string,quantity:number})=>e.kind===kind ? n+e.quantity : n,0)
          return {id:step.id,name:step.name,target:step.target,position:step.position,assigned:!!step.worker_id,started:sum('start'),good:sum('good'),available:0}
        })}))
      if (data.length<500) return rows
    }
  }
  return {
    demo:!client,
    async list() {
      const [data,batches] = await Promise.all([orders.list(),history()])
      const plans:Plan[] = []
      for (const order of data.orders) for (const line of order.lines) {
        const v = data.catalog.variants.find(v=>v.id===line.variantId)
        const p = data.catalog.products.find(p=>p.id===v?.productId)
        const {production,remaining,plannable} = planLine(data,order,line)
        if (!production) continue
        const warning = !line.bomId ? 'Onaylı reçete yok.' : !line.routeId ? 'Onaylı rota yok.' :
          p?.active===false ? 'Ürün pasif.' : undefined
        plans.push({lineId:line.id,customer:data.customers.find(c=>c.id===order.customerId)?.name ?? order.customerId,
          product:[p?.name,v?.label,v?.sku].join(' · '),dueDate:order.dueDate,production,started:line.started ?? 0,
          remaining,plannable:warning ? 0 : Math.floor(plannable),warning})
      }
      return {plans:plans.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)),batches}
    },
    async start(lineId,quantity,requestId) {
      if (client) {
        const {data,error} = await client.rpc('start_batch',{p_organization_id:organizationId,
          p_request_id:requestId,p_order_line_id:lineId,p_quantity:quantity})
        if (error) throw new Error('Parti başlatılamadı. Malzeme ve kalan miktarı kontrol edin.')
        return data
      }
      const state = await orders.list()
      if (!stock.demoTransaction) throw new Error('Stok bağlantısı eksik.')
      return stock.demoTransaction(events=>{
        const signature = JSON.stringify([lineId,quantity])
        const previous = prior(requestId,signature)
        if (previous) return previous
        const order = state.orders.find(o=>o.lines.some(l=>l.id===lineId))
        const line = order?.lines.find(l=>l.id===lineId)
        const route = state.versions.find(v=>v.id===line?.routeId)?.payload.steps
        if (!order || !line || !route?.length || !line.bomId || !Number.isSafeInteger(quantity) || quantity<=0)
          throw new Error('Sipariş, reçete, rota veya adet geçersiz.')
        const already = started.get(lineId) ?? 0
        const plan = planLine({...state,events},order,{...line,started:already},quantity)
        if (quantity>plan.remaining || plan.plannable<quantity) throw new Error('Yeterli malzeme veya açık miktar yok.')
        const id = crypto.randomUUID()
        const createdAt = new Date().toISOString()
        for (const {variantId,allocated} of plan.materials) {
          if (!allocated) continue
          const common = {createdAt,variantId,warehouseId:order.warehouseId,quantity:allocated}
          events.unshift({...common,id:crypto.randomUUID(),requestId:crypto.randomUUID(),orderLineId:lineId,
            kind:'release',reference:'order-line:'+lineId,physicalDelta:0,reservedDelta:-allocated})
          events.unshift({...common,id:crypto.randomUUID(),requestId:crypto.randomUUID(),
            kind:'issue',reference:'batch:'+id,physicalDelta:-allocated,reservedDelta:0})
        }
        demo.unshift({id,lineId,quantity,createdAt,steps:route.map((name,i)=>({
          name,id:crypto.randomUUID(),position:i+1,target:quantity,started:i===0?quantity:0,good:0,available:0,
        }))})
        started.set(lineId,already+quantity)
        requests.set(requestId,{signature,id})
        return id
      })
    },
    async report(workId,kind,quantity,requestId) {
      if (client) {
        const {data,error} = await client.rpc('report_work',{p_organization_id:organizationId,
          p_request_id:requestId,p_work_order_id:workId,p_kind:kind,p_quantity:quantity})
        if (error) throw new Error('İş emri miktarı doğrulanamadı.')
        return data
      }
      const signature = JSON.stringify([workId,kind,quantity])
      const previous = prior(requestId,signature)
      if (previous) return previous
      if (kind==='good' && assignments.has(workId)) throw new Error('Atanan çalışan bildirmeli.')
      const batch = demo.find(b=>b.steps.some(s=>s.id===workId))
      const work = batch?.steps.find(s=>s.id===workId)
      if (!batch || !work || !Number.isSafeInteger(quantity) || quantity<=0 ||
          quantity>(kind==='start'?work.available:work.started-work.good)) throw new Error('Aktarılabilir miktar aşıldı.')
      if (kind==='start') work.started+=quantity
      else work.good+=quantity
      updateLimits(batch)
      const id = crypto.randomUUID()
      requests.set(requestId,{id,signature})
      return id
    },
  }
}
