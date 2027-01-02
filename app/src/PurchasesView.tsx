import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PackageCheck, Plus, Truck } from 'lucide-react'
import type { PurchaseStore, PurchaseData, PurchaseInput } from './purchaseStore'
import './purchases.css'

type Need = PurchaseData['needs'][number]
type Purchase = PurchaseData['purchases'][number]
const amount = new Intl.NumberFormat('tr-TR',{maximumFractionDigits:3})
const localDay = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'})
const day = (value:string) => (value.length > 10 ? localDay.format(new Date(value)) : value).split('-').reverse().join('.')
const money = (p:Purchase) => p.unitPrice.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2}) + ' ' + p.currency
const round = (n:number) => Math.round(n*1000)/1000
const limit = (n:Need) => Math.max(0,Math.min(n.toBuy,round(n.shortage-n.onTime-n.late)))
const step = (unit:string) => ['adet','panel','paket'].includes(unit) ? 1 : 0.001
const today = () => localDay.format(new Date())
const duration = (p:Purchase) => Math.round((Date.parse(p.expectedDate.slice(0,10))-Date.parse(localDay.format(new Date(p.createdAt))))/86400000)

function index(data:PurchaseData) {
  const products = new Map(data.catalog.products.map(p => [p.id,p]))
  const variants = new Map(data.catalog.variants.flatMap(v => {
    const p = products.get(v.productId)
    return p ? [[v.id,{name:[p.name,v.label,v.sku].join(' · '),unit:p.unit,
      eligible:p.active !== false && (p.kind === 'raw' || p.kind === 'semi')}] as const] : []
  }))
  return {
    variants,
    materials:[...variants].filter(([,v]) => v.eligible),
    warehouses:new Map(data.warehouses.map(w => [w.id,w.name])),
    suppliers:new Map(data.suppliers.map(s => [s.id,s.name])),
    active:data.suppliers.filter(s => s.kind === 'supplier' && s.active !== false),
    purchases:[...data.purchases].sort((a,b) => Date.parse(b.createdAt)-Date.parse(a.createdAt))
  }
}
type Directory = ReturnType<typeof index>

export function PurchasesView({store}:{store:PurchaseStore}) {
  const [result, setResult] = useState<{source:PurchaseStore,data:PurchaseData|null}>()
  const [revision, refresh] = useState(0)
  const [notice, notify] = useState('')
  useEffect(() => {
    let current = true
    store.list().then(data => {
      if (current) setResult({source:store,data})
    }).catch(() => {
      if (current) setResult({source:store,data:null})
    })
    return () => { current = false }
  },[store,revision])
  function reload(message:string) {
    notify(message)
    setResult(undefined)
    refresh(n => n+1)
  }
  const data = result?.source === store ? result.data : undefined
  return <div className="purchases">
    <div className="buy-head"><h2>Satın alma</h2>{store.demo && <small>Yerel demo</small>}</div>
    {notice && <p role="status">{notice}</p>}
    {data === undefined ? <p role="status">Alımlar yükleniyor…</p> : data === null ? <>
      <p role="alert">Liste yenilenemedi. Bağlantınızı kontrol edin.</p>
      <button onClick={() => reload(notice)}>Tekrar dene</button>
    </> : <Desk {...{data,store,reload}} />}
  </div>
}

