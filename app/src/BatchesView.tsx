import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ClipboardCheck, Factory, RefreshCw } from 'lucide-react'
import type { BatchStore, BatchData } from './batchStore'
import './batches.css'

type Plan = BatchData['plans'][number]
type Work = BatchData['batches'][number]['steps'][number]
type Action = {kind:'batch'|'start'|'good', id:string, quantity:number}
type Controls = {busy:boolean, run:(action:Action)=>void}
const count = new Intl.NumberFormat('tr-TR')
const timestamp = new Intl.DateTimeFormat('tr-TR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Istanbul'})
const day = (value:string) => value.slice(0,10).split('-').reverse().join('.')

export function BatchesView({store}:{store:BatchStore}) {
  const [result, setResult] = useState<{source:BatchStore,data:BatchData|null}>()
  const [keys] = useState(() => new Map<string,string>())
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
  return <div className="batches">
    <div className="batch-bar"><h2>Üretim planı</h2>{store.demo && <small>Yerel demo</small>}</div>
    {notice && <p role="status">{notice}</p>}
    {data === undefined ? <p role="status">Üretim planı yükleniyor…</p> : data === null ? <>
      <p role="alert">Plan ve iş emirleri alınamadı. Bağlantınızı kontrol edin.</p>
      <button onClick={() => reload(notice)}>Tekrar dene</button>
    </> : <Board requests={keys} {...{data,store,reload}} />}
  </div>
}

