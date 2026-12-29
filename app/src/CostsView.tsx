import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { CostStore } from './costStore.ts'
import { calculate, type Snapshot, type Inputs } from './domain/cost.ts'
import './costs.css'

type Data = Awaited<ReturnType<CostStore['list']>>
const money = new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'})
const percent = new Intl.NumberFormat('tr-TR',{maximumFractionDigits:2})
const date = new Intl.DateTimeFormat('tr-TR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Istanbul'})
const fields = {
  minutes:'Net çalışma (dk)', hourly:'Saatlik ücret (TL)', packaging:'Ambalaj (TL)',
  overhead:'Genel gider (TL)', extraWaste:'Ek fire (TL)',
}
const material = () => ({name:'', quantity:'', rate:''})
const empty = ():Inputs => ({materials:[material()], minutes:'', hourly:'', packaging:'', overhead:'', extraWaste:''})
const decimal = (s:string) => s.trim().replace(',', '.')
function clean(inputs:Inputs):Inputs {
  const result = {...inputs,materials:inputs.materials.map(m => ({
    name:m.name.trim(), quantity:decimal(m.quantity), rate:decimal(m.rate)
  }))}
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) result[key] = decimal(inputs[key])
  return result
}
function evaluate(inputs:Inputs,sale:string) {
  try { return calculate(clean(inputs),sale) } catch { return null }
}

