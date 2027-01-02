import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ClipboardList, Plus, Trash2 } from 'lucide-react'
import { planLine, type OrderStore, type OrderData, type OrderInput } from './orderStore'
import { balance } from './stockStore'
import './orders.css'

type Order = OrderData['orders'][number]
type Mode = 'cancel' | 'revise'
type Done = (id:string,mode?:Mode)=>void
type Body = Omit<OrderInput,'requestId'>
type Row = {key:number, variantId:string, quantity:string, unitPrice:string}
const blank = (key:number):Row => ({key,variantId:'',quantity:'1',unitPrice:''})
const currency = new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'})
const qty = new Intl.NumberFormat('tr-TR',{maximumFractionDigits:3})
const date = (day:string) => day.slice(0,10).split('-').reverse().join('.')
const total = (lines:Body['lines']) => currency.format(lines.reduce((amount,line) =>
  amount + Math.round(line.quantity * Math.round(line.unitPrice*100)),0)/100)

function indexItems(data:OrderData) {
  const products = new Map(data.catalog.products.map(p => [p.id,p]))
  return new Map(data.catalog.variants.flatMap(v => {
    const p = products.get(v.productId)
    return p ? [[v.id,{product:p,name:[p.name,v.label,v.sku].join(' · ')}] as const] : []
  }))
}
type Items = ReturnType<typeof indexItems>

export function OrdersView({store}:{store:OrderStore}) {
  const [result, setResult] = useState<{source:OrderStore,data:OrderData|null}>()
  const [revision, refresh] = useState(0)
  const [mode, setMode] = useState<Mode>()
  const [approved, setApproved] = useState('')
  useEffect(() => {
    let current = true
    store.list().then(data => {
      if (current) setResult({source:store,data})
    }).catch(() => {
      if (current) setResult({source:store,data:null})
    })
    return () => { current = false }
  },[store,revision])
  function reload(id:string,action?:Mode) {
    setMode(action)
    setApproved(id)
    setResult(undefined)
    refresh(n => n+1)
  }
  const data = result?.source === store ? result.data : undefined
  return <div className="orders">
    <div className="ord-bar"><h2>Siparişler</h2>{store.demo && <small>Yerel demo</small>}</div>
    {approved && <p role="status">{mode === 'cancel' ? 'Sipariş iptal edildi. Rezervasyonlar bırakıldı.' : mode === 'revise' ? 'Revizyon kaydedildi. Yeni sipariş oluşturuldu.' : 'Sipariş onaylandı.'} Kayıt numarası {approved}</p>}
    {data === undefined ? <p role="status">Siparişler yükleniyor…</p> : data === null ? <>
      <p role="alert">Sipariş listesi alınamadı. Bağlantınızı kontrol edin.</p>
      <button onClick={() => reload(approved,mode)}>Tekrar dene</button>
    </> : <Workspace data={data} store={store} approved={approved} reload={reload} />}
  </div>
}

function Workspace({data,store,approved,reload}:{
  data:OrderData,store:OrderStore,approved:string,reload:Done
}) {
  const [action, setAction] = useState<Mode>()
  const [saving, setSaving] = useState(false)
  const [creating, create] = useState(!approved)
  const [selected, choose] = useState(approved)
  const items = indexItems(data)
  const archived = new Set(data.archived?.map(order => order.id))
  const history = [...data.orders,...(data.archived ?? [])].sort((a,b) => Date.parse(b.createdAt)-Date.parse(a.createdAt))
  const current = history.find(order => order.id === selected) ?? (!selected ? history[0] : undefined)
  const customer = (id:string) => data.customers.find(c => c.id === id)?.name ?? 'Müşteri bulunamadı'
  return <>
    <div hidden={!!action}>{creating ? <Draft {...{data,store,items,setSaving}} done={reload} /> :
      <button onClick={() => create(true)}><Plus size={16} aria-hidden="true"/>Yeni sipariş</button>}</div>
    <div className="ord-bar"><h3><ClipboardList size={18} aria-hidden="true"/>Sipariş geçmişi ({history.length})</h3></div>
    {!history.length ? <p>Henüz onaylanmış sipariş yok.</p> :
      <label>Kayıtlı sipariş<select disabled={!!action || saving} value={current?.id ?? ''} onChange={e => choose(e.target.value)}>
        {!current && <option value="">Sipariş seçin</option>}
        {history.map(order => <option key={order.id} value={order.id}>
          {archived.has(order.id) || order.closedReason ? order.replacementId ? 'Revize · ' : 'İptal · ' : ''}{date(order.createdAt)} · {customer(order.customerId)} · {total(order.lines)} · {order.id}
        </option>)}
      </select></label>}
    {current && <article className="ord-box">
      <div className="ord-bar"><h3>{customer(current.customerId)}</h3><strong>{total(current.lines)}</strong></div>
      <p>Sipariş no {current.id} · {data.warehouses.find(w => w.id === current.warehouseId)?.name}</p>
      <p>Teslim {date(current.dueDate)} · {current.address}</p>
      {archived.has(current.id) || current.closedReason ? <>
        <p className="ord-warning">{current.replacementId ? 'Revize edildi' : 'İptal edildi'} · {current.closedReason}</p>
        {current.replacementId && <button className="secondary" disabled={saving || !history.some(o => o.id === current.replacementId)} onClick={() => choose(current.replacementId!)}>
          Yeni siparişi aç · {current.replacementId}</button>}
        {current.lines.map(line => <p key={line.id}>{items.get(line.variantId)?.name ?? line.variantId} · {line.quantity} × {currency.format(line.unitPrice)}</p>)}
      </> : action ? <Draft key={current.id} {...{data,store,items,setSaving}} original={current} mode={action}
        done={reload} exit={() => setAction(undefined)} /> : <>
      <div className="ord-bar">
        <button className="secondary" disabled={saving} onClick={() => setAction('revise')}>Revize et</button>
        <button className="secondary" disabled={saving} onClick={() => setAction('cancel')}>Siparişi iptal et</button>
      </div>
      <p>Açık miktar, bu siparişe ayrılan stoktan sonra kalan ihtiyaçtır. Beklenen teslimatlar Satın alma ekranındadır.</p>
      {current.lines.map(line => <Detail key={line.id} order={current} {...{data,line,items}} />)}
      </>}
    </article>}
  </>
}

