import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PackageCheck, Truck } from 'lucide-react'
import type { ShippingStore, ShippingData, Parcel, DeliveryKind } from './shippingStore'
import './shipping.css'

type Line = ShippingData['lines'][number]
type Trip = ShippingData['shipments'][number]
type Run = (area:string, input:unknown, send:(id:string)=>Promise<string>, message:string)=>void
type Controls = {store:ShippingStore, run:Run}
const kinds:Record<DeliveryKind,string> = {
  delivered:'Teslim edildi', damaged:'Hasarlı', rejected:'Reddedildi', missing:'Eksik', returned:'İade',
}
const stamp = new Intl.DateTimeFormat('tr-TR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Istanbul'})
const date = (value:string) => stamp.format(new Date(value))
const valid = (n:number,max:number) => Number.isSafeInteger(n) && n > 0 && n <= max
function totals(trip:Trip) {
  let left = trip.quantity
  let delivered = 0
  for (const e of trip.events) {
    if (e.kind === 'returned') delivered -= e.quantity
    else left -= e.quantity
    if (e.kind === 'delivered') delivered += e.quantity
  }
  return {left,delivered}
}

export function ShippingView({store}:{store:ShippingStore}) {
  const [result,setResult] = useState<{source:ShippingStore,data:ShippingData|null}>()
  const [revision,refresh] = useState(0)
  const [notice,notify] = useState('')
  const [busy,setBusy] = useState('')
  const [error,fail] = useState('')
  const requests = useRef(new Map<string,string>())
  const lock = useRef(false)
  useEffect(() => {
    let current = true
    store.list().then(data => {
      if (current) setResult({source:store,data})
    }).catch(() => {
      if (current) setResult({source:store,data:null})
    })
    return () => {current=false}
  },[store,revision])
  function reload() {
    setResult(undefined)
    refresh(n => n+1)
  }
  const run:Run = async (area,input,send,message) => {
    if (lock.current) return
    lock.current = true
    setBusy(area)
    notify('')
    fail('')
    try {
      const signature = JSON.stringify([area,input])
      const id = requests.current.get(signature) ?? crypto.randomUUID()
      requests.current.set(signature,id)
      await send(id)
      requests.current.delete(signature)
      notify(message)
      reload()
    } catch {
      fail(area)
    } finally {
      lock.current = false
      setBusy('')
    }
  }
  function status(area:string) {
    if (busy === area) return <p role="status">Kaydediliyor…</p>
    if (error === area) return <p role="alert">İşlem doğrulanamadı. Miktarı ve bağlantıyı kontrol edip aynı bilgilerle tekrar deneyin.</p>
  }
  const data = result?.source === store ? result.data : undefined
  const lines = new Map(data?.lines.map(l => [l.id,l]))
  const batches = data?.batches.filter(b => b.available > 0) ?? []
  return <div className="shipping">
    <div className="ship-bar"><h2>Sevkiyat</h2>{store.demo && <small>Yerel demo</small>}</div>
    {notice && <p role="status">{notice}</p>}
    {data === undefined ? <p role="status">Sevkiyatlar yükleniyor…</p> : data === null ? <>
      <p role="alert">Sevkiyat listesi alınamadı.</p><button onClick={reload}>Tekrar dene</button>
    </> : <fieldset disabled={!!busy}>
      <h3><PackageCheck size={18} aria-hidden="true"/>Mamul kabulü</h3>
      {!batches.length && <p>Kabul bekleyen sağlam ürün yok.</p>}
      {batches.map(b => {
        const line = lines.get(b.lineId)
        return <article key={b.id}>
          <strong>{line?.customer} · {line?.product}</strong>
          <p>Parti {b.id} · Kabul edilebilir {b.available} adet</p>
          <form className="ship-form" onSubmit={e => {
            e.preventDefault()
            const n = Number(new FormData(e.currentTarget).get('quantity'))
            if (valid(n,b.available)) run(b.id,n,id => store.accept(b.id,n,id),n + ' adet mamul kabul edildi ve siparişe ayrıldı.')
          }}>
            <label>Kabul adedi<input name="quantity" type="number" min="1" max={b.available} required /></label>
            <button>Mamul kabul et</button>
          </form>
          {status(b.id)}
        </article>
      })}
      <h3>Sipariş satırları</h3>
      {!data.lines.length && <p>Henüz sipariş yok.</p>}
      {data.lines.map(line => {
        const trips = data.shipments.filter(t => t.lineId === line.id)
        const road = trips.reduce((n,t) => n + (t.dispatchedAt ? totals(t).left : 0),0)
        const unsent = line.quantity - trips.reduce((n,t) => n + (t.dispatchedAt ? t.quantity : 0),0)
        return <article key={line.id}>
          <div className="ship-bar"><strong>{line.customer} · {line.product}</strong>
            <small>{line.closed ? 'Sipariş kapalı' : 'Sipariş açık'}</small></div>
          <p>Sipariş {line.orderId} · {line.address}</p>
          <div className="ship-stats">
            <span>Sipariş<b>{line.quantity}</b></span><span>Hazır<b>{line.available}</b></span>
            <span>Sevk edilmedi<b>{unsent}</b></span><span>Yolda<b>{road}</b></span>
            <span>Teslim<b>{line.delivered}</b></span><span>Kalan<b>{line.quantity-line.delivered}</b></span>
          </div>
          {line.available > 0 && !line.closed && <Prepare {...{line,store,run}} />}
          {status(line.id)}
        </article>
      })}
      <h3><Truck size={18} aria-hidden="true"/>Seferler ({data.shipments.length})</h3>
      {!data.shipments.length && <p>Henüz sefer hazırlanmadı.</p>}
      {[...data.shipments].sort((a,b) => Date.parse(b.createdAt)-Date.parse(a.createdAt)).map(t => {
        const line = lines.get(t.lineId)
        return <article key={t.id}>
          <div className="ship-bar"><strong>{t.vehicle} · {t.quantity} adet</strong>
            <small>{!t.dispatchedAt ? 'Taslak' : totals(t).left ? 'Yolda' : totals(t).delivered === t.quantity ? 'Teslim edildi' : 'İstisnalı'}</small></div>
          <p>{line?.customer} · {line?.product} · {line?.address}</p>
          <p>Sefer {t.id} · {date(t.createdAt)}</p>
          {t.dispatchedAt ? <Delivery trip={t} {...{store,run}} /> : <Dispatch trip={t} {...{store,run}} />}
          {status(t.id)}
        </article>
      })}
    </fieldset>}
  </div>
}

