import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { hasBomCycle } from './domain/bom'
import { preview, type ProductionStore, type ProductionVersion, type Payload } from './productionStore'
import './production.css'

type Data = Awaited<ReturnType<ProductionStore['list']>>
type Kind = ProductionVersion['kind']
type Cut = NonNullable<Payload['cuts']>[number]

function indexCatalog({products, variants}: Data['catalog']) {
  const byId = new Map(products.map(p => [p.id, p]))
  return new Map(variants.flatMap(v => {
    const p = byId.get(v.productId)
    return p ? [[v.id, { ...p, id:v.id, sku:v.sku, title:[p.name, v.label, v.sku].join(' · ') }] as const] : []
  }))
}
type Items = ReturnType<typeof indexCatalog>
const whole = (unit:string) => ['adet','panel','paket'].includes(unit)
const number = new Intl.NumberFormat('tr-TR', {maximumFractionDigits: 10})

export function ProductionView({store}: {store:ProductionStore}) {
  const [loaded, setLoaded] = useState<{source:ProductionStore, data:Data | null}>()
  const [revision, refresh] = useState(0)
  const [target, select] = useState('')
  const [kind, setKind] = useState<Kind>('bom')
  const [busy, setBusy] = useState(false)
  const [notice, notify] = useState('')
  useEffect(() => {
    let current = true
    store.list().then(data => {
      if (current) setLoaded({source:store, data})
    }).catch(() => {
      if (current) setLoaded({source:store, data:null})
    })
    return () => { current = false }
  }, [store, revision])
  function reload() {
    setLoaded(undefined)
    refresh(n => n + 1)
  }
  if (loaded?.source !== store) return <p role="status">Üretim verileri yükleniyor…</p>
  if (!loaded.data) return <>
    {notice && <p role="status">{notice}</p>}
    <p role="alert">Üretim verileri alınamadı. Bağlantınızı kontrol edin.</p>
    <button onClick={reload}>Tekrar dene</button>
  </>
  const {catalog, versions} = loaded.data
  const items = indexCatalog(catalog)
  const targets = [...items.values()].filter(p => (p.kind === 'finished' || p.kind === 'semi') &&
    (p.active !== false || versions.some(v => v.variantId === p.id)))
  const product = targets.find(p => p.id === target) ??
    (store.demo ? targets.find(p => p.sku === 'ATL-CEV') : undefined) ?? targets[0]
  const history = versions.filter(v => v.variantId === product?.id && v.kind === kind)
    .sort((a,b) => b.version - a.version)

  return <div className="production">
    <div className="prod-head"><h2>Üretim reçeteleri ve rotalar</h2>{store.demo && <small>Yerel demo</small>}</div>
    {notice && <p role="status">{notice}</p>}
    {!product ? <p>Önce katalogda bir mamul veya yarı mamul varyantı oluşturun.</p> : <>
      <label>Ürün varyantı<select disabled={busy} value={product.id} onChange={e => { select(e.target.value); notify('') }}>
        {targets.map(p => <option key={p.id} value={p.id}>{p.title}{p.active === false ? ' · Pasif' : ''}</option>)}
      </select></label>
      <div className="prod-tabs" role="group" aria-label="Üretim tanımı">
        {(['bom','route'] as const).map(k => <button key={k} disabled={busy} aria-pressed={kind === k}
          className={kind === k ? '' : 'secondary'} onClick={() => { setKind(k); notify('') }}>
          {k === 'bom' ? 'Reçete ve kesim listesi' : 'Rota'}</button>)}
      </div>
      <Versions key={product.id + kind} {...{items, versions, history, store, kind, busy, setBusy}} target={product.id}
        saved={() => {
          select(product.id)
          notify(kind === 'bom' ? 'Yeni reçete sürümü kaydedildi.' : 'Yeni rota sürümü kaydedildi.')
          reload()
        }} />
    </>}
  </div>
}