function Detail({data,order,line,items}:{data:OrderData,order:Order,line:Order['lines'][number],items:Items}) {
  const bom = data.versions.find(v => v.id === line.bomId)
  const route = data.versions.find(v => v.id === line.routeId)
  let plan:ReturnType<typeof planLine> | undefined
  try { plan = planLine(data,order,line) } catch { plan = undefined }
  return <section className="ord-detail">
    <strong>{items.get(line.variantId)?.name ?? line.variantId}</strong>
    <p>{qty.format(line.quantity)} × {currency.format(line.unitPrice)} · {total([line])}</p>
    <div className="ord-stats">
      <span>Hazırdan ayrılan <b>{qty.format(line.allocated)}</b></span>
      <span>Üretim ihtiyacı <b>{qty.format(plan?.production ?? line.quantity-line.allocated)}</b></span>
      {!!line.started && <span>Başlatılan <b>{qty.format(line.started)}</b></span>}
      {!!line.started && plan && <span>Başlatılacak <b>{qty.format(plan.remaining)}</b></span>}
      {bom && plan && <span>Üretilebilir <b>{qty.format(plan.plannable)}</b></span>}
    </div>
    {line.allocated === line.quantity ? <p>Hazır stoktan karşılandı.</p> : <p>{bom ? 'Reçete sürümü ' + bom.version : 'Reçete yok. Malzeme ihtiyacı hesaplanamıyor.'}
      {' · '}{route ? 'Rota sürümü ' + route.version : 'Rota yok'}</p>}
    {bom && !plan && <p role="alert">Bu satır için malzeme planı hesaplanamadı.</p>}
    {bom && plan?.materials.map(m => <div className="ord-material" key={m.variantId}>
      <strong>{items.get(m.variantId)?.name ?? m.variantId} ({items.get(m.variantId)?.product.unit})</strong>
      <span>İhtiyaç {qty.format(m.required)}</span><span>Ayrılan {qty.format(m.allocated)}</span>
      {m.make > 0 && <span>Üretilecek {qty.format(m.make)}</span>}
      <b className={m.shortage > 0 ? 'ord-warning' : ''}>Açık {qty.format(m.shortage)}</b>
    </div>)}
  </section>
}