function Prepare({line,store,run}:Controls & {line:Line}) {
  const [draft,setDraft] = useState<{vehicle:string,quantity:number,packages:Parcel[]}>()
  const [error,fail] = useState('')
  function build(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const quantity = Number(fields.get('quantity'))
    const vehicle = String(fields.get('vehicle')).trim()
    const names = String(fields.get('names')).split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    if (!vehicle || !valid(quantity,line.available) || !names.length) return fail('Araç, geçerli adet ve en az bir koli adı girin.')
    if (new Set(names.map(n => n.toLocaleLowerCase('tr-TR'))).size !== names.length)
      return fail('Bir ürün grubunda aynı koli adını tekrarlamayın.')
    fail('')
    setDraft({vehicle,quantity,packages:Array.from({length:quantity},(_,i) =>
      names.map(name => ({groupNo:i+1,name,loaded:false}))).flat()})
  }
  return <details>
    <summary>Yeni sefer hazırla</summary>
    <form onSubmit={build}>
      <fieldset disabled={!!draft}>
        <div className="ship-form">
          <label>Araç / plaka<input name="vehicle" required /></label>
          <label>Sefer adedi<input name="quantity" type="number" min="1" max={line.available} required /></label>
        </div>
        <label>Her ürün için koli adları (her satıra bir ad)
          <textarea required name="names" rows={3} placeholder={'Tabla\nAyak\nBağlantı parçaları'} /></label>
        {!draft && <button>Koli gruplarını oluştur</button>}
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
    {draft && <>
      <Packages parcels={draft.packages} change={packages => setDraft({...draft,packages})} />
      <p>Eksik kolilerle taslak kaydedebilirsiniz. Stok yalnızca sevkte düşer.</p>
      <div className="ship-bar">
        <button className="secondary" onClick={() => setDraft(undefined)}>Düzenle</button>
        <button onClick={() => run(line.id,draft,requestId => store.prepare({...draft,lineId:line.id,requestId}),
          'Sefer taslağı kaydedildi.')}>Taslağı kaydet</button>
      </div>
    </>}
  </details>
}