type Context = {busy:boolean, setBusy:(value:boolean)=>void, items:Items, versions:ProductionVersion[], store:ProductionStore, target:string, kind:Kind, saved:()=>void}
function Versions(props:Context & {history:ProductionVersion[]}) {
  const {items, history, versions, target, kind} = props
  const [selected, pick] = useState(history[0]?.id)
  const [editing, edit] = useState(false)
  const root = history.find(v => v.id === selected)
  const title = kind === 'bom' ? 'reçete' : 'rota'
  if (editing) return <Editor {...props} initial={root?.payload} cancel={() => edit(false)} />
  return <>
    <div className="prod-head">
      {root && <label>Sürüm<select value={root.id} onChange={e => pick(e.target.value)}>
        {history.map((v,i) => <option value={v.id} key={v.id}>Sürüm {v.version}{i === 0 ? ' · Güncel' : ''}</option>)}
      </select></label>}
      {items.get(target)?.active !== false ?
        <button onClick={() => edit(true)}><Plus size={16} aria-hidden="true" />{root ? 'Yeni sürüm' : 'Yeni ' + title}</button> :
        <p>Pasif ürünün sürümleri yalnızca incelenebilir.</p>}
    </div>
    {!root ? <p>Bu varyant için kayıtlı {title} yok.</p> : kind === 'route' ?
      <ol className="prod-route">{root.payload.steps?.map((step,i) => <li key={i}>{step}</li>)}</ol> : <>
        <h3>Birim başına bileşenler</h3>
        {root.payload.lines?.map(line => {
          const p = items.get(line.componentId)
          const child = versions.find(v => v.id === line.childVersionId)
          return <div key={line.componentId} className="prod-row">
            <span>{p?.title ?? 'Tanımsız bileşen'}{child && <small>Alt reçete · Sürüm {child.version}</small>}</span>
            <b>{number.format(line.quantityPerUnit)} {p?.unit}</b>
          </div>
        })}
        <h3>Kesim listesi</h3>
        {!root.payload.cuts?.length ? <p>Kesim tanımlanmadı.</p> : root.payload.cuts.map((cut,i) =>
          <div key={i} className="prod-row">
            <span><b>{cut.name}</b> · {cut.material}<br />{cut.width} × {cut.length} × {cut.thickness} mm
              {cut.edges && ' · Bant ' + cut.edges}{cut.workOrder && ' · İş emri ' + cut.workOrder}</span>
            <b>{cut.quantity} adet</b>
          </div>)}
        <Requirements key={root.id} {...{root, versions, items}} />
      </>}
  </>
}

function Requirements({root, versions, items}: {root:ProductionVersion, versions:ProductionVersion[], items:Items}) {
  const [quantity, change] = useState('1')
  const [stock, setStock] = useState<Record<string,string>>({})
  const semi = new Set<string>()
  const visited = new Set<string>()
  const byId = new Map(versions.map(v => [v.id,v]))
  function visit(v:ProductionVersion) {
    if (visited.has(v.id)) return
    visited.add(v.id)
    for (const line of v.payload.lines ?? []) {
      if (items.get(line.componentId)?.kind === 'semi') semi.add(line.componentId)
      const child = line.childVersionId && byId.get(line.childVersionId)
      if (child) visit(child)
    }
  }
  visit(root)
  const ready = new Map([...semi].map(id => [id, Number(stock[id] ?? 0)]))
  const valid = (id:string,n:number) => Number.isFinite(n) && n >= 0 &&
    (!whole(items.get(id)?.unit ?? '') || Number.isSafeInteger(n))
  let needs: Map<string,number> | undefined
  let error = ''
  if (!(Number(quantity) > 0) || !valid(root.variantId,Number(quantity)) || [...ready].some(([id,n]) => !valid(id,n)))
    error = 'Üretim miktarı pozitif olmalı. Hazır miktar negatif olamaz. Adet, panel ve paket için tam sayı girin.'
  else {
    try { needs = preview(versions, root, Number(quantity), ready) }
    catch { error = 'İhtiyaç hesaplanamadı. Reçeteyi ve miktarları kontrol edin.' }
  }
  return <div className="prod-box">
    <h3>İhtiyaç önizlemesi</h3>
    <p>Hazır yarı mamuller önce kullanılır. Bu hesap stokları değiştirmez.</p>
    <div className="prod-grid">
      <label>Üretim miktarı ({items.get(root.variantId)?.unit})<input type="number" min="0" step="any"
        value={quantity} onChange={e => change(e.target.value)} /></label>
      {[...semi].map(id => <label key={id}>Hazır {items.get(id)?.title} ({items.get(id)?.unit})
        <input type="number" min="0" step="any" value={stock[id] ?? '0'}
          onChange={e => setStock({...stock,[id]:e.target.value})} /></label>)}
    </div>
    {error && <p role="alert">{error}</p>}
    {needs && <div role="status">{needs.size ? [...needs].map(([id,n]) =>
      <div key={id} className="prod-row"><span>{items.get(id)?.title}</span>
        <b>{number.format(n)} {items.get(id)?.unit}</b></div>) : <p>Ek malzeme gerekmiyor.</p>}</div>}
  </div>
}