function Draft({data,store,items,done,original,mode,exit,setSaving}:{
  data:OrderData,store:OrderStore,items:Items,done:Done,original?:Order,mode?:Mode,exit?:()=>void,setSaving:(busy:boolean)=>void
}) {
  const cancel = mode === 'cancel'
  const [reason, explain] = useState('')
  const customers = data.customers.filter(c => c.active !== false && c.kind === 'customer')
  const variants = [...items].filter(([,v]) => v.product.kind === 'finished' && v.product.active !== false)
  const [warehouse, select] = useState(original?.warehouseId ?? data.warehouses[0]?.id ?? '')
  const [rows, setRows] = useState<Row[]>(() => original?.lines.map((line,key) => ({
    key,variantId:line.variantId,quantity:String(line.quantity),unitPrice:String(line.unitPrice)
  })) ?? [blank(0)])
  const [review, setReview] = useState<Body>()
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const next = useRef(rows.length)
  const locked = useRef(false)
  const requests = useRef(new Map<string,string>())

  function patch(key:number, changes:Partial<Row>) {
    setRows(rows.map(row => row.key === key ? {...row,...changes} : row))
  }
  function inspect(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked.current || review) return
    const fields = new FormData(event.currentTarget)
    const read = (name:string) => String(fields.get(name) ?? '').trim()
    if (original && !reason.trim()) return fail('İşlem gerekçesini girin.')
    if (original && cancel) {
      fail('')
      setReview({customerId:original.customerId,warehouseId:warehouse,address:original.address,dueDate:original.dueDate,lines:[]})
      return
    }
    const customerId = original?.customerId ?? read('customerId')
    const dueDate = read('dueDate')
    const address = read('address')
    if (!customerId || !warehouse || !dueDate || !address) return fail('Müşteri, depo, teslim tarihi ve adres gereklidir.')
    const lines:Body['lines'] = []
    for (const row of rows) {
      if (!variants.some(([id]) => id === row.variantId)) return fail('Her satır için aktif bir mamul seçin.')
      const quantity = Number(row.quantity)
      const unitPrice = Number(row.unitPrice)
      if (!row.variantId || !Number.isSafeInteger(quantity) || quantity <= 0) return fail('Her satırda mamul seçin ve pozitif tam adet girin.')
      if (!row.unitPrice || !/^\d+(\.\d{1,2})?$/.test(row.unitPrice) || !Number.isSafeInteger(Math.round(unitPrice*100)))
        return fail('Birim fiyatı sıfır veya daha büyük ve en fazla iki ondalık basamakla girin.')
      if (lines.some(l => l.variantId === row.variantId)) return fail('Aynı varyantı tek satırda birleştirin.')
      lines.push({variantId:row.variantId,quantity,unitPrice})
    }
    fail('')
    setReview({customerId,warehouseId:warehouse,address,dueDate,lines})
  }

  async function approve() {
    if (!review || locked.current) return
    locked.current = true
    setBusy(true)
    setSaving(true)
    fail('')
    try {
      const key = JSON.stringify([original?.id,mode,reason.trim(),review])
      const requestId = requests.current.get(key) ?? crypto.randomUUID()
      requests.current.set(key,requestId)
      if (original) {
        const {address,dueDate,lines} = review
        const id = await store.change(original.id,reason.trim(),requestId,cancel ? undefined : {address,dueDate,lines})
        done(id,mode)
        return
      }
      const id = await store.approve({...review,requestId})
      done(id)
    } catch {
      fail(original ? 'Değişiklik doğrulanamadı. Bağlı alım, üretim partisi, sevkiyat taslağı veya maliyet raporu varsa sipariş değiştirilemez. Bağlantınızı kontrol edin.' : 'Sipariş onayı doğrulanamadı. Bilgileri ve bağlantınızı kontrol edin. Aynı siparişle tekrar deneyebilirsiniz.')
    } finally {
      locked.current = false
      setBusy(false)
      setSaving(false)
    }
  }

  if (!original && (!customers.length || !variants.length || !data.warehouses.length))
    return <p role="status">Sipariş için aktif bir müşteri, depo ve aktif mamul varyantı gereklidir.</p>
  return <form onSubmit={inspect} className="ord-box">
    <h3>{original ? cancel ? 'Sipariş iptali' : 'Sipariş revizyonu' : review ? 'Onay öncesi stok önizlemesi' : 'Yeni sipariş'}</h3>
    {original && !review && <label>Gerekçe<textarea required value={reason} onChange={e => explain(e.target.value)} /></label>}
    {original && review && <Difference {...{original,review,items,cancel,reason}} />}
    {!cancel && <fieldset hidden={!!original && !!review} disabled={!!review}>
      <div className="ord-grid">
        {!original && <><label>Müşteri<select name="customerId" required defaultValue="">
          <option value="" disabled>Müşteri seçin</option>
          {customers.map(c => <option key={c.id} value={c.id}>{c.name} · {c.code}</option>)}
        </select></label>
        <label>Depo<select name="warehouseId" value={warehouse} onChange={e => select(e.target.value)}>
          {data.warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select></label>
        </>}<label>Teslim tarihi<input type="date" name="dueDate" defaultValue={original?.dueDate} required /></label>
      </div>
      <label>Teslimat adresi<textarea defaultValue={original?.address} name="address" rows={2} required /></label>
      {rows.map((row,i) => {
        const available = row.variantId ? balance(data.events,warehouse,row.variantId).available : 0
        const count = Math.max(0,Number(row.quantity))
        const allocated = Math.min(count,available)
        const hasBom = data.versions.some(v => v.variantId === row.variantId && v.kind === 'bom')
        return <div key={row.key} className="ord-item">
          <div className="ord-bar"><strong>Kalem {i+1}</strong>
            {rows.length > 1 && !review && <button type="button" className="secondary" aria-label={'Satırı kaldır ' + (i+1)}
              onClick={() => setRows(rows.filter(r => r.key !== row.key))}><Trash2 size={16} aria-hidden="true"/>Kaldır</button>}
          </div>
          <div className="ord-grid">
            <label>Mamul varyantı<select required value={row.variantId} onChange={e => {
              const variantId = e.target.value
              patch(row.key,{variantId,unitPrice:String(items.get(variantId)?.product.salePrice ?? '')})
            }}>
              <option value="" disabled>Mamul seçin</option>
              {variants.map(([id,v]) => <option key={id} value={id}>{v.name}</option>)}
            </select></label>
            <label>Adet<input type="number" required min="1" step="1" value={row.quantity}
              onChange={e => patch(row.key,{quantity:e.target.value})} /></label>
            <label>Birim fiyat (TL)<input type="number" min="0" step="0.01" required value={row.unitPrice}
              onChange={e => patch(row.key,{unitPrice:e.target.value})} /></label>
          </div>
          {!original && row.variantId && <>
            <div className="ord-stats"><span>Serbest stok <b>{qty.format(available)}</b></span>
              <span>Ayrılabilir <b>{qty.format(allocated)}</b></span><span>Üretim ihtiyacı <b>{qty.format(count-allocated)}</b></span></div>
            {!hasBom && <p className="ord-warning">Reçete yok. Malzeme ihtiyacı hesaplanamaz.</p>}
          </>}
        </div>
      })}
    </fieldset>}
    {error && <p role="alert">{error}</p>}
    {review ? <>
      {!original && <><div className="ord-bar"><strong>Toplam {total(review.lines)}</strong></div>
      <p>Henüz stok ayrılmadı. Kesin onay siparişi kaydeder ve o anda serbest olan stoktan rezervasyon yapar.</p></>}
      <div className="ord-bar">
        <button type="button" className="secondary" disabled={busy} onClick={() => { setReview(undefined); fail('') }}>Düzenle</button>
        <button type="button" disabled={busy} onClick={approve}>{busy ? 'Onaylanıyor…' : cancel ? 'İptali onayla' : original ? 'Revizyonu onayla' : 'Siparişi kesin onayla'}</button>
      </div>
    </> : <div className="ord-bar">
      {!cancel && <button type="button" className="secondary" onClick={() => setRows([...rows,blank(next.current++)])}>
        <Plus size={16} aria-hidden="true"/>Satır ekle</button>}
      {original && <button type="button" className="secondary" onClick={exit}>Vazgeç</button>}
      <button type="submit">{original ? 'Farkları önizle' : 'Stok önizlemesi'}</button>
    </div>}
  </form>
}