function Packages({parcels,change}:{parcels:Parcel[],change?:(parcels:Parcel[])=>void}) {
  const positions = new Map<number,number>()
  const missing:string[] = []
  const rows = parcels.map((p,i) => {
    const position = (positions.get(p.groupNo) ?? 0)+1
    positions.set(p.groupNo,position)
    const title = 'Grup ' + p.groupNo + ' · Koli ' + position + ' · ' + p.name
    if (!p.loaded) missing.push(title)
    return <label key={i}><input type="checkbox" checked={p.loaded} disabled={!change}
      onChange={e => change?.(parcels.map((item,j) => i === j ? {...item,loaded:e.target.checked} : item))} />{title}</label>
  })
  return <>
    <div className="ship-pack">{rows}</div>
    {missing.length > 0 ? <p className="ship-warning">Eksik koliler · {missing.join(' / ')}</p> : <p>Tüm koliler yüklendi.</p>}
  </>
}

function Dispatch({trip,store,run}:Controls & {trip:Trip}) {
  const [packages,setPackages] = useState(trip.packages)
  return <>
    <Packages parcels={packages} change={setPackages} />
    <p>Sevk onayında bu seferin {trip.quantity} adedi stoktan ve rezervasyondan düşer.</p>
    <button disabled={!packages.length || packages.some(p => !p.loaded)}
      onClick={() => run(trip.id,packages,() => store.dispatch(trip.id,packages),'Sefer yola çıktı.')}>Sevk et</button>
  </>
}

function Delivery({trip,store,run}:Controls & {trip:Trip}) {
  const [kind,choose] = useState<DeliveryKind>(totals(trip).left ? 'delivered' : 'returned')
  const {left,delivered} = totals(trip)
  const max = kind === 'returned' ? delivered : left
  const [error,fail] = useState('')
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const quantity = Number(fields.get('quantity'))
    const reason = String(fields.get('reason') ?? '').trim()
    if (!valid(quantity,max)) return fail('Bu seferde kullanılabilir adedi aşamazsınız.')
    if (kind !== 'delivered' && !reason) return fail('Gerekçe girin.')
    fail('')
    run(trip.id,{kind,quantity,reason},id => store.deliver(trip.id,kind,quantity,reason,id),'Sefer bildirimi kaydedildi.')
  }
  return <>
    <p>Sevk {date(trip.dispatchedAt!)} · Yolda {left} · Net teslim {delivered}</p>
    <details><summary>Koli listesi ({trip.packages.length})</summary><Packages parcels={trip.packages}/></details>
    {trip.events.map((e,i) => <div className="ship-event" key={i}>
      {date(e.createdAt)} · {kinds[e.kind]} · {e.quantity} adet {e.reason && ' · ' + e.reason}
    </div>)}
    {(left > 0 || delivered > 0) && <form onSubmit={submit}>
      <div className="ship-form">
        <label>Bildirim<select value={kind} onChange={e => {choose(e.target.value as DeliveryKind);fail('')}}>
          {Object.entries(kinds).map(([k,title]) => <option key={k} value={k}
            disabled={k === 'returned' ? !delivered : !left}>{title}</option>)}
        </select></label>
        <label>Adet (en fazla {max})<input required name="quantity" type="number" min="1" max={max} /></label>
        {kind !== 'delivered' && <label>Gerekçe<input name="reason" required /></label>}
      </div>
      {kind !== 'delivered' && <p>Bu bildirim stoğa otomatik giriş yapmaz.</p>}
      {error && <p role="alert">{error}</p>}
      <button>{kind === 'delivered' ? 'Teslimatı onayla' : 'Bildirimi kaydet'}</button>
    </form>}
  </>
}
