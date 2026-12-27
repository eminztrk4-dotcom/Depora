import type { PartyStore } from './partyStore'
import { Pencil, Search, FileSpreadsheet } from 'lucide-react'
import './parties.css'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  addSingleParty,
  applyPartyImport,
  previewPartyImport,
  sampleImportCsv,
  type ImportPreviewResult,
  type Party,
  type PartyKind,
} from './domain/parties'

export const initialParties: Party[] = [
  { id: 'customer-mus-001', kind: 'customer', code: 'MUS-001', name: 'İnegöl Salon Mobilya', phone: '0224 000 00 01' },
  { id: 'supplier-ted-001', kind: 'supplier', code: 'TED-001', name: 'Yıldız Sunta A.Ş.', phone: '0224 000 00 10' },
]

const statusLabel = {
  valid: 'Geçerli',
  duplicate: 'Atlanacak',
  error: 'Hatalı',
} as const

export function PartiesView({store}: {store?: PartyStore}) {
  const [attempt, retry] = useState(0)
  const [result, setResult] = useState<{source: PartyStore, rows: Party[] | null, missing?: boolean}>()
  useEffect(() => {
    if (!store) return
    let current = true
    store.list().then(rows => {
      if (current) setResult({source: store, rows})
    }).catch(error => {
      if (current) setResult({source: store, rows: null, missing: error?.code === 'PGRST205'})
    })
    return () => { current = false }
  }, [store, attempt])

  if (store && result?.source !== store) return <p role="status">Kartlar yükleniyor…</p>
  if (store && !result?.rows) return <>
    <p role="alert">{result?.missing ? 'Kartlar için veritabanı kurulumu bekleniyor. Örnek firmada ekranı deneyebilirsiniz.' : 'Kartlar yüklenemedi. Bağlantınızı ve firma erişiminizi kontrol edin.'}</p>
    <button onClick={() => { setResult(undefined); retry(n => n + 1) }}>Tekrar dene</button>
  </>
  return <Directory key={store ? 'live' : 'demo'} store={store} initial={store ? result?.rows ?? [] : initialParties} />
}