function Difference({original,review,items,cancel,reason}:{
  original:Order,review:Body,items:Items,cancel:boolean,reason:string
}) {
  const ids = new Set([...original.lines,...review.lines].map(line => line.variantId))
  const describe = (line?:Body['lines'][number]) => line
    ? qty.format(line.quantity) + ' × ' + currency.format(line.unitPrice) : '—'
  return <section className="ord-difference">
    <h3>Fark önizlemesi</h3>
    <p>Gerekçe · {reason.trim()}</p>
    <div className="ord-compare"><strong>Alan</strong><strong>Mevcut</strong><strong>{cancel ? 'İptal sonrası' : 'Yeni'}</strong></div>
    {!cancel && <>
      <div className="ord-compare"><b>Teslim tarihi</b><span>{date(original.dueDate)}</span><span>{date(review.dueDate)}</span></div>
      <div className="ord-compare"><b>Adres</b><span>{original.address}</span><span>{review.address}</span></div>
    </>}
    {[...ids].map(id => {
      const before = original.lines.find(l => l.variantId === id)
      const after = review.lines.find(l => l.variantId === id)
      return <div className="ord-compare" key={id}>
        <b>{items.get(id)?.name ?? id}</b>
        <span>{before ? describe(before) : 'Yeni kalem'}</span>
        <span>{after ? describe(after) : 'Kaldırılacak'}</span>
      </div>
    })}
    <div className="ord-compare"><b>Toplam</b><strong>{total(original.lines)}</strong><strong>{total(review.lines)}</strong></div>
    <p className="ord-warning">Onayla birlikte eski sipariş kapanır ve tüm satır rezervasyonları serbest bırakılır. Önceki hareketler korunur.</p>
    {!cancel && <p className="ord-warning">Aynı müşteri ve depo için yeni sipariş oluşturulur. Güncel reçete ve rota sürümleri kullanılır. Stok yeniden ayrılır, üretim ihtiyacı değişebilir.</p>}
  </section>
}
