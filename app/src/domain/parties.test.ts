import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addSingleParty, applyPartyImport, previewPartyImport, type Party } from './parties.ts'

describe('parties & import (AK-01)', () => {
  const initial: Party[] = [
    { id: 'customer-mus-001', kind: 'customer', code: 'MUS-001', name: 'İnegöl Salon' },
  ]

  it('AK-01: flags missing unit, duplicate code, and invalid quantity without mutating state', () => {
    const csv = [
      'kod;ad;birim;adet',
      'MUS-002;Bursa Concept;adet;5',
      'MUS-003;Eksik Birim;;2',
      'MUS-002;Mükerrer Dosya;adet;1',
      'MUS-004;Negatif Adet;adet;-3',
      'MUS-005;Metin Adet;adet;abc',
      'MUS-001;Zaten Var;adet;1',
    ].join('\n')

    const snapshot = structuredClone(initial)
    const preview = previewPartyImport(csv, initial, 'customer')

    assert.deepEqual(initial, snapshot)
    assert.equal(preview.validCount, 1)
    assert.equal(preview.duplicateCount, 1)
    assert.equal(preview.errorCount, 4)

    const byRow = new Map(preview.rows.map(r => [r.rowNumber, r]))
    assert.equal(byRow.get(2)?.status, 'valid')
    assert.ok(byRow.get(3)?.reasons.includes('Eksik birim'))
    assert.ok(byRow.get(4)?.reasons.includes('Dosya içinde mükerrer kod'))
    assert.ok(byRow.get(5)?.reasons.includes('Geçersiz adet'))
    assert.ok(byRow.get(6)?.reasons.includes('Geçersiz adet'))
    assert.equal(byRow.get(7)?.status, 'duplicate')
  })

  it('re-applying the same import creates zero duplicate records', () => {
    const csv = 'code,name,unit,quantity\nMUS-010,Yıldız Mobilya,adet,4\nMUS-011,Kuzey Mobilya,adet,2'
    const firstPreview = previewPartyImport(csv, initial, 'customer')
    const firstApply = applyPartyImport(firstPreview, initial)

    assert.equal(firstApply.addedCount, 2)
    assert.equal(firstApply.parties.length, 3)

    const secondApply = applyPartyImport(firstPreview, firstApply.parties)
    assert.equal(secondApply.addedCount, 0)
    assert.equal(secondApply.skippedDuplicateCount, 2)
    assert.equal(secondApply.parties.length, 3)

    const rePreview = previewPartyImport(csv, firstApply.parties, 'customer')
    assert.equal(rePreview.validCount, 0)
    assert.equal(rePreview.duplicateCount, 2)
  })

  it('keeps customer and supplier codes isolated by kind', () => {
    const result = addSingleParty(initial, {
      kind: 'supplier',
      code: 'MUS-001',
      name: 'MDF Tedarikçisi',
    })
    assert.equal(result.error, undefined)
    assert.equal(result.parties.length, 2)

    const dup = addSingleParty(result.parties, {
      kind: 'customer',
      code: 'mus-001',
      name: 'Tekrar Müşteri',
    })
    assert.equal(dup.error, 'Bu kod zaten kayıtlı.')
    assert.equal(dup.parties.length, 2)
  })

  it('rejects missing header columns clearly', () => {
    const preview = previewPartyImport('isim;telefon\nDeneme;123', initial, 'customer')
    assert.ok(preview.headerError)
    assert.equal(preview.rows.length, 0)
  })
})