function Board({data,store,reload,requests}:{requests:Map<string,string>,data:BatchData,store:BatchStore,reload:(notice:string)=>void}) {
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState<{id:string,text:string}>()
  const lock = useRef(false)

  const plans = [...data.plans].sort((a,b) => a.dueDate.localeCompare(b.dueDate))
  const byLine = new Map(plans.map(p => [p.lineId,p]))
  const batches = [...data.batches].sort((a,b) => Date.parse(b.createdAt)-Date.parse(a.createdAt))

  async function run(action:Action) {
    if (lock.current) return
    const {id,kind,quantity} = action
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return
    lock.current = true
    setBusy(true)
    fail(undefined)
    try {
      const signature = JSON.stringify([kind,id,quantity])
      const requestId = requests.get(signature) ?? crypto.randomUUID()
      requests.set(signature,requestId)
      if (kind === 'batch') {
        await store.start(id,quantity,requestId)
        requests.delete(signature)
        reload(count.format(quantity) + ' adetlik parti başlatıldı. İlk iş emri açıldı ve malzemeler stoktan düşüldü.')
      } else {
        await store.report(id,kind,quantity,requestId)
        requests.delete(signature)
        reload(count.format(quantity) + (kind === 'good' ? ' adet sağlam bildirildi.' : ' adet başlatıldı.'))
      }
    } catch {
      fail({id,text:kind === 'batch'
        ? 'Parti başlangıcı doğrulanamadı. Ayrılan malzemeleri ve kalan adedi kontrol edin. Aynı miktarla tekrar deneyebilirsiniz.'
        : 'Bildirim doğrulanamadı. Önceki adımdaki sağlam adedi ve başlatılan miktarı kontrol edip tekrar deneyin.'})
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <>
    <div className="batch-bar"><h3><Factory size={18} aria-hidden="true"/>Sipariş satırları ({plans.length})</h3>
      <button className="secondary" disabled={busy} onClick={() => reload('')}><RefreshCw size={15} aria-hidden="true"/>Yenile</button>
    </div>
    {!plans.length && <p>Üretim planına alınacak sipariş satırı yok.</p>}
    {plans.map(plan => <article className="batch-card" key={plan.lineId}>
      <div className="batch-bar"><strong>{plan.product}</strong><span>Teslim {day(plan.dueDate)}</span></div>
      <p>{plan.customer} · Satır {plan.lineId}</p>
      <div className="batch-metrics">
        <span>Üretim ihtiyacı<b>{count.format(plan.production)}</b></span>
        <span>Başlatılan<b>{count.format(plan.started)}</b></span>
        <span>Kalan<b>{count.format(plan.remaining)}</b></span>
        <span>Planlanabilir<b>{count.format(plan.plannable)}</b></span>
      </div>
      {plan.warning && <p className="batch-warning">{plan.warning}</p>}
      <Start {...{plan,busy,run}} />
      {error?.id === plan.lineId && <p role="alert">{error.text}</p>}
    </article>)}
    <h3><ClipboardCheck size={18} aria-hidden="true"/>İş emirleri</h3>
    {!batches.length && <p>Parti başlattığınızda rota adımları burada görünür.</p>}
    {batches.map(batch => {
      const plan = byLine.get(batch.lineId)
      const steps = [...batch.steps].sort((a,b) => a.position-b.position)
      return <article key={batch.id} className="batch-card">
        <div className="batch-bar"><strong>{plan?.product ?? batch.lineId}</strong><small>{count.format(batch.quantity)} adet</small></div>
        <p>{plan?.customer} · {timestamp.format(new Date(batch.createdAt))}</p>
        <p>Parti {batch.id}</p>
        {steps.map(work => <section className="batch-step" key={work.id}>
          <div className="batch-bar"><strong>{work.position}. {work.name}</strong>
            <span>{work.good === work.target ? 'Tamamlandı' : work.started > 0 ? 'Devam ediyor' : 'Bekliyor'}</span>
          </div>
          <div className="batch-metrics">
            <span>Hedef<b>{count.format(work.target)}</b></span>
            <span>Başlatılan<b>{count.format(work.started)}</b></span>
            <span>Sağlam<b>{count.format(work.good)}</b></span>
            <span>Ek başlatılabilir<b>{count.format(work.available)}</b></span>
          </div>
          {work.position > 1 && work.good < work.target && !work.available && work.started < work.target &&
            <p>Ek başlangıç için önceki adımın sağlam bildirimi bekleniyor.</p>}
          <div className="batch-actions">
            {work.position > 1 && work.available > 0 && <Report kind="start" {...{work,busy,run}} />}
            {work.assigned && <p>Sağlam miktarı atanan çalışan bildirir.</p>}
            {!work.assigned && work.started > work.good && <Report kind="good" {...{work,busy,run}} />}
          </div>
          {error?.id === work.id && <p role="alert">{error.text}</p>}
        </section>)}
      </article>
    })}
  </>
}

function Start({plan,busy,run}:Controls & {plan:Plan}) {
  const [review, setReview] = useState(0)
  const limit = Math.min(plan.remaining,plan.plannable)
  if (plan.remaining <= 0) return <p>Bu satırda başlatılacak üretim kalmadı.</p>
  if (limit < 1) return plan.warning ? null : <p>Şu anda başlatılabilir miktar yok.</p>
  function inspect(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const n = Number(new FormData(e.currentTarget).get('quantity'))
    if (Number.isSafeInteger(n) && n > 0 && n <= limit) setReview(n)
  }
  return <form onSubmit={inspect}>
    <div className="batch-entry">
      <label>Parti adedi<input type="number" name="quantity" required min="1" max={limit} step="1"
        defaultValue={limit} readOnly={!!review} disabled={busy} /></label>
      {!review && <button disabled={busy}>Parti başlat</button>}
    </div>
    {!!review && <div className="batch-review">
      <p>Onayladığınızda {count.format(review)} adet için ayrılan malzemeler fiziksel stoktan düşülür ve rezervasyon azalır. İlk adım otomatik başlar.</p>
      <div className="batch-bar">
        <button type="button" className="secondary" disabled={busy} onClick={() => setReview(0)}>Vazgeç</button>
        <button type="button" disabled={busy} onClick={() => run({kind:'batch',id:plan.lineId,quantity:review})}>
          {busy ? 'Kaydediliyor…' : 'Onayla ve başlat'}</button>
      </div>
    </div>}
  </form>
}

function Report({work,kind,busy,run}:Controls & {work:Work,kind:'start'|'good'}) {
  const limit = kind === 'start' ? work.available : work.started-work.good
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const quantity = Number(new FormData(e.currentTarget).get('quantity'))
    if (Number.isSafeInteger(quantity) && quantity > 0 && quantity <= limit)
      run({kind,id:work.id,quantity})
  }
  return <form className="batch-entry" onSubmit={submit}>
    <label>{kind === 'start' ? 'Başlatılacak adet' : 'Sağlam adet'}
      <input type="number" name="quantity" min="1" max={limit} step="1" required placeholder={'En fazla ' + limit} disabled={busy} />
    </label>
    <button disabled={busy}>{kind === 'start' ? 'Başlat' : 'Sağlam bildir'}</button>
  </form>
}
