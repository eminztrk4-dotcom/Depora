import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRightLeft, History, RefreshCw } from 'lucide-react'
import { balance, type StockStore, type StockInput, type StockEvent } from './stockStore'
import './stock.css'

type Data = Awaited<ReturnType<StockStore['list']>>
type Kind = StockInput['kind']
const labels: Record<Kind,string> = {
  receipt:'Stok girişi', issue:'Stok çıkışı', count:'Sayım', transfer:'Transfer',
  reserve:'Rezervasyon', release:'Rezervasyonu bırak',
}
const hints: Record<Kind,string> = {
  receipt:'Depoya giren miktarı yazın.',
  issue:'Yalnızca serbest stoktan çıkış yapılabilir.',
  count:'Farkı değil, saydığınız toplam miktarı girin. Sıfır girebilirsiniz.',
  transfer:'Seçili depodan hedef depoya yalnızca serbest stok aktarılır.',
  reserve:'Serbest stok yetersizse mevcut miktar ayrılır ve eksik miktar gösterilir.',
  release:'Rezervasyonu oluştururken kullandığınız referansı girin.',
}
const digits = new Intl.NumberFormat('tr-TR', {maximumFractionDigits:3})
const date = new Intl.DateTimeFormat('tr-TR', {dateStyle:'short', timeStyle:'short'})
const format = (n:number) => digits.format(n)
const signed = (n:number) => (n > 0 ? '+' : '') + format(n)
const missing = (event:StockEvent) => Math.max(0, Math.round((event.quantity - event.reservedDelta)*1000)/1000)

export function StockView({store}: {store:StockStore}) {
  const [snapshot, setSnapshot] = useState<{source:StockStore, data:Data | null}>()
  const [retry, reload] = useState(0)
  useEffect(() => {
    let current = true
    store.list().then(data => {
      if (current) setSnapshot({source:store, data})
    }).catch(() => {
      if (current) setSnapshot({source:store, data:null})
    })
    return () => { current = false }
  }, [store,retry])
  if (snapshot?.source !== store) return <p role="status">Stoklar yükleniyor…</p>
  if (!snapshot.data) return <>
    <p role="alert">Stoklar yüklenemedi. Bağlantınızı kontrol edin.</p>
    <button onClick={() => { setSnapshot(undefined); reload(n => n+1) }}>Tekrar dene</button>
  </>
  return <Ledger store={store} initial={snapshot.data} />
}

