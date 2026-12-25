import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Boxes, Plus, Search, Trash2 } from 'lucide-react'
import type { CatalogStore } from './catalogStore'
import { addVariant, type Product, type ItemKind, type Unit } from './domain/catalog'
import { catalogPhoto } from './catalogPhoto'
import './catalog.css'

const money = new Intl.NumberFormat('tr-TR', {style:'currency', currency:'TRY'})

type Catalog = Awaited<ReturnType<CatalogStore['list']>>
type Input = Parameters<CatalogStore['create']>[0]
const kinds: Record<ItemKind, string> = {
  finished: 'Mamul', raw: 'Hammadde', semi: 'Yarı mamul', kit: 'Takım',
}
const units: Record<Unit, string> = {
  adet: 'Adet', panel: 'Panel', kg: 'kg', m: 'm', m2: 'm²', paket: 'Paket',
}
const normalize = (value: string) => value.trim().toLocaleLowerCase('tr-TR')

export function CatalogView({store}: {store: CatalogStore}) {
  const [result, setResult] = useState<{store: CatalogStore, data: Catalog | null}>()
  const [revision, refresh] = useState(0)
  const [notice, notify] = useState('')
  useEffect(() => {
    let current = true
    store.list().then(data => {
      if (current) setResult({store, data})
    }).catch(() => {
      if (current) setResult({store, data:null})
    })
    return () => { current = false }
  }, [store, revision])

  function reload() {
    setResult(undefined)
    refresh(n => n + 1)
  }

  return <div className="catalog">
    <div className="cat-line"><h2>Ürün kataloğu</h2>{store.demo && <small>Demo · Sayfa yenilendiğinde kayıtlar silinir.</small>}</div>
    {notice && <p role="status">{notice}</p>}
    {result?.store !== store ? <p role="status">Katalog yükleniyor…</p> :
      result.data ? <Products data={result.data} store={store} saved={name => {
        notify(name + ' kaydedildi.')
        reload()
      }} clear={() => notify('')} /> :
      <><p role="alert">Katalog yüklenemedi. Bağlantınızı kontrol edin.</p>
        <button onClick={reload}>Tekrar dene</button></>}
  </div>
}

