import type { SupabaseClient } from '@supabase/supabase-js'
import { addVariant, validateKitComponents, type Product, type Variant, type KitComponent } from './domain/catalog.ts'

export type CatalogInput = Omit<Product, 'id'> & {
  variants: (Omit<Variant, 'id' | 'productId'> & {
    components: Omit<KitComponent, 'kitVariantId'>[]
  })[]
}
export type Catalog = { products: Product[], variants: Variant[], components: KitComponent[] }
export interface CatalogStore {
  demo: boolean
  list(): Promise<Catalog>
  update(product: Product): Promise<void>
  create(input: CatalogInput): Promise<void>
}

function details(input: Omit<Product, 'id'>) {
  const { purchasePrice, salePrice, minStock, photo } = input
  if (!input.name.trim()) throw new Error('Ürün adı gerekli.')
  for (const [number, precision] of [[purchasePrice, 2], [salePrice, 2], [minStock, 3]] as const) {
    if (number != null && (!Number.isFinite(number) || number < 0 || number >= 10 ** (14 - precision)
      || Number(number.toFixed(precision)) !== number)) throw new Error('Fiyat veya minimum stok geçersiz.')
  }
  if (minStock != null && ['adet', 'panel', 'paket'].includes(input.unit) && !Number.isInteger(minStock))
    throw new Error('Minimum stok tam sayı olmalı.')
  if (photo && (photo.length > 100000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo)))
    throw new Error('Fotoğraf geçersiz.')
  return {
    category: input.category?.trim() || null, purchase_price: purchasePrice ?? null,
    sale_price: salePrice ?? null, min_stock: minStock ?? null, photo: photo || null, active: input.active ?? true,
  }
}

function append(catalog: Catalog, input: CatalogInput): Catalog {
  const code = input.code.trim()
  const name = input.name.trim()
  if (!code || !name || !input.variants.length) throw new Error('Ürün kodu, ad ve en az bir varyant gerekli.')
  const key = code.toLocaleLowerCase('tr-TR')
  if (catalog.products.some(p => p.code.toLocaleLowerCase('tr-TR') === key)) {
    throw new Error('Bu ürün kodu zaten kayıtlı.')
  }
  details(input)
  const { variants: entries, ...fields } = input
  const product = { ...fields, id: 'product-' + key, code, name, active: input.active ?? true }
  const parts = new Map(catalog.products.filter(p => p.kind !== 'kit' && p.active !== false).map(p => [p.id, p.unit]))
  const units = new Map(catalog.variants.filter(v => parts.has(v.productId)).map(v => [v.id, parts.get(v.productId)]))
  let variants = catalog.variants
  const components = [...catalog.components]
  for (const { components: lines, ...variant } of entries) {
    const result = addVariant(variants, { ...variant, productId: product.id })
    if (!result.variant) throw new Error(result.error)
    variants = result.variants
    if (input.kind !== 'kit') {
      if (lines.length) throw new Error('Yalnız takıma parça eklenebilir.')
      continue
    }
    const kitVariantId = result.variant.id
    const items = lines.map(line => ({ ...line, kitVariantId }))
    const check = validateKitComponents(kitVariantId, items, new Set(units.keys()))
    if (!check.valid) throw new Error(check.errors[0])
    for (const item of items) {
      const unit = units.get(item.componentVariantId)
      if ((unit === 'adet' || unit === 'panel' || unit === 'paket') && !Number.isSafeInteger(item.quantity)) {
        throw new Error('Adet, panel ve paket miktarı tam sayı olmalı.')
      }
    }
    components.push(...items)
  }
  return { products: [...catalog.products, product], variants, components }
}

function demoStore(): CatalogStore {
  let catalog = append({ products: [], variants: [], components: [] }, {
    code: 'ATL', name: 'Atlas masa', kind: 'finished', unit: 'adet',
    variants: [
      { sku: 'ATL-CEV', label: 'Ceviz', attributes: { Renk: 'Ceviz' }, components: [] },
      { sku: 'ATL-MES', label: 'Meşe', attributes: { Renk: 'Meşe' }, components: [] },
    ],
  })
  for (const [code, name, kind, unit] of [
    ['TBL', 'Tabla', 'semi', 'adet'], ['MDF', 'MDF panel', 'raw', 'panel'], ['VD', 'Vida', 'raw', 'adet'],
  ] as const) {
    catalog = append(catalog, { code, name, kind, unit,
      variants: [{ sku: code, label: 'Standart', attributes: {}, components: [] }] })
  }
  return {
    demo: true,
    async list() { return structuredClone(catalog) },
    async update(product) {
      const old = catalog.products.find(p => p.id === product.id)
      if (!old) throw new Error('Ürün bulunamadı.')
      const next = { ...product, code: old.code, unit: old.unit, kind: old.kind, name: product.name.trim() }
      details(next)
      catalog.products = catalog.products.map(p => p.id === next.id ? next : p)
    },
    async create(input) { catalog = append(catalog, structuredClone(input)) },
  }
}

export function createCatalogStore(client: SupabaseClient | null, organizationId: string): CatalogStore {
  if (!client) return demoStore()

  async function read<T>(table: string, fields: string, order: string[]) {
    const rows: T[] = []
    for (;;) {
      const query = client!.from(table).select(fields).eq('organization_id', organizationId)
      for (const column of order) query.order(column)
      const { data } = await query.range(rows.length, rows.length + 499).throwOnError()
      rows.push(...data as unknown as T[])
      if (data.length < 500) return rows
    }
  }

  return {
    demo: false,
    async list() {
      const [products, variants, components] = await Promise.all([
        read<Product>('products', 'id,code,name,kind,unit,category,purchasePrice:purchase_price,salePrice:sale_price,minStock:min_stock,photo,active', ['id']),
        read<Variant>('variants', 'id,productId:product_id,sku,label,attributes', ['id']),
        read<KitComponent>('kit_components', 'kitVariantId:kit_variant_id,componentVariantId:component_variant_id,quantity',
          ['kit_variant_id', 'component_variant_id']),
      ])
      return { products: products.map(p => ({
        ...p, category: p.category ?? undefined, photo: p.photo ?? undefined,
        minStock: p.minStock ?? undefined, purchasePrice: p.purchasePrice ?? undefined, salePrice: p.salePrice ?? undefined,
      })), variants, components }
    },
    async update(product) {
      const { error } = await client.rpc('update_catalog_item', {
        p_organization_id: organizationId, p_product_id: product.id,
        p_name: product.name.trim(), p_details: details(product),
      })
      if (error) throw new Error('Ürün güncellenemedi. Yetkinizi ve ürün bilgilerini kontrol edin.')
    },
    async create(input) {
      const { error } = await client.rpc('create_catalog_item', {
        p_details: details(input),
        p_organization_id: organizationId, p_code: input.code.trim(), p_name: input.name.trim(),
        p_kind: input.kind, p_unit: input.unit,
        p_variants: input.variants.map(({ components, ...variant }) => ({
          ...variant, sku: variant.sku.trim(), label: variant.label.trim(),
          components: components.map(line => ({ component_variant_id: line.componentVariantId, quantity: line.quantity })),
        })),
      })
      if (error) {
        if (error.code === '23505') throw new Error('Ürün veya varyant kodu zaten kayıtlı.')
        throw new Error('Ürün kaydedilemedi. Yetkinizi ve ürün bilgilerini kontrol edin.')
      }
    },
  }
}