type Area = 'form' | 'list' | 'csv'
function Directory({store, initial}: {store?: PartyStore, initial: Party[]}) {
  const [kind, setKind] = useState<PartyKind>('customer')
  const [parties, setParties] = useState(initial)
  const [editing, setEditing] = useState<Party>()
  const [query, setQuery] = useState('')
  const [csvText, setCsvText] = useState('')
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null)
  const [message, setMessage] = useState<{area: Area, text: string, error?: boolean}>()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const editor = useRef<HTMLFormElement>(null)
  const term = query.trim().toLocaleLowerCase('tr-TR')
  const visible = parties.filter(row => row.kind === kind &&
    [row.code, row.name, row.phone].some(value => value?.toLocaleLowerCase('tr-TR').includes(term)))
  const title = kind === 'customer' ? 'müşteri' : 'tedarikçi'

  function feedback(area: Area) {
    return message?.area === area && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>
  }

  async function run(area: Area, action: () => Promise<void>, reading = false) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setMessage({area, text: reading ? 'Dosya okunuyor…' : 'Kaydediliyor…'})
    try {
      await action()
    } catch {
      setMessage({area, error: true, text: reading ? 'Dosya okunamadı. Dosyayı tekrar seçin.' :
        'Kayıt doğrulanamadı. Bağlantınızı ve kart kodunu kontrol edip tekrar deneyin.'})
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  function switchKind(next: PartyKind) {
    if (kind === next) return
    setKind(next)
    setEditing(undefined)
    setQuery('')
    setCsvText('')
    setPreview(null)
    setMessage(undefined)
  }

  function update(row: Party, area: 'list' | 'form') {
    void run(area, async () => {
      const saved = store ? await store.update(row) : row
      setParties(parties.map(item => item.id === row.id ? saved : item))
      setEditing(undefined)
      setMessage({area, text: saved.code + ' güncellendi.'})
    })
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const read = (key: string) => String(data.get(key) ?? '').trim()
    const result = addSingleParty(editing ? [] : parties, {
      kind, code: editing?.code ?? read('code'), name: read('name'), phone: read('phone'), note: read('note')
    })
    if (result.error) return setMessage({area:'form', error:true, text:result.error})
    const row = result.parties[result.parties.length - 1]
    if (editing) return update({...editing, name: row.name, phone: row.phone, note: row.note}, 'form')
    void run('form', async () => {
      const added = store ? await store.insert([row]) : [row]
      if (!added.length) return setMessage({area:'form', error:true, text:'Bu kod zaten kayıtlı. Listeyi yenileyin.'})
      setParties([...added, ...parties])
      setQuery('')
      setPreview(null)
      form.reset()
      setMessage({area:'form', text:row.code + ' eklendi.'})
    })
  }

  function changeCsv(text: string) {
    setCsvText(text)
    setPreview(null)
    setMessage(undefined)
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    event.currentTarget.value = ''
    changeCsv('')
    void run('csv', async () => changeCsv(await file.text()), true)
  }

  function apply() {
    if (!preview?.validCount) return
    if (store && preview.validCount > 500) {
      setMessage({area:'csv', error:true, text:'Tek seferde en fazla 500 geçerli kart aktarabilirsiniz. Dosyayı bölüp tekrar önizleyin.'})
      return
    }
    void run('csv', async () => {
      const result = applyPartyImport(preview, parties)
      const rows = result.parties.slice(parties.length)
      const added = store ? await store.insert(rows) : rows
      const next = [...added, ...parties]
      setParties(next)
      setQuery('')
      setPreview(added.length === rows.length ? previewPartyImport(csvText, next, kind) : null)
      setMessage({area:'csv', text: added.length + ' eklendi, ' +
        (result.skippedDuplicateCount + rows.length - added.length) + ' mükerrer atlandı, ' +
        result.rejectedCount + ' hatalı satır alınmadı.'})
    })
  }

  return (
    <fieldset className="parties" disabled={busy} aria-label="Müşteri ve tedarikçi kartları">
      <h2>Müşteri ve tedarikçi</h2>
      {(!store || store.demo) && <p className="demo-warning">Yerel demo · Kayıtlar firma değiştirildiğinde veya sayfa yenilendiğinde silinir.</p>}
      <div className="tabs" role="group" aria-label="Kart türü">
        {(['customer','supplier'] as const).map(type =>
          <button key={type} aria-pressed={kind === type} onClick={() => switchKind(type)}>
            {type === 'customer' ? 'Müşteriler' : 'Tedarikçiler'} ({parties.filter(p => p.kind === type).length})
          </button>)}
      </div>

      <form className="party-editor" key={editing?.id ?? kind} ref={editor} onSubmit={save} noValidate>
        <h3>{editing ? 'Kartı düzenle' : 'Yeni ' + title}</h3>
        <div className="party-fields">
          <label>Kod<input name="code" required readOnly={!!editing} defaultValue={editing?.code} /></label>
          <label>Ad / Unvan<input name="name" required defaultValue={editing?.name} /></label>
          <label>Telefon<input type="tel" name="phone" defaultValue={editing?.phone} placeholder="İsteğe bağlı" /></label>
          <label>Not<input name="note" defaultValue={editing?.note} placeholder="İsteğe bağlı" /></label>
        </div>
        <div className="actions">
          <button type="submit">{editing ? 'Değişiklikleri kaydet' : 'Kaydı ekle'}</button>
          {editing && <button type="button" className="secondary" onClick={() => {
            setEditing(undefined)
            setMessage(undefined)
          }}>Vazgeç</button>}
        </div>
        {feedback('form')}
      </form>

      <label className="party-search"><Search size={17} aria-hidden="true" />
        <input type="search" aria-label="Kart ara" placeholder="Kod, unvan veya telefon ara" value={query}
          onChange={e => setQuery(e.target.value)} />
      </label>
      {feedback('list')}
      {!visible.length ? <p role="status">{term ? 'Aramanızla eşleşen kart yok.' : 'Kayıtlı ' + title + ' yok.'}</p> :
        <table className="data-table party-list">
          <thead><tr><th>Kod</th><th>Ad / Unvan</th><th>Telefon</th><th>Durum</th><th>İşlemler</th></tr></thead>
          <tbody>{visible.map(item => <tr key={item.id}>
            <td>{item.code}</td><td><strong>{item.name}</strong>{item.note && <div>{item.note}</div>}</td>
            <td>{item.phone || '—'}</td>
            <td><span className={item.active === false ? 'badge badge-duplicate' : 'badge badge-valid'}>
              {item.active === false ? 'Pasif' : 'Aktif'}</span></td>
            <td><div className="party-tools">
              <button className="secondary" aria-label={'Düzenle ' + item.code} onClick={() => {
                setEditing(item)
                setMessage(undefined)
                requestAnimationFrame(() => editor.current?.querySelector<HTMLInputElement>('input[name=name]')?.focus())
              }}><Pencil size={14} aria-hidden="true" />Düzenle</button>
              <button className="secondary" disabled={!!editing}
                onClick={() => update({...item, active: item.active === false}, 'list')}>
                {item.active === false ? 'Aktif yap' : 'Pasif yap'}</button>
            </div></td>
          </tr>)}</tbody>
        </table>}

      <div className="import-box" key={`import-${kind}`}>
        <h3><FileSpreadsheet size={19} aria-hidden="true" />Toplu aktarım (CSV önizleme)</h3>
        <p>{store && 'Tek seferde en fazla 500 kart aktarabilirsiniz. '}Her satır bir {title} kartı oluşturur. İlk satırda kod ve ad başlıkları zorunludur.</p>
        <label>CSV dosyası seç<input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={handleFile} /></label>
        <label>Veya satırları yapıştır
          <textarea rows={4} value={csvText} onChange={event => changeCsv(event.target.value)}
            placeholder="kod;ad;telefon;not" />
        </label>
        <div className="actions">
          {(!store || store.demo) && <button className="secondary" onClick={() => changeCsv(sampleImportCsv)}>Örnek hatalı veri yükle</button>}
          <button onClick={() => {
            setMessage(undefined)
            setPreview(previewPartyImport(csvText, parties, kind))
          }}>Önizle</button>
        </div>
        {preview?.headerError && <p role="alert">{preview.headerError}</p>}
        {preview && !preview.headerError && (
          <div className="preview-result">
            <p role="status">
              Geçerli: <b>{preview.validCount}</b> · Atlanacak: <b>{preview.duplicateCount}</b> · Hatalı: <b>{preview.errorCount}</b>
            </p>
            <table className="data-table csv-grid">
              <thead>
                <tr>
                  <th>Satır</th>
                  <th>Kod</th>
                  <th>Durum</th>
                  <th>Açıklama</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map(row => (
                  <tr key={row.rowNumber}>
                    <td>{row.rowNumber}</td>
                    <td>{row.code || '—'}</td>
                    <td>
                      <span className={`badge badge-${row.status}`}>{statusLabel[row.status]}</span>
                    </td>
                    <td>{row.reasons.length > 0 ? row.reasons.join(', ') : row.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <button
              type="button"
              disabled={preview.validCount === 0}
              onClick={apply}
            >
              Geçerli satırları aktar ({preview.validCount})
            </button>
          </div>
        )}
        {feedback('csv')}
      </div>
    </fieldset>
  )
}