const cutFields: [keyof Cut,string][] = [
  ['name','Parça adı'], ['material','Malzeme'], ['width','En (mm)'], ['length','Boy (mm)'],
  ['thickness','Kalınlık (mm)'], ['quantity','Adet'], ['edges','Bantlanacak kenarlar'], ['workOrder','İş emri']
]

function Editor({items,versions,store,target,kind,initial,cancel,saved,busy,setBusy}: Context & {initial?:Payload, cancel:()=>void}) {
  const bom = kind === 'bom'
  const [rows, setRows] = useState(() => Array.from({length:(bom ? initial?.lines : initial?.steps)?.length || 1},(_,i) => i))
  const [cuts, setCuts] = useState(() => initial?.cuts?.map((_,i) => i) ?? [])
  const next = useRef(Math.max(rows.length,cuts.length))
  const lock = useRef(false)
  const [error, fail] = useState('')
  const options = [...items.values()].filter(p => p.active !== false && p.id !== target && (p.kind === 'raw' || p.kind === 'semi'))

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current) return
    const data = new FormData(event.currentTarget)
    const read = (key:string) => String(data.get(key) ?? '').trim()
    const payload:Payload = {}
    if (bom) {
      const lines = rows.map(i => ({componentId:read('part'+i), quantityPerUnit:Number(read('qty'+i))}))
      if (new Set(lines.map(line => line.componentId)).size !== lines.length)
        return fail('Aynı bileşeni iki kez ekleyemezsiniz. Miktarı tek satırda belirtin.')
      for (const line of lines) {
        const unit = items.get(line.componentId)?.unit
        const qty = line.quantityPerUnit
        if (!unit || !Number.isFinite(qty) || qty <= 0) return fail('Bileşen seçin ve pozitif miktar girin.')
        if (whole(unit) && !Number.isSafeInteger(qty)) return fail('Adet, panel ve paket için tam sayı girin.')
      }
      const latest = new Map<string,ProductionVersion>()
      for (const v of versions) {
        if (v.kind === 'bom' && v.variantId !== target && v.version > (latest.get(v.variantId)?.version ?? 0))
          latest.set(v.variantId,v)
      }
      const edges = [...latest.values()].flatMap(v => (v.payload.lines ?? []).map(l => ({parentId:v.variantId,childId:l.componentId})))
      if (hasBomCycle([...edges,...lines.map(l => ({parentId:target,childId:l.componentId}))]))
        return fail('Bu reçete dolaylı olarak kendisini içeriyor. Bileşenleri kontrol edin.')
      payload.lines = lines
      payload.cuts = cuts.map(i => ({
        name:read('name'+i), material:read('material'+i), width:Number(read('width'+i)), length:Number(read('length'+i)),
        thickness:Number(read('thickness'+i)), quantity:Number(read('quantity'+i)), edges:read('edges'+i), workOrder:read('workOrder'+i)
      }))
      if (payload.cuts.some(c => !c.name || !c.material || !Number.isSafeInteger(c.quantity) ||
        [c.width,c.length,c.thickness,c.quantity].some(n => !Number.isFinite(n) || n <= 0)))
        return fail('Kesim için parça, malzeme, pozitif ölçüler ve tam adet girin.')
    } else {
      payload.steps = rows.map(i => read('step'+i))
      if (payload.steps.some(step => !step)) return fail('Her rota adımına bir ad verin.')
    }
    lock.current = true
    setBusy(true)
    fail('')
    try {
      await store.save(target,kind,payload)
      saved()
    } catch {
      fail('Sürüm kaydı doğrulanamadı. Seçtiğiniz ürünlerin aktif olduğunu ve bağlantınızı kontrol edin.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return <form onSubmit={submit}><fieldset className="prod-box" disabled={busy}>
    <h3>{bom ? 'Yeni reçete sürümü' : 'Yeni rota sürümü'}</h3>
    <p>Önceki sürümler korunur.{bom && ' Alt reçetelerin kaydetme anındaki güncel sürümleri kullanılır.'}</p>
    {bom && !options.length && <p role="status">Önce katalogda aktif bir hammadde veya yarı mamul oluşturun.</p>}
    {rows.map((i,j) => {
      const line = initial?.lines?.[i]
      const available = options.some(p => p.id === line?.componentId)
      return <div key={i} className="prod-edit">
        {bom ? <>
          <label>Bileşen {j+1}<select name={'part'+i} required defaultValue={available ? line?.componentId : ''}>
            <option value="" disabled>{line ? 'Aktif bileşen seçin' : 'Bileşen seçin'}</option>
            {options.map(p => <option key={p.id} value={p.id}>{p.title} ({p.unit})</option>)}
          </select></label>
          <label>Birim başına miktar<input name={'qty'+i} type="number" step="any" min="0" required defaultValue={line?.quantityPerUnit ?? 1} /></label>
        </> : <label>{j+1}. adım<input required name={'step'+i} defaultValue={initial?.steps?.[i]} /></label>}
        {rows.length > 1 && <button type="button" className="secondary" aria-label={(bom ? 'Bileşeni kaldır ' : 'Adımı kaldır ') + (j+1)}
          onClick={() => setRows(rows.filter(id => id !== i))}><Trash2 size={16} aria-hidden="true" /></button>}
      </div>
    })}
    <button type="button" className="secondary" onClick={() => setRows([...rows,next.current++])}>
      <Plus size={16} aria-hidden="true" />{bom ? 'Bileşen ekle' : 'Adım ekle'}</button>
    {bom && <>
      <h3>Kesim listesi</h3>
      {cuts.map((i,j) => <div key={i} className="prod-cut">
        <div className="prod-head"><strong>Parça {j+1}</strong>
          <button type="button" className="secondary" onClick={() => setCuts(cuts.filter(id => id !== i))}>Kesimi kaldır</button></div>
        <div className="prod-grid">{cutFields.map(([field,label]) => {
          const numeric = ['width','length','thickness','quantity'].includes(field)
          return <label key={field}>{label}<input name={field+i} type={numeric ? 'number' : 'text'}
            min={numeric ? 0 : undefined} step={numeric ? field === 'quantity' ? 1 : 'any' : undefined}
            required={field !== 'edges' && field !== 'workOrder'} defaultValue={initial?.cuts?.[i]?.[field]} /></label>
        })}</div>
      </div>)}
      <button type="button" className="secondary" onClick={() => setCuts([...cuts,next.current++])}>Kesim ekle</button>
    </>}
    {error && <p role="alert">{error}</p>}
    <div className="prod-head">
      <button className="secondary" type="button" onClick={cancel}>Vazgeç</button>
      <button disabled={bom && !options.length}>{busy ? 'Kaydediliyor…' : 'Sürümü kaydet'}</button>
    </div>
  </fieldset></form>
}
