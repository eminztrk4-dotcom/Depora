import type { SupabaseClient } from '@supabase/supabase-js'
import type { Party } from './domain/parties'

export interface PartyStore {
  demo?: boolean
  list(): Promise<Party[]>
  insert(rows: Party[]): Promise<Party[]>
  update(row: Party): Promise<Party>
}

const fields = 'id,kind,code,name,unit,phone,note,active'
const pageSize = 500

function read(row: Party): Party {
  return { ...row, unit: row.unit ?? undefined, phone: row.phone ?? undefined, note: row.note ?? undefined }
}

export function createPartyStore(client: SupabaseClient, organizationId: string): PartyStore {
  return {
    async list() {
      const rows: Party[] = []
      for (;;) {
        const { data } = await client.from('parties').select(fields)
          .eq('organization_id', organizationId).order('id')
          .range(rows.length, rows.length + pageSize - 1).throwOnError()
        rows.push(...data.map(read))
        if (data.length < pageSize) return rows
      }
    },
    async insert(rows) {
      if (!rows.length) return []
      if (rows.length > pageSize) throw new Error('Tek seferde en fazla 500 kart aktarın.')
      const payload = rows.map(row => ({
        organization_id: organizationId, kind: row.kind, code: row.code.trim(),
        name: row.name.trim(), unit: row.unit || null,
        phone: row.phone || null, note: row.note || null,
      }))
      // Eşzamanlı içe aktarımlarda mevcut kartı değiştirme.
      const { data } = await client.from('parties').upsert(payload, {
        onConflict: 'organization_id,kind,code_key', ignoreDuplicates: true,
      }).select(fields).throwOnError()
      return data.map(read)
    },
    async update(row) {
      const { data } = await client.from('parties').update({
        name: row.name.trim(), phone: row.phone || null, note: row.note || null,
        active: row.active ?? true,
      }).eq('organization_id', organizationId).eq('id', row.id)
        .select(fields).single().throwOnError()
      return read(data)
    },
  }
}


export function demoParties(initial: Party[]): PartyStore {
  let rows = structuredClone(initial)
  return {
    demo:true,
    async list() { return structuredClone(rows) },
    async insert(items) { rows = [...rows,...items]; return items },
    async update(item) { rows = rows.map(row => row.id === item.id ? item : row); return item },
  }
}