export function CostsView({store}:{store:CostStore}) {
  const [result,setResult] = useState<{source:CostStore,data:Data|null}>()
  const [revision,refresh] = useState(0)
  const [selected,choose] = useState('')
  const [notice,notify] = useState('')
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
  const data = result?.source === store ? result.data : undefined
  const line = data?.lines.find(l => l.id === selected) ?? data?.lines[0]
  const [busy,setBusy] = useState(false)
  return <div className="costs">
    <h2>Sipariş maliyetleri</h2>
    {notice && <p role="status">{notice}</p>}
    {data === undefined ? <p role="status">Raporlar yükleniyor…</p> : !data ? <>
      <p role="alert">Raporlar alınamadı. Bağlantınızı kontrol edin.</p>
      <button onClick={reload}>Tekrar dene</button>
    </> : !line ? <p>Henüz maliyeti hesaplanacak sipariş satırı yok.</p> : <>
      <label>Sipariş satırı<select disabled={busy} value={line.id} onChange={e => {choose(e.target.value);notify('')}}>
        {data.lines.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
      </select></label>
      <Report key={line.id} {...{line,data,store,busy,setBusy}} saved={() => {
        choose(line.id)
        notify('Maliyet raporu kaydedildi.')
        reload()
      }} />
    </>}
  </div>
}

function Report({line,data,store,busy,setBusy,saved}:{
  line:Data['lines'][number],data:Data,store:CostStore,busy:boolean,setBusy:(value:boolean)=>void,saved:()=>void
}) {
  const [plan,setPlan] = useState(empty)
  const [actual,setActual] = useState(empty)
  const [error,fail] = useState('')
  const lock = useRef(false)
  const keys = useRef(new Map<string,string>())
  const reports = data.reports.filter(r => r.lineId === line.id).sort((a,b) => Date.parse(b.createdAt)-Date.parse(a.createdAt))
  const sale = line.sale
  const valid = evaluate(plan,sale) && evaluate(actual,sale) && [plan,actual].some(input =>
    input.materials.some(row => Object.values(row).some(value => value.trim())) ||
    Object.values(input).some(value => typeof value === 'string' && value.trim()))
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!valid || lock.current) return
    lock.current = true
    setBusy(true)
    fail('')
    const snapshot:Snapshot = {sale,plan:clean(plan),actual:clean(actual)}
    const key = JSON.stringify(snapshot)
    try {
      const id = keys.current.get(key) ?? crypto.randomUUID()
      keys.current.set(key,id)
      await store.save(line.id,snapshot,id)
      saved()
    } catch {
      fail('Kayıt doğrulanamadı. Bilgileri ve bağlantınızı kontrol edip tekrar deneyin.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return <>
    <strong>Satır satış toplamı · {money.format(Number(decimal(sale)))}</strong>
    <p>Belgelerdeki satır toplamlarını TL olarak girin. Vergi ve iskonto esaslarını satışla aynı tutun. Duraklamaları süreden çıkarın.</p>
    <p className="cost-warn">Tüketime dahil edilen fireyi tekrar eklemeyin. Gider yoksa 0 girin, bilinmiyorsa boş bırakın.</p>
    <form onSubmit={save}>
      <fieldset disabled={busy} className="cost-pair">
        <Panel title="Planlanan" inputs={plan} sale={sale} change={setPlan}/>
        <Panel title="Gerçekleşen" inputs={actual} sale={sale} change={setActual}/>
      </fieldset>
      <p>Katkı, satıştan maliyet çıkarılarak hesaplanır. Şirketin net kârını göstermez.</p>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy || !valid}>{busy ? 'Kaydediliyor…' : 'Raporu kaydet'}</button>
    </form>
    <h3>Geçmiş raporlar ({reports.length})</h3>
    {!reports.length && <p>Bu satır için kayıtlı rapor yok.</p>}
    {reports.map(({id,createdAt,snapshot}) => <details key={id}>
      <summary>{date.format(new Date(createdAt))} · Satış {money.format(Number(decimal(snapshot.sale)))}</summary>
      <div className="cost-pair">
        <Panel title="Planlanan" inputs={snapshot.plan} sale={snapshot.sale}/>
        <Panel title="Gerçekleşen" inputs={snapshot.actual} sale={snapshot.sale}/>
      </div>
    </details>)}
  </>
}

function Panel({title,inputs,sale,change}:{
  title:string,inputs:Inputs,sale:string,change?:(value:Inputs)=>void
}) {
  const result = evaluate(inputs,sale)
  const rows = inputs.materials
  return <section className="cost-panel" aria-label={title}>
    <h3>{title}</h3>
    {rows.map((row,i) => <div className="cost-material" key={i}>
      {(['name','quantity','rate'] as const).map(key => <label key={key}>
        {key === 'name' ? 'Malzeme ' + (i+1) : key === 'quantity' ? 'Miktar' : 'Birim fiyat (TL)'}
        <input value={row[key]} readOnly={!change} inputMode={key === 'name' ? 'text' : 'decimal'}
          onChange={e => change?.({...inputs,materials:rows.map((r,j) => i === j ? {...r,[key]:e.target.value} : r)})}/>
      </label>)}
      {change && rows.length > 1 && <button type="button" className="secondary" aria-label={'Malzemeyi kaldır ' + (i+1)}
        onClick={() => change({...inputs,materials:rows.filter((_,j) => i !== j)})}><Trash2 size={15} aria-hidden="true"/></button>}
    </div>)}
    {change && <button type="button" className="secondary" onClick={() => change({...inputs,materials:[...rows,material()]})}>
      <Plus size={16} aria-hidden="true"/>Malzeme ekle</button>}
    <div className="cost-fields">
      {(Object.keys(fields) as (keyof typeof fields)[]).map(key => <label key={key}>{fields[key]}
        <input inputMode="decimal" readOnly={!change} value={inputs[key]} onChange={e => change?.({...inputs,[key]:e.target.value})}/>
      </label>)}
    </div>
    {!result ? <p role="alert">Negatif değer girmeyin. Dakika tam sayı olmalı. Miktarda en çok üç, tutarda iki ondalık basamak kullanın.</p> :
      result.total === null ? <p className="cost-warn">Eksik maliyet · Tüm kalemler girilince toplam hesaplanır.</p> :
      <dl>
        <dt>Toplam maliyet</dt><dd>{money.format(result.total)}</dd>
        <dt>Katkı</dt><dd>{result.contribution === null ? '—' : money.format(result.contribution)}</dd>
        <dt>Katkı oranı</dt><dd>{result.margin === null ? '—' : '%' + percent.format(result.margin)}</dd>
      </dl>}
  </section>
}