function Desk({store,data,reload}:{store:PurchaseStore,data:PurchaseData,reload:(message:string)=>void}) {
  const directory = index(data)
  const {materials,active,variants,warehouses,suppliers,purchases} = directory
  const [supplierId, supplier] = useState('')
  const [draft, setDraft] = useState<Need | 'independent'>('independent')
  const [pending, setPending] = useState('')
  const [error, fail] = useState<{area:string,text:string}>()
  const keys = useRef(new Map<string,string>())
  const locked = useRef(false)
  const form = useRef<HTMLDivElement>(null)
  const canCreate = !!(active.length && materials.length && warehouses.size)
  const need = draft === 'independent' ? undefined : draft
  function start(next:Need|'independent') {
    fail(undefined)
    setDraft(next)
    requestAnimationFrame(() => form.current?.querySelector('select')?.focus())
  }
  async function run(area:string, body:unknown, send:(id:string)=>Promise<string>, message:string) {
    if (locked.current) return
    locked.current = true
    fail(undefined)
    setPending(area)
    try {
      const signature = JSON.stringify([area,body])
      const id = keys.current.get(signature) ?? crypto.randomUUID()
      keys.current.set(signature,id)
      await send(id)
      reload(message)
    } catch {
      fail({area,text:'İşlem doğrulanamadı. Miktarı ve bağlantınızı kontrol edin. Aynı bilgilerle tekrar deneyebilirsiniz.'})
    } finally {
      locked.current = false
      setPending('')
    }
  }
  function receive(e:FormEvent<HTMLFormElement>,p:Purchase) {
    e.preventDefault()
    const n = Number(new FormData(e.currentTarget).get('accepted'))
    const left = round(p.quantity-p.received)
    if (!(n > 0 && n <= left)) return fail({area:p.id,text:'Kabul miktarı sıfırdan büyük olmalı ve kalanı aşmamalı.'})
    const unit = variants.get(p.variantId)?.unit ?? ''
    void run(p.id,n,id => store.receive(p.id,n,id),
      amount.format(n) + ' ' + unit + ' kabul edildi. Kalan ' + amount.format(round(left-n)) + ' ' + unit + '.')
  }

  return <>
    <div className="buy-head"><h3>Malzeme ihtiyaçları</h3>
      {canCreate && <button className="secondary" disabled={!!pending} onClick={() => start('independent')}>
        <Plus size={16} aria-hidden="true"/>Bağımsız alım</button>}</div>
    {!data.needs.length ? <p>Açık malzeme ihtiyacı yok.</p> : data.needs.map(n => {
      const item = variants.get(n.variantId)
      const area = 'allocate:'+n.orderLineId+':'+n.variantId
      return <article className="buy-card" key={n.orderLineId+n.variantId}>
        <div className="buy-head"><strong>{item?.name ?? n.variantId}</strong>
          <span>{warehouses.get(n.warehouseId)} · {item?.unit}</span></div>
        <p>{n.customer} · Teslim {day(n.dueDate)}</p>
        <div className="buy-stats">
          <span>Açık <b>{amount.format(n.shortage)}</b></span>
          <span>Serbest <b>{amount.format(n.free)}</b></span>
          <span>Zamanında yolda <b>{amount.format(n.onTime)}</b></span>
          <span className={n.late ? 'buy-warn' : ''}>Geç gelecek <b>{amount.format(n.late)}</b></span>
          <span>Alınacak <b>{amount.format(n.toBuy)}</b></span>
        </div>
        {n.late > 0 && <p className="buy-warn">Geç gelecek miktar teslim tarihine yetişmiyor. Bağlanabilecek yeni miktar {amount.format(limit(n))}.</p>}
        {n.free > 0 && item?.eligible && <button disabled={!!pending}
          onClick={()=>run(area,n.free,id=>store.allocate(n.orderLineId,n.variantId,n.free,id),
            amount.format(n.free)+' '+item.unit+' siparişe ayrıldı. Fiziksel stok değişmedi.')}>
          Serbest stoktan ayır · {amount.format(n.free)} {item.unit}</button>}
        {error?.area===area && <p role="alert">{error.text}</p>}
        {n.toBuy > 0 && <button className="secondary" disabled={!limit(n) || !canCreate || !item?.eligible || !!pending}
          onClick={() => start(n)}>İhtiyaçtan alım</button>}
      </article>
    })}
    <div ref={form}>
      {canCreate ? <PurchaseForm key={need ? need.orderLineId+need.variantId : 'free'}
        {...{directory,need,pending,supplierId,supplier}} error={error?.area === 'create' ? error.text : ''}
        submit={body => run('create',body,id => store.create({...body,requestId:id}),'Alım kaydedildi. Mal kabulüne kadar stok değişmez.')} /> :
        <p role="status">Alım için aktif tedarikçi, depo ve aktif hammadde veya yarı mamul gereklidir.</p>}
    </div>
    <h3><Truck size={18} aria-hidden="true"/>Alımlar ve mal kabulü ({purchases.length})</h3>
    {!purchases.length && <p>Henüz alım kaydı yok.</p>}
    {purchases.map(p => {
      const left = round(p.quantity-p.received)
      const item = variants.get(p.variantId)
      const unit = item?.unit ?? ''
      const linked = data.needs.find(n => n.orderLineId === p.orderLineId && n.variantId === p.variantId)
      return <article key={p.id} className="buy-card">
        <div className="buy-head"><strong>{item?.name ?? p.variantId}</strong>
          <small>{left <= 0 ? 'Tamamlandı' : p.expectedDate < today() ? 'Gecikti' : p.received > 0 ? 'Kısmi kabul' : 'Yolda'}</small></div>
        <p>{suppliers.get(p.supplierId)} · {warehouses.get(p.warehouseId)} · {money(p)} / {unit}</p>
        <p>Alım {day(p.createdAt)} · Beklenen {day(p.expectedDate)} · Planlanan süre {duration(p)} gün</p>
        {p.orderLineId && <p>Sipariş satırı · {linked?.customer ?? p.orderLineId}
          {linked && p.expectedDate > linked.dueDate && left > 0 && <b className="buy-warn"> · Geç gelecek</b>}</p>}
        <div className="buy-stats">
          <span>Sipariş <b>{amount.format(p.quantity)} {unit}</b></span>
          <span>Kabul <b>{amount.format(p.received)} {unit}</b></span>
          <span>Kalan <b>{amount.format(left)} {unit}</b></span>
        </div>
        {left > 0 && <form onSubmit={e => receive(e,p)}>
          <fieldset disabled={!!pending} className="buy-receive">
            <label>Kabul miktarı ({unit})<input required type="number" name="accepted" min={step(unit)} max={left} step={step(unit)} /></label>
            <button><PackageCheck size={16} aria-hidden="true"/>{pending === p.id ? 'Kaydediliyor…' : 'Mal kabulü yap'}</button>
          </fieldset>
          {error?.area === p.id && <p role="alert">{error.text}</p>}
        </form>}
      </article>
    })}
  </>
}