function Products({data, store, saved, clear}: {
  data: Catalog, store: CatalogStore, saved: (name:string) => void, clear: () => void
}) {
  const [query, search] = useState('')
  const [open, show] = useState<Product | 'new' | null>(null)
  const [pending, setPending] = useState('')
  const [error, fail] = useState('')
  async function toggle(product: Product) {
    if (pending) return
    clear()
    fail('')
    setPending(product.id)
    try {
      await store.update({...product, active: product.active === false})
      saved(product.name)
    } catch {
      fail(product.name + ' için durum değişikliği doğrulanamadı. Tekrar deneyin.')
    } finally {
      setPending('')
    }
  }
  const products = new Map(data.products.map(p => [p.id, p]))
  const variants = new Map(data.variants.map(v => [v.id, v]))
  const byProduct = new Map<string, Catalog['variants']>()
  const parts = new Map<string, string[]>()
  for (const v of data.variants) {
    const group = byProduct.get(v.productId) ?? []
    group.push(v)
    byProduct.set(v.productId, group)
  }
  for (const line of data.components) {
    const v = variants.get(line.componentVariantId)
    const product = v && products.get(v.productId)
    const group = parts.get(line.kitVariantId) ?? []
    group.push([line.quantity.toLocaleString('tr-TR', {maximumFractionDigits: 10}),
      product && units[product.unit], '×', product?.name, v?.label, v?.sku ?? 'Bilinmeyen parça'].join(' '))
    parts.set(line.kitVariantId, group)
  }
  const term = normalize(query)
  const visible = data.products.filter(p => !term ||
    [p.name, p.code, p.category ?? '', kinds[p.kind], units[p.unit]].some(s => normalize(s).includes(term)) ||
    byProduct.get(p.id)?.some(v => [v.sku, v.label, ...Object.values(v.attributes), ...(parts.get(v.id) ?? [])]
      .some(s => normalize(s).includes(term))))

  return <>
    {open ? <Editor product={open === 'new' ? undefined : open} data={data} store={store} saved={saved} cancel={() => show(null)} /> :
      <div className="cat-line cat-tools">
        <label><Search size={17} aria-hidden="true" /><input type="search" aria-label="Ürün ara"
          placeholder="Ürün, kategori, kod veya SKU ara" value={query} onChange={e => search(e.target.value)} /></label>
        <button disabled={!!pending} onClick={() => { clear(); fail(''); show('new') }}><Plus size={17} aria-hidden="true" />Yeni ürün</button>
      </div>}
    {error && <p role="alert">{error}</p>}
    <p>{visible.length} ürün · {visible.reduce((n,p) => n + (byProduct.get(p.id)?.length ?? 0), 0)} varyant</p>
    {!visible.length && <p role="status">{term ? 'Eşleşen ürün bulunamadı.' : 'Henüz ürün yok. İlk kartı Yeni ürün ile oluşturun.'}</p>}
    {visible.map(p => <article className="cat-product" key={p.id}>
      <div className="cat-line">
        <h3>{p.photo ? <img src={p.photo} loading="lazy" alt="" /> : <Boxes size={18} aria-hidden="true" />}{p.name}</h3>
        <span>{p.code} · {kinds[p.kind]} · {units[p.unit]}</span>
      </div>
      <div className="cat-meta">
        <strong className={p.active === false ? 'inactive' : ''}>{p.active === false ? 'Pasif' : 'Aktif'}</strong>
        {p.category && <span>{p.category}</span>}
        {p.purchasePrice != null && <span>Alış {money.format(p.purchasePrice)}</span>}
        {p.salePrice != null && <span>Satış {money.format(p.salePrice)}</span>}
        {p.minStock != null && <span>Minimum stok {p.minStock.toLocaleString('tr-TR')} {units[p.unit]}</span>}
        {!open && <div>
          <button className="secondary" disabled={!!pending} onClick={() => {
            clear()
            fail('')
            show(p)
            requestAnimationFrame(() => document.getElementById('cat-name')?.focus())
          }}>Düzenle</button>
          <button className="secondary" disabled={!!pending} onClick={() => toggle(p)}>
            {pending === p.id ? 'Kaydediliyor…' : p.active === false ? 'Aktif yap' : 'Pasif yap'}
          </button>
        </div>}
      </div>
      {byProduct.get(p.id)?.map(v => <div key={v.id} className="cat-row">
        <code>{v.sku}</code><strong>{v.label}</strong>
        <div>{Object.entries(v.attributes).map(([key,value]) => key + ' · ' + value).join(' / ')}
          {parts.get(v.id)?.map((part,i) => <div key={i}>{part}</div>)}</div>
      </div>)}
    </article>)}
  </>
}

