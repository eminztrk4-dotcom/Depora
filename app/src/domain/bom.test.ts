import { createCatalogStore } from '../catalogStore.ts'
import { createProductionStore, preview } from '../productionStore.ts'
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

it('shares ready stock across branches at different depths', () => {
  const node = (id: string, children: string[]): BomVersion => ({
    id, productId:id, version:1, lines:children.map(componentId => ({
      componentId, quantityPerUnit:1, isSemiFinished:componentId !== 'raw',
    })),
  })
  const stock = new Map([['b', 3]])
  const tree = new Map([['a',node('a',['b'])],['b',node('b',['raw'])]])
  assert.equal(calculateNetRequirements(5, node('root',['a','b']), tree, stock).get('raw'), 7)
  assert.equal(stock.get('b'), 3)
  tree.set('b', node('b',['a']))
  assert.throws(() => calculateNetRequirements(5, node('root',['a']), tree, stock), /döngü/)
})

it('pins child revisions, keeps routes independent, and refuses cycles', async () => {
  const store = createProductionStore(null, 'demo', createCatalogStore(null, 'demo'))
  const {catalog, versions} = await store.list()
  const id = (sku:string) => catalog.variants.find(v => v.sku === sku)!.id
  const root = versions.find(v => v.variantId === id('ATL-CEV') && v.kind === 'bom')!
  const ready = new Map([[id('TBL'),4]])
  const cut = versions.find(v => v.variantId === id('TBL'))!.payload.cuts![0]
  await assert.rejects(store.save(id('TBL'),'bom',{lines:[{componentId:id('TBL'),quantityPerUnit:1}],cuts:[]}))
  await store.save(id('TBL'),'bom',{lines:[{componentId:id('MDF'),quantityPerUnit:2}],cuts:[{...cut,width:900}]})
  await store.save(root.variantId,'route',{steps:['Montaj']})
  await store.save(root.variantId,'bom',root.payload)
  const all = (await store.list()).versions
  const newer = all.find(v => v.kind === 'bom' && v.variantId === root.variantId && v.version === 2)!
  assert.equal(preview(all,root,10,ready).get(id('MDF')),6)
  assert.equal(preview(all,newer,10,ready).get(id('MDF')),12)
  assert.equal(preview(all,newer,10,ready).get(id('VD')),160)
  assert.equal(all.filter(v => v.kind === 'route').length,2)
  assert.equal(all[0].payload.cuts![0].width,800)
})
