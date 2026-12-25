import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { calculateNetRequirements, freezeBomVersion, hasBomCycle, type BomVersion } from './bom.ts'

describe('BOM: semi-finished, cycles, and snapshots (Sprint 06)', () => {
  it('UR-01: uses ready semi-finished stock and explodes only the shortage', () => {
    const tableTopBom: BomVersion = {
      id: 'bom-tabla-v1',
      productId: 'tabla',
      version: 1,
      lines: [
        { componentId: 'mdf-levha', quantityPerUnit: 1 },
        { componentId: 'kenar-bant', quantityPerUnit: 4 },
      ],
    }
    const tableBom: BomVersion = {
      id: 'bom-masa-v1',
      productId: 'masa',
      version: 1,
      lines: [
        { componentId: 'tabla', quantityPerUnit: 1, isSemiFinished: true },
        { componentId: 'ayak', quantityPerUnit: 4 },
      ],
    }

    const req = calculateNetRequirements(
      10,
      tableBom,
      new Map([['tabla', tableTopBom]]),
      new Map([['tabla', 4]]),
    )
    assert.equal(req.get('mdf-levha'), 6)
    assert.equal(req.get('kenar-bant'), 24)
    assert.equal(req.get('ayak'), 40)
  })

  it('UR-02: rejects circular BOM definitions', () => {
    assert.equal(
      hasBomCycle([
        { parentId: 'A', childId: 'B' },
        { parentId: 'B', childId: 'A' },
      ]),
      true,
    )
    assert.equal(
      hasBomCycle([
        { parentId: 'masa', childId: 'tabla' },
        { parentId: 'tabla', childId: 'mdf' },
      ]),
      false,
    )
  })

  it('UR-03: keeps frozen BOM snapshot unchanged when new version is created', () => {
    const v1 = freezeBomVersion({
      id: 'bom-atlas-v1',
      productId: 'atlas-masa',
      version: 1,
      lines: [{ componentId: 'vida', quantityPerUnit: 16 }],
    })
    const v2: BomVersion = {
      id: 'bom-atlas-v2',
      productId: 'atlas-masa',
      version: 2,
      lines: [{ componentId: 'vida', quantityPerUnit: 18 }],
    }
    assert.equal(v1.lines[0].quantityPerUnit, 16)
    assert.equal(v2.lines[0].quantityPerUnit, 18)
    assert.equal(Object.isFrozen(v1.lines), true)
  })
})

it('UR-01: consumes ready stock only once across repeated BOM lines', () => {
  const top: BomVersion = {
    id: 'top-v1', productId: 'top', version: 1,
    lines: [{ componentId: 'panel', quantityPerUnit: 1 }],
  }
  const table: BomVersion = {
    id: 'table-v1', productId: 'table', version: 1,
    lines: [
      { componentId: 'top', quantityPerUnit: 2, isSemiFinished: true },
      { componentId: 'top', quantityPerUnit: 2, isSemiFinished: true },
    ],
  }
  const needs = calculateNetRequirements(1, table, new Map([['top', top]]), new Map([['top', 2]]))
  assert.equal(needs.get('panel'), 2)
})