function Editor({data, store, saved, cancel, product}: {
  product?: Product
  data: Catalog, store: CatalogStore, saved: (name:string) => void, cancel: () => void
}) {
  const [kind, setKind] = useState<ItemKind>(product?.kind ?? 'finished')
  const [rows, setRows] = useState([{id:0, parts:[1]}])
  const next = useRef(2)
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const products = new Map(data.products.map(p => [p.id,p]))
  const options = data.variants.filter(v => products.has(v.productId) && products.get(v.productId)?.active !== false && products.get(v.productId)?.kind !== 'kit')
  const [photo, setPhoto] = useState(product?.photo)
  const [converting, setConverting] = useState(false)
  async function choosePhoto(file: File) {
    setConverting(true)
    fail('')
    try {
      setPhoto(await catalogPhoto(file))
    } catch {
      fail('Fotoğraf hazırlanamadı. En fazla 10 MB boyutunda JPEG, PNG veya WebP seçin.')
    } finally {
      setConverting(false)
    }
  }
  const kit = kind === 'kit'
  function changeParts(id:number, parts:number[]) {
    setRows(rows.map(row => row.id === id ? {...row, parts} : row))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current || converting) return
    const form = new FormData(event.currentTarget)
    const read = (field:string) => String(form.get(field) ?? '').trim()
    const code = read('code')
    const name = read('name')
    if (!name || !code) return fail('Ürün kodunu ve adını girin.')
    if (!product && data.products.some(p => normalize(p.code) === normalize(code))) return fail('Bu ürün kodu zaten kayıtlı.')
    const number = (key:string) => read(key) ? Number(read(key).replace(',', '.')) : undefined
    const details = {
      name, photo, category:read('category') || undefined,
      purchasePrice:number('purchasePrice'), salePrice:number('salePrice'), minStock:number('minStock')
    }
    if ([details.purchasePrice, details.salePrice, details.minStock].some(n => n !== undefined && (!Number.isFinite(n) || n < 0)))
      return fail('Fiyat ve minimum stok için sıfır veya pozitif bir sayı girin.')
    if (details.minStock !== undefined) {
      const unit = product?.unit ?? read('unit')
      if (['adet','panel','paket'].includes(unit) && !Number.isInteger(details.minStock))
        return fail('Adet, panel ve paket için minimum stok tam sayı olmalı.')
      if (Number(details.minStock.toFixed(3)) !== details.minStock)
        return fail('Minimum stok için en fazla üç ondalık basamak girin.')
    }
    const variants: Input['variants'] = []
    let known = data.variants
    for (const {id, parts} of (product ? [] : rows)) {
      const sku = read('sku'+id)
      const label = read('label'+id)
      const attributes: Record<string,string> = {}
      for (const key of ['Renk','Ölçü']) {
        const value = read(key+id)
        if (value) attributes[key] = value
      }
      const result = addVariant(known, {sku, label, attributes, productId:code})
      if (result.error) return fail(result.error)
      known = result.variants
      const components = kit ? parts.map(part => ({
        componentVariantId:read('part'+part), quantity:Number(read('qty'+part).replace(',', '.'))
      })) : []
      if (components.some(c => !c.componentVariantId || !Number.isFinite(c.quantity) || c.quantity <= 0))
        return fail('Her parça için bir varyant seçin ve sıfırdan büyük miktar girin.')
      if (new Set(components.map(c => c.componentVariantId)).size !== components.length)
        return fail(label + ' içinde aynı parçayı tek satırda belirtin.')
      for (const line of components) {
        const part = options.find(v => v.id === line.componentVariantId)
        const unit = part && products.get(part.productId)?.unit
        if ((unit === 'adet' || unit === 'panel' || unit === 'paket') && !Number.isSafeInteger(line.quantity))
          return fail('Adet, panel ve paket miktarı tam sayı olmalı.')
      }
      variants.push({sku, label, attributes, components})
    }
    lock.current = true
    setBusy(true)
    fail('')
    try {
      if (product) await store.update({...product, ...details})
      else await store.create({...details, code, kind, unit:read('unit') as Unit, variants})
      saved(name)
    } catch {
      fail('Ürün kaydı doğrulanamadı. Kodları ve bağlantınızı kontrol edip tekrar deneyin.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <form onSubmit={submit}>
    <fieldset disabled={busy || converting}>
      <h3>{product ? 'Ürünü düzenle' : 'Yeni ürün'}</h3>
      <div className="cat-fields">
        <label>Ürün kodu<input required name="code" readOnly={!!product} defaultValue={product?.code} /></label>
        <label>Ürün adı<input required id="cat-name" name="name" defaultValue={product?.name} /></label>
        <label>Ürün türü<select disabled={!!product} value={kind} onChange={e => setKind(e.target.value as ItemKind)}>
          {Object.entries(kinds).map(([key,text]) => <option key={key} value={key}>{text}</option>)}
        </select></label>
        <label>Birim<select name="unit" disabled={!!product} defaultValue={product?.unit}>{Object.entries(units).map(([key,text]) =>
          <option key={key} value={key}>{text}</option>)}</select></label>
      </div>
      <div className="cat-fields">
        <label>Kategori<input name="category" defaultValue={product?.category} /></label>
        <label>Varsayılan alış (TL)<input type="number" min="0" step="0.01" name="purchasePrice" defaultValue={product?.purchasePrice} /></label>
        <label>Varsayılan satış (TL)<input type="number" min="0" step="0.01" name="salePrice" defaultValue={product?.salePrice} /></label>
        <label>Minimum stok<input type="number" min="0" step="any" name="minStock" defaultValue={product?.minStock} /></label>
      </div>
      <div className="cat-photo">
        {photo && <img src={photo} alt="Ürün fotoğrafı önizlemesi" />}
        <label>Ürün fotoğrafı<input aria-describedby="cat-photo-info" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void choosePhoto(file)
        }} /></label>
        <span id="cat-photo-info">JPEG, PNG veya WebP · En fazla 10 MB</span>
        {converting && <span role="status">Fotoğraf hazırlanıyor…</span>}
        {photo && <button type="button" className="secondary" onClick={() => setPhoto(undefined)}>Fotoğrafı kaldır</button>}
      </div>
      {product ? <p>Kod, tür, birim ve varyantlar değiştirilemez.</p> : <>
      <p>Her varyanta benzersiz bir stok kodu (SKU) verin.</p>
      {rows.map(({id, parts}, i) => <div className="cat-variant" key={id}>
        <div className="cat-line"><strong>Varyant {i+1}</strong>
          {rows.length > 1 && <button type="button" className="secondary" onClick={() => setRows(rows.filter(r => r.id !== id))}>
            <Trash2 size={15} aria-hidden="true" />Varyantı kaldır</button>}</div>
        <div className="cat-fields">
          <label>Varyant kodu (SKU)<input required name={'sku'+id} /></label>
          <label>Varyant adı<input required name={'label'+id} /></label>
          <label>Renk<input name={'Renk'+id} placeholder="İsteğe bağlı" /></label>
          <label>Ölçü<input name={'Ölçü'+id} placeholder="İsteğe bağlı" /></label>
        </div>
        {kit && (options.length ? <>
          {parts.map((part,j) => <div className="cat-part" key={part}>
            <label>Takım parçası {j+1}<select required name={'part'+part} defaultValue="">
              <option value="" disabled>Varyant seçin</option>
              {options.map(v => {
                const p = products.get(v.productId)!
                return <option key={v.id} value={v.id}>{p.name} · {v.label} · {v.sku} ({units[p.unit]})</option>
              })}
            </select></label>
            <label>Miktar<input required type="number" min="0" step="any" name={'qty'+part} defaultValue="1" /></label>
            {parts.length > 1 && <button type="button" className="secondary" aria-label={'Parçayı kaldır ' + (j+1)}
              onClick={() => changeParts(id, parts.filter(p => p !== part))}><Trash2 size={16} aria-hidden="true" /></button>}
          </div>)}
          <button type="button" className="secondary" onClick={() => changeParts(id,[...parts,next.current++])}>Parça ekle</button>
        </> : <p role="status">Önce takıma eklenecek ürünleri kaydedin.</p>)}
      </div>)}
      <button type="button" className="secondary" onClick={() => setRows([...rows,{id:next.current++,parts:[next.current++]}])}>
        <Plus size={16} aria-hidden="true" />Varyant ekle</button></>}
      {error && <p role="alert">{error}</p>}
      <div className="cat-line cat-save">
        <button type="button" className="secondary" onClick={cancel}>Vazgeç</button>
        <button disabled={!product && kit && !options.length}>{busy ? 'Kaydediliyor…' : product ? 'Değişiklikleri kaydet' : 'Ürünü kaydet'}</button>
      </div>
    </fieldset>
  </form>
}
