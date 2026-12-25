import { createCatalogStore, type CatalogInput } from '../catalogStore.ts'
import { getWarehouseBalance, recordReceipt } from './inventory.ts'
import { createClient } from '@supabase/supabase-js'

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addVariant, expandKitRequirements, validateKitComponents, type Variant } from './catalog.ts'

describe('catalog: variants & kits (Sprint 05)', () => {
  it('keeps two color variants of the same model strictly separate by SKU', () => {
    const base: Variant[] = []
    const walnut = addVariant(base, {
      productId: 'atlas-masa',
      sku: 'ATL-CEV',
      label: 'Ceviz',
      attributes: { color: 'Ceviz' },
    })
    assert.equal(walnut.error, undefined)

    const oak = addVariant(walnut.variants, {
      productId: 'atlas-masa',
      sku: 'ATL-MES',
      label: 'Meşe',
      attributes: { color: 'Meşe' },
    })
    assert.equal(oak.error, undefined)
    assert.equal(oak.variants.length, 2)
    assert.notEqual(walnut.variant?.id, oak.variant?.id)

    const duplicate = addVariant(oak.variants, {
      productId: 'atlas-masa',
      sku: 'atl-cev',
      label: 'Ceviz Tekrar',
      attributes: { color: 'Ceviz' },
    })
    assert.equal(duplicate.error, 'Bu varyant kodu (SKU) zaten kayıtlı.')
    assert.equal(duplicate.variants.length, 2)
  })

  it('validates kit component quantities and rejects invalid definitions', () => {
    const known = new Set(['kit-yemek', 'var-masa', 'var-sandalye'])
    const valid = validateKitComponents(
      'kit-yemek',
      [
        { kitVariantId: 'kit-yemek', componentVariantId: 'var-masa', quantity: 1 },
        { kitVariantId: 'kit-yemek', componentVariantId: 'var-sandalye', quantity: 6 },
      ],
      known,
    )
    assert.equal(valid.valid, true)

    const expanded = expandKitRequirements(2, [
      { kitVariantId: 'kit-yemek', componentVariantId: 'var-masa', quantity: 1 },
      { kitVariantId: 'kit-yemek', componentVariantId: 'var-sandalye', quantity: 6 },
    ])
    assert.equal(expanded.get('var-masa'), 2)
    assert.equal(expanded.get('var-sandalye'), 12)

    const invalid = validateKitComponents(
      'kit-yemek',
      [
        { kitVariantId: 'kit-yemek', componentVariantId: 'kit-yemek', quantity: 1 },
        { kitVariantId: 'kit-yemek', componentVariantId: 'var-masa', quantity: 0 },
      ],
      known,
    )
    assert.equal(invalid.valid, false)
    assert.ok(invalid.errors.length >= 2)
  })
})

it('separates warehouse balances for two variants of the same product', async () => {
  const { variants: [walnut, oak] } = await createCatalogStore(null, 'demo').list()
  assert.equal(walnut.productId, oak.productId)
  const first = recordReceipt({ movements: [] }, {
    idempotencyKey: 'a', warehouseId: 'w', variantId: walnut.id, quantity: 7,
  })
  const { ledger } = recordReceipt(first.ledger, {
    idempotencyKey: 'b', warehouseId: 'w', variantId: oak.id, quantity: 3,
  })
  assert.equal(getWarehouseBalance(ledger, 'w', walnut.id), 7)
  assert.equal(getWarehouseBalance(ledger, 'w', oak.id), 3)
})

function kit(componentVariantId: string, quantity: number): CatalogInput {
  return { code: 'T', name: 'Takım', kind: 'kit', unit: 'adet', variants: [
    { sku: 'T1', label: 'Takım 1', attributes: {}, components: [{ componentVariantId, quantity }] },
  ] }
}

it('rejects fractional pieces and duplicate SKUs without partial writes in demo', async () => {
  const store = createCatalogStore(null, 'demo')
  const before = await store.list()
  const id = before.variants[0].id
  await assert.rejects(store.create(kit(id, 1.5)), /tam sayı/)
  const duplicate = kit(id, 1)
  duplicate.variants.push({ ...duplicate.variants[0], sku: ' atl-cev ' })
  await assert.rejects(store.create(duplicate), /zaten/)
  assert.deepEqual(await store.list(), before)
  await store.create(kit(id, 2))
  assert.equal((await store.list()).components[0].quantity, 2)
})

it('scopes each API read and sends a single product with its kit lines', async () => {
  const requests: URL[] = []
  const client = createClient('https://catalog.invalid', 'test', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const request = new URL(String(url))
      requests.push(request)
      if (init?.method === 'POST') {
        assert.equal(request.pathname, '/rest/v1/rpc/create_catalog_item')
        const body = JSON.parse(String(init.body))
        assert.equal(body.p_organization_id, 'firm-a')
        assert.deepEqual(body.p_variants[0].components, [{ component_variant_id: 'v', quantity: 2 }])
        return Response.json('product')
      }
      assert.equal(request.searchParams.get('organization_id'), 'eq.firm-a')
      return Response.json([])
    } },
  })
  const store = createCatalogStore(client, 'firm-a')
  await store.list()
  await store.create(kit('v', 2))
  assert.equal(requests.length, 4)
})

it('preserves kit history and blocks inactive parts in new kits', async () => {
  const store = createCatalogStore(null, 'demo')
  const { products: [table], variants: [v] } = await store.list()
  await store.create(kit(v.id, 1))
  const edited = { ...table, active: false, name: 'Masa', category: 'Salon', salePrice: 12.25, minStock: 0 }
  await store.update(edited)
  const data = await store.list()
  assert.deepEqual(data.products[0], edited)
  assert.equal(data.components[0].componentVariantId, v.id)
  const next = kit(v.id, 2)
  next.code = 'T2'
  next.variants[0].sku = 'T2'
  await assert.rejects(store.create(next), /Bilinmeyen/)
  await assert.rejects(store.update({ ...edited, minStock: 0.5 }))
  await assert.rejects(store.update({ ...edited, salePrice: -1 }))
  await assert.rejects(store.update({ ...edited, purchasePrice: 1.005 }))
  await store.update({ ...edited, active: true })
  await store.create(next)
  assert.equal((await store.list()).components.length, 2)
})