function Ledger({store,initial}: {store:StockStore, initial:Data}) {
  const [data, update] = useState(initial)
  const [source, selectSource] = useState('')
  const [variant, selectVariant] = useState('')
  const [kind, changeKind] = useState<Kind>('receipt')
  const [reference, setReference] = useState('')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [destination, selectDestination] = useState('')
  const [progress, setProgress] = useState<'saving'|'loading'|null>(null)
  const [error, fail] = useState('')
  const [notice, notify] = useState('')
  const [stale, markStale] = useState(false)
  const lock = useRef(false)
  // Keep uncertain submissions separate even if the operator changes the form between retries.
  const pending = useRef(new Map<string,string>())
  const {catalog, warehouses, events} = data
  const products = new Map(catalog.products.map(p => [p.id,p]))
  const choices = catalog.variants.flatMap(v => {
    const p = products.get(v.productId)
    return p ? [{...v, product:p}] : []
  })
  const item = choices.find(v => v.id === variant) ?? choices.find(v => v.product.active !== false) ?? choices[0]
  const warehouseId = warehouses.find(w => w.id === source)?.id ?? warehouses[0]?.id
  const variantId = item?.id
  const unit = item?.product.unit === 'm2' ? 'm²' : item?.product.unit
  const integer = ['adet','panel','paket'].includes(unit)
  const busy = !!progress
  const list = events.filter(e => e.variantId === variantId && (e.warehouseId === warehouseId || e.destinationId === warehouseId))
    .sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const totals = balance(list,warehouseId,variantId)
  const open = Math.round(list.reduce((n,e) => e.warehouseId === warehouseId && e.reference === reference.trim()
    ? n + e.reservedDelta : n, 0)*1000)/1000

  function clear() {
    fail('')
    notify('')
  }
  function reset() {
    clear()
    setQuantity('')
    setReason('')
    setReference('')
    selectDestination('')
  }
  async function refresh() {
    if (lock.current) return
    lock.current = true
    setProgress('loading')
    clear()
    try {
      update(await store.list())
      markStale(false)
    } catch {
      markStale(true)
    } finally {
      lock.current = false
      setProgress(null)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current || stale || !warehouseId || !item || item.product.active === false) return
    clear()
    const raw = quantity.trim().replace(',', '.')
    const amount = Number(raw)
    if (!/^\d+(\.\d{1,3})?$/.test(raw) || !Number.isSafeInteger(Math.round(amount*1000)) ||
      (amount === 0 && kind !== 'count')) return fail('Geçerli bir miktar girin. En fazla üç ondalık basamak kullanın.')
    if (integer && !Number.isInteger(amount)) return fail('Adet, panel ve paket için tam sayı girin.')
    if (!reference.trim()) return fail('Referans zorunludur.')
    if (kind === 'count' && !reason.trim()) return fail('Sayım nedenini girin.')
    if (kind === 'transfer' && (!destination || destination === warehouseId)) return fail('Farklı bir hedef depo seçin.')
    const body: Omit<StockInput,'requestId'> = {
      warehouseId, variantId, kind, quantity:amount, reference:reference.trim(),
      ...(kind === 'transfer' ? {destinationId:destination} : {}),
      ...(reason.trim() ? {reason:reason.trim()} : {}),
    }
    const key = JSON.stringify(body)
    lock.current = true
    setProgress('saving')
    try {
      const requestId = pending.current.get(key) ?? crypto.randomUUID()
      pending.current.set(key, requestId)
      const saved = await store.post({...body, requestId})
      pending.current.delete(key)
      reset()
      notify(saved.kind === 'reserve'
        ? 'Ayrılan ' + format(saved.reservedDelta) + ' ' + unit + ' · Eksik ' + format(missing(saved)) + ' ' + unit
        : labels[saved.kind] + ' kaydedildi. Referans ' + saved.reference)
      update({...data, events:[saved,...events.filter(e => e.id !== saved.id)]})
      try {
        update(await store.list())
      } catch {
        markStale(true)
      }
    } catch (cause) {
      const detail = cause instanceof Error && ['Serbest stok yetersiz.', 'Belgeye ayrılan miktar yetersiz.'].includes(cause.message)
        ? cause.message : 'İşlem doğrulanamadı. Stok, referans ve bağlantıyı kontrol edin.'
      fail(detail + ' Aynı bilgilerle tekrar deneyebilirsiniz.')
    } finally {
      lock.current = false
      setProgress(null)
    }
  }

  return <div className="stock">
    <div className="stock-head">
      <h2>Stok hareketleri</h2>{store.demo && <small>Yerel demo</small>}
      <button className="secondary" disabled={busy} onClick={refresh}><RefreshCw size={16} aria-hidden="true" />
        {progress === 'loading' ? 'Yenileniyor…' : 'Yenile'}</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {stale && <p role="alert">Liste güncellenemedi. Yeni işlem yapmadan önce Yenile düğmesini kullanın.</p>}
    {!warehouses.length ? <p>Kayıtlı depo bulunamadı.</p> : !item ? <p>Önce katalogda bir varyant oluşturun.</p> : <>
      <fieldset className="stock-picker" disabled={busy}>
        <label>Depo<select value={warehouseId} onChange={e => { reset(); selectSource(e.target.value) }}>
          {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select></label>
        <label>Ürün varyantı<select value={variantId} onChange={e => { reset(); selectVariant(e.target.value) }}>
          {choices.map(v => <option key={v.id} value={v.id}>{v.product.name} · {v.label} · {v.sku}{v.product.active === false ? ' · Pasif' : ''}</option>)}
        </select></label>
      </fieldset>
      <div className="stock-summary">
        <div>Fiziksel<strong>{format(totals.physical)} {unit}</strong></div>
        <div>Ayrılan<strong>{format(totals.reserved)} {unit}</strong></div>
        <div>Serbest<strong>{format(totals.available)} {unit}</strong></div>
      </div>
      {item.product.active === false ? <p>Pasif ürünler için yalnızca geçmiş görüntülenebilir.</p> :
        <form onSubmit={submit} noValidate onChange={clear}>
          <fieldset disabled={busy || stale}>
            <h3><ArrowRightLeft size={17} aria-hidden="true" />Yeni hareket</h3>
            <div className="stock-fields">
              <label>İşlem türü<select value={kind} onChange={e => { reset(); changeKind(e.target.value as Kind) }}>
                {Object.entries(labels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
              </select></label>
              {kind === 'transfer' && <label>Hedef depo<select required value={destination} onChange={e => selectDestination(e.target.value)}>
                <option value="">Depo seçin</option>
                {warehouses.filter(w => w.id !== warehouseId).map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select></label>}
              <label>{kind === 'count' ? 'Sayılan miktar' : 'Miktar'} ({unit})
                <input name="quantity" required inputMode={integer ? 'numeric' : 'decimal'} value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
              <label>Referans<input name="reference" required value={reference} onChange={e => setReference(e.target.value)} /></label>
              <label>Neden{kind !== 'count' && ' (isteğe bağlı)'}<input name="reason" required={kind === 'count'} value={reason} onChange={e => setReason(e.target.value)} /></label>
            </div>
            <p>{hints[kind]}</p>
            {kind === 'release' && reference.trim() && <p>Bu referansa ayrılan miktar <b>{format(open)} {unit}</b></p>}
            {kind === 'transfer' && warehouses.length < 2 && <p>Transfer için ikinci bir depo gerekli.</p>}
            {error && <p role="alert">{error}</p>}
            <button disabled={kind === 'transfer' && warehouses.length < 2}>{progress === 'saving' ? 'Kaydediliyor…' : 'İşlemi kaydet'}</button>
          </fieldset>
        </form>}
      <h3><History size={17} aria-hidden="true" />Hareket geçmişi ({list.length})</h3>
      {!list.length && <p>Bu depoda seçili varyant için hareket yok.</p>}
      {list.map(e => {
        const incoming = e.destinationId === warehouseId
        const other = warehouses.find(w => w.id === (incoming ? e.warehouseId : e.destinationId))
        return <article key={e.id}>
          <div><strong>{labels[e.kind]} · {e.reference}</strong>
            <time dateTime={e.createdAt}>{date.format(new Date(e.createdAt))}</time>
            {other && <div>{incoming ? 'Kaynak depo ' : 'Hedef depo '}{other.name}</div>}
            {e.reason && <div>{e.reason}</div>}
          </div>
          <div>Miktar <b>{format(e.quantity)} {unit}</b>
            {e.kind === 'reserve' && <div>Eksik {format(missing(e))} {unit}</div>}</div>
          <div>Fiziksel <b>{signed(incoming ? e.quantity : e.physicalDelta)}</b>
            <div>Ayrılan <b>{signed(e.reservedDelta)}</b></div></div>
        </article>
      })}
    </>}
  </div>
}