function medianDays(history:Purchase[]) {
  const days = history.map(duration).filter(n => Number.isFinite(n) && n >= 0).sort((a,b) => a-b)
  if (!days.length) return null
  const middle = Math.floor(days.length/2)
  return days.length % 2 ? days[middle] : (days[middle-1]+days[middle])/2
}

function PurchaseForm({directory,need,submit,pending,error,supplierId,supplier}:{
  supplierId:string,supplier:(id:string)=>void
  directory:Directory,need?:Need,submit:(body:Omit<PurchaseInput,'requestId'>)=>void,pending:string,error:string
}) {
  const {warehouses,materials,active,variants,purchases} = directory
  const [variantId, variant] = useState(need?.variantId ?? '')
  const [expectedDate, expected] = useState('')
  const unit = variants.get(variantId)?.unit ?? ''
  const matching = purchases.filter(p => p.variantId === variantId)
  const known = new Set(matching.map(p => p.supplierId))
  const prior = active.filter(s => known.has(s.id))
  const others = active.filter(s => !known.has(s.id))
  const history = matching.filter(p => p.supplierId === supplierId)
  const previous = history[0]
  const median = medianDays(history)
  const option = (s:typeof active[number]) => <option key={s.id} value={s.id}>{s.name} · {s.code}</option>
  function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    submit({supplierId,variantId,expectedDate,warehouseId:need?.warehouseId ?? String(fields.get('warehouse')),
      quantity:Number(fields.get('quantity')),unitPrice:Number(fields.get('price')),currency:String(fields.get('currency')),
      ...(need ? {orderLineId:need.orderLineId} : {})})
  }
  return <form onSubmit={save} className="buy-form">
    <h3>{need ? 'İhtiyaçtan alım · ' + need.customer : 'Yeni alım'}</h3>
    <fieldset disabled={!!pending}>
      <div className="buy-fields">
        <label>Tedarikçi<select required value={supplierId} onChange={e => supplier(e.target.value)}>
          <option value="" disabled>Tedarikçi seçin</option>
          {prior.length ? <>
            <optgroup label="Bu malzemeden alım yapılanlar">{prior.map(option)}</optgroup>
            {others.length > 0 && <optgroup label="Diğer aktif tedarikçiler">{others.map(option)}</optgroup>}
          </> : active.map(option)}
        </select></label>
        <label>Depo<select name="warehouse" disabled={!!need} defaultValue={need?.warehouseId} required>
          {[...warehouses].map(([id,name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Malzeme<select required disabled={!!need} value={variantId} onChange={e => variant(e.target.value)}>
          <option value="" disabled>Varyant seçin</option>
          {materials.map(([id,v]) => <option key={id} value={id}>{v.name} ({v.unit})</option>)}
        </select></label>
      </div>
      {supplierId && variantId && <div className="buy-price" role="status">
        {previous ? <>
          <strong>Son alış {money(previous)} / {unit} · {day(previous.createdAt)}</strong>
          <span>Geçmiş beklenen termin medyanı · {median === null ? 'Veri yok' : amount.format(median) + ' gün'}</span>
          <span>Alım ile beklenen teslim tarihi arasındaki planlanan süre. Gerçek teslim süresi ölçülmedi.</span>
        </> : 'Bu tedarikçi ve malzeme için geçmiş alış yok.'}
      </div>}
      <div className="buy-fields">
        <label>Miktar {unit && '('+unit+')'}<input type="number" name="quantity" required min={step(unit)} step={step(unit)}
          max={need && limit(need)} defaultValue={need && limit(need)} /></label>
        <label>Birim fiyat<input type="number" name="price" required min="0" step="0.01" /></label>
        <label>Para birimi<select name="currency">{['TRY','USD','EUR'].map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Beklenen tarih<input type="date" required value={expectedDate} onChange={e => expected(e.target.value)} /></label>
      </div>
      {need && <p>Bu alım seçilen sipariş satırına bağlanır. Teslim tarihi {day(need.dueDate)}.</p>}
      {need && expectedDate > need.dueDate && <p className="buy-warn">Beklenen tarih sipariş tesliminden sonra. Alım geç gelecek.</p>}
      {error && <p role="alert">{error}</p>}
      <button>{pending === 'create' ? 'Kaydediliyor…' : 'Alımı kaydet'}</button>
    </fieldset>
  </form>
}
