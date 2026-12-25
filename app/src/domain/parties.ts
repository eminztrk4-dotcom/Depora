export type PartyKind = 'customer' | 'supplier'

export type Party = {
  active?: boolean
  id: string
  kind: PartyKind
  code: string
  name: string
  unit?: string
  phone?: string
  note?: string
}

export type ImportRowStatus = 'valid' | 'duplicate' | 'error'

export type ImportPreviewRow = {
  rowNumber: number
  code: string
  name: string
  unit: string
  quantity: string
  phone: string
  note: string
  status: ImportRowStatus
  reasons: string[]
}

export type ImportPreviewResult = {
  kind: PartyKind
  rows: ImportPreviewRow[]
  validCount: number
  duplicateCount: number
  errorCount: number
  headerError?: string
}

export type ImportApplyResult = {
  parties: Party[]
  addedCount: number
  skippedDuplicateCount: number
  rejectedCount: number
}

const normalizeCode = (value: string) => value.trim().toLocaleLowerCase('tr-TR')
const partyKey = (kind: PartyKind, code: string) => `${kind}:${normalizeCode(code)}`

export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const firstLine = text.split(/\r?\n/).find(line => line.trim().length > 0) ?? ''
  const counts: Array<[';' | ',' | '\t', number]> = [
    [';', (firstLine.match(/;/g) ?? []).length],
    [',', (firstLine.match(/,/g) ?? []).length],
    ['\t', (firstLine.match(/\t/g) ?? []).length],
  ]
  counts.sort((a, b) => b[1] - a[1])
  return counts[0][1] > 0 ? counts[0][0] : ';'
}

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const delimiter = detectDelimiter(clean)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(field.trim())
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(field.trim())
      field = ''
      if (row.some(cell => cell.length > 0)) rows.push(row)
      row = []
    } else {
      field += ch
    }
  }

  row.push(field.trim())
  if (row.some(cell => cell.length > 0)) rows.push(row)
  return rows
}

const headerAliases: Record<string, 'code' | 'name' | 'unit' | 'quantity' | 'phone' | 'note'> = {
  code: 'code',
  kod: 'code',
  name: 'name',
  ad: 'name',
  unvan: 'name',
  isim: 'name',
  unit: 'unit',
  birim: 'unit',
  quantity: 'quantity',
  qty: 'quantity',
  adet: 'quantity',
  miktar: 'quantity',
  phone: 'phone',
  telefon: 'phone',
  note: 'note',
  not: 'note',
}

function parsePositiveNumber(raw: string): number | null {
  const normalized = raw.replace(',', '.').trim()
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null
  const num = Number(normalized)
  return Number.isFinite(num) && num > 0 ? num : null
}

/**
 * Pure preview validator for customer/supplier CSV imports (AK-01).
 * Never mutates the existing records array.
 */
