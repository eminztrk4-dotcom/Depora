import type { SupabaseClient } from '@supabase/supabase-js'
import type { OrderStore } from './orderStore.ts'
import { calculate, type Snapshot } from './domain/cost.ts'

type Report = {id:string,lineId:string,snapshot:Snapshot,createdAt:string}
export type CostStore = {
  list():Promise<{lines:{id:string,label:string,sale:string}[],reports:Report[]}>
  save(lineId:string,snapshot:Snapshot,id:string):Promise<void>
}

export function createCostStore(client:SupabaseClient|null,org:string,orders:OrderStore):CostStore {
  const local:Report[] = []
  async function lines() {
    const data = await orders.list()
    return data.orders.flatMap(o=>o.lines.map(l=>{
      const sku = data.catalog.variants.find(v=>v.id===l.variantId)?.sku
      return {id:l.id,label:[o.id,sku??l.variantId,l.quantity+' adet',l.id].join(' · '),
        sale:(l.unitPrice*l.quantity).toFixed(2)}
    }))
  }
  return {
    async list() {
      const items = await lines()
      if (!client) return {lines:items,reports:structuredClone(local)}
      const reports:Report[] = []
      for (;;) {
        const last = reports.at(-1)
        const query = client.from('cost_reports').select('id,lineId:line_id,snapshot,createdAt:created_at')
          .eq('organization_id',org).order('created_at',{ascending:false}).order('id')
        if (last) query.or('created_at.lt.'+last.createdAt+
          ',and(created_at.eq.'+last.createdAt+',id.gt.'+last.id+')')
        const {data,error} = await query.limit(500)
        if (error) throw Error('Maliyet geçmişi alınamadı.')
        if (!data.length) break
        reports.push(...data as Report[])
      }
      return {lines:items,reports}
    },
    async save(lineId,input,id) {
      const snapshot = structuredClone(input)
      calculate(snapshot.plan,snapshot.sale)
      calculate(snapshot.actual,snapshot.sale)
      if (!(await lines()).some(l=>l.id===lineId)) throw Error('Sipariş satırı bulunamadı.')
      if (!client) {
        if (local.some(r=>r.id===id)) throw Error('Bu rapor zaten kayıtlı.')
        orders.markLinked?.(lineId)
        local.unshift({lineId,snapshot,id,createdAt:new Date().toISOString()})
        return
      }
      const {error} = await client.from('cost_reports').insert({id,organization_id:org,line_id:lineId,snapshot})
      if (error) throw Error('Maliyet raporu kaydedilemedi.')
    }
  }
}