export function previewPartyImport(
  text: string,
  existing: Party[],
  kind: PartyKind,
): ImportPreviewResult {
  const matrix = parseCsv(text)
  if (matrix.length === 0) {
    return {
      kind,
      rows: [],
      validCount: 0,
      duplicateCount: 0,
      errorCount: 0,
      headerError: 'İçe aktarılacak veri bulunamadı.',
    }
  }

  const headerCells = matrix[0].map(cell => cell.toLocaleLowerCase('tr-TR').trim())
  const colIndex: Partial<Record<'code' | 'name' | 'unit' | 'quantity' | 'phone' | 'note', number>> = {}
  headerCells.forEach((cell, idx) => {
    const mapped = headerAliases[cell]
    if (mapped && colIndex[mapped] === undefined) colIndex[mapped] = idx
  })

  if (colIndex.code === undefined || colIndex.name === undefined) {
    return {
      kind,
      rows: [],
      validCount: 0,
      duplicateCount: 0,
      errorCount: 0,
      headerError: 'Başlık satırında "kod" (code) ve "ad" (name) sütunları bulunmalıdır.',
    }
  }

  const hasUnitCol = colIndex.unit !== undefined
  const hasQtyCol = colIndex.quantity !== undefined
  const existingKeys = new Set(existing.map(item => partyKey(item.kind, item.code)))
  const seenInFile = new Set<string>()
  const rows: ImportPreviewRow[] = []

  let validCount = 0
  let duplicateCount = 0
  let errorCount = 0

  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r]
    const get = (col: 'code' | 'name' | 'unit' | 'quantity' | 'phone' | 'note') => {
      const i = colIndex[col]
      return i === undefined ? '' : (cells[i] ?? '').trim()
    }

    const code = get('code')
    const name = get('name')
    const unit = get('unit')
    const quantity = get('quantity')
    const phone = get('phone')
    const note = get('note')
    const reasons: string[] = []
    let status: ImportRowStatus = 'valid'

    if (!code) reasons.push('Eksik kod')
    if (!name) reasons.push('Eksik ad / unvan')
    if (hasUnitCol && !unit) reasons.push('Eksik birim')
    if (hasQtyCol && quantity && parsePositiveNumber(quantity) === null) {
      reasons.push('Geçersiz adet')
    } else if (hasQtyCol && !quantity) {
      reasons.push('Eksik adet')
    }

    const key = code ? partyKey(kind, code) : ''
    if (key) {
      if (seenInFile.has(key)) {
        reasons.push('Dosya içinde mükerrer kod')
      } else {
        seenInFile.add(key)
      }
    }

    if (reasons.length > 0) {
      status = 'error'
      errorCount++
    } else if (key && existingKeys.has(key)) {
      status = 'duplicate'
      reasons.push('Mevcut kayıtla aynı kod (atlanacak)')
      duplicateCount++
    } else {
      validCount++
    }

    rows.push({
      rowNumber: r + 1,
      code,
      name,
      unit,
      quantity,
      phone,
      note,
      status,
      reasons,
    })
  }

  return { kind, rows, validCount, duplicateCount, errorCount }
}

/**
 * Idempotently applies validated preview rows onto the current list.
 * Re-applying the same preview or re-importing existing codes creates zero duplicates.
 */
export function applyPartyImport(preview: ImportPreviewResult, existing: Party[]): ImportApplyResult {
  const existingKeys = new Set(existing.map(item => partyKey(item.kind, item.code)))
  const added: Party[] = []
  let skippedDuplicateCount = 0
  let rejectedCount = 0

  for (const row of preview.rows) {
    if (row.status === 'error') {
      rejectedCount++
      continue
    }
    const key = partyKey(preview.kind, row.code)
    if (row.status === 'duplicate' || existingKeys.has(key)) {
      skippedDuplicateCount++
      continue
    }
    existingKeys.add(key)
    added.push({
      id: `${preview.kind}-${normalizeCode(row.code)}`,
      kind: preview.kind,
      code: row.code,
      name: row.name,
      unit: row.unit || undefined,
      phone: row.phone || undefined,
      note: row.note || undefined,
    })
  }

  return {
    parties: [...existing, ...added],
    addedCount: added.length,
    skippedDuplicateCount,
    rejectedCount,
  }
}

export function addSingleParty(
  existing: Party[],
  input: { kind: PartyKind; code: string; name: string; phone?: string; note?: string },
): { parties: Party[]; error?: string } {
  const code = input.code.trim()
  const name = input.name.trim()
  if (!code) return { parties: existing, error: 'Kod zorunludur.' }
  if (!name) return { parties: existing, error: 'Ad / unvan zorunludur.' }
  const key = partyKey(input.kind, code)
  if (existing.some(item => partyKey(item.kind, item.code) === key)) {
    return { parties: existing, error: 'Bu kod zaten kayıtlı.' }
  }
  return {
    parties: [
      ...existing,
      {
        id: `${input.kind}-${normalizeCode(code)}`,
        kind: input.kind,
        code,
        name,
        phone: input.phone?.trim() || undefined,
        note: input.note?.trim() || undefined,
      },
    ],
  }
}

export const sampleImportCsv = `kod;ad;birim;adet;telefon
MUS-002;Bursa Ev Concept;adet;5;0224 000 00 02
MUS-003;Eksik Birim Mobilya;;2;0224 000 00 03
MUS-002;Tekrar Eden Kod;adet;1;0224 000 00 04
MUS-004;Negatif Adet Ltd;adet;-3;0224 000 00 05
MUS-001;Mevcut Kayıt Örneği;adet;1;0224 000 00 01`
