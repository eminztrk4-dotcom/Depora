import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Clock3, RefreshCw, UserRound } from 'lucide-react'
import type { Task, TaskAction, TaskStore } from './taskStore'
import './tasks.css'

type Data = Awaited<ReturnType<TaskStore['list']>>
type Request = {workId:string, action:TaskAction, quantity:number, note:string}
type Command = Request | {workId:string, workerId:string}
type Send = (command:Command) => void
const states = {idle:'Bekliyor', running:'Çalışıyor', paused:'Duraklatıldı', finished:'Oturum kapandı'}
const labels:Record<TaskAction,string> = {
  begin:'Başlat', pause:'Duraklat', resume:'Devam et', finish:'Oturumu bitir',
  good:'Sağlam', scrap:'Fire', rework:'Yeniden işleme', issue:'Sorun bildir',
}
const minutes = new Intl.NumberFormat('tr-TR',{maximumFractionDigits:2})

// Stable short labels with collision handling for the current roster.
function codes(ids:string[]) {
  const result = new Map<string,string>()
  const used = new Set<string>()
  for (const id of [...new Set(ids)].sort()) {
    const text = id.replace(/-/g,'').toUpperCase()
    const base = text.length > 8 ? text.slice(0,4) + text.slice(-4) : text
    let code = base
    let n = 1
    while (used.has(code)) code = base + '-' + (++n)
    used.add(code)
    result.set(id,code)
  }
  return result
}

export function TasksView({store}:{store:TaskStore}) {
  const [snapshot, setSnapshot] = useState<{source:TaskStore, data:Data|null}>()
  const [revision, refresh] = useState(0)
  const [busy, setBusy] = useState('')
  const [notice, notify] = useState('')
  const [failed, setFailed] = useState<Command>()
  const lock = useRef(false)
  const requests = useRef(new Map<string,string>())
  useEffect(() => {
    let current = true
    store.list().then(data => {
      if (current) setSnapshot({source:store,data})
    }).catch(() => {
      if (current) setSnapshot({source:store,data:null})
    })
    return () => { current = false }
  },[store,revision])

  function reload() {
    setSnapshot(undefined)
    setFailed(undefined)
    refresh(n => n+1)
  }

  async function send(command:Command) {
    if (lock.current) return
    lock.current = true
    setBusy(command.workId)
    setFailed(undefined)
    notify('')
    try {
      if ('workerId' in command) {
        await store.assign(command.workId,command.workerId)
        notify('Görev ataması kaydedildi.')
      } else {
        const {workId,action,quantity,note} = command
        const signature = JSON.stringify([workId,action,quantity,note])
        const requestId = requests.current.get(signature) ?? crypto.randomUUID()
        requests.current.set(signature,requestId)
        await store.log(workId,action,quantity,note,requestId)
        requests.current.delete(signature)
        notify(quantity ? labels[action] + ' bildirimi kaydedildi (' + quantity + ' adet).' :
          action === 'issue' ? 'Sorun bildirildi.' : 'Çalışma durumu güncellendi.')
      }
      reload()
    } catch {
      setFailed(command)
    } finally {
      lock.current = false
      setBusy('')
    }
  }

  const data = snapshot?.source === store ? snapshot.data : undefined
  const tasks = data?.tasks ?? []
  const workers = store.owner && data ? [...new Set(data.workers)] : []
  const staff = codes([...workers,...tasks.flatMap(t => t.workerId ? [t.workerId] : [])])
  const batches = codes(tasks.map(t => t.batchId))
  const running = tasks.find(t => t.state === 'running')
  return <div className="tasks">
    <div className="task-bar">
      <h2>{store.owner ? 'İş atamaları' : 'Görevlerim'}</h2>
      {store.demo && <small>Yerel demo</small>}
      {data && <button className="secondary" disabled={!!busy} onClick={() => {notify(''); reload()}}>
        <RefreshCw size={16} aria-hidden="true"/>Yenile</button>}
    </div>
    {notice && <p role="status">{notice}</p>}
    {data === undefined ? <p role="status">Görevler yükleniyor…</p> : data === null ? <>
      <p role="alert">Görev listesi alınamadı. Bağlantınızı ve erişiminizi kontrol edin.</p>
      <button onClick={reload}>Tekrar dene</button>
    </> : !tasks.length ? <p role="status">{store.owner ? 'Atanacak iş emri yok.' : 'Şu anda size atanmış görev yok.'}</p> : <>
      <p>Net çalışma süresi son yenileme anını gösterir. Duraklamalar süreye dahil edilmez.</p>
      {store.owner && !workers.length && <p role="status">Atama yapılabilecek aktif işçi yok.</p>}
      {tasks.map(task => {
        const remaining = task.started-task.good-task.scrap-task.rework
        return <article key={task.workId} className="task-card">
          <div className="task-bar">
            <h3>{task.position}. {task.name}</h3>
            <span className={'task-state ' + task.state}>{states[task.state]}</span>
          </div>
          <div className="task-info">
            <span>Parti {batches.get(task.batchId)}</span>
            <span><Clock3 size={16} aria-hidden="true"/>{minutes.format(task.minutes)} dk</span>
            {store.owner && <span><UserRound size={16} aria-hidden="true"/>
              {task.workerId ? 'P-' + staff.get(task.workerId) : 'Atanmadı'}</span>}
          </div>
          <div className="task-stats">
            <span>Hedef<b>{task.target}</b></span>
            <span>Başlatılan<b>{task.started}</b></span>
            <span>Sağlam<b>{task.good}</b></span>
            <span>Fire<b>{task.scrap}</b></span>
            <span>Yeniden işleme<b>{task.rework}</b></span>
            <span>Bildirilebilir<b>{remaining}</b></span>
          </div>
          {task.issue && <p className="task-alert"><strong>Son sorun</strong> · {task.issue}</p>}
          <fieldset disabled={!!busy}>
            {store.owner ? <Assignment {...{task,workers,staff,send}} /> :
              <Worker {...{task,remaining,send}} blocked={!!running && running.workId !== task.workId} />}
          </fieldset>
          {busy === task.workId && <p role="status">Kaydediliyor…</p>}
          {failed?.workId === task.workId && <div className="task-bar">
            <p role="alert">İşlem doğrulanamadı. Bağlantınızı ve görev durumunu kontrol edin.</p>
            <button className="secondary" onClick={() => send(failed)}>Tekrar dene</button>
          </div>}
        </article>
      })}
    </>}
  </div>
}

function Assignment({task,workers,staff,send}:{task:Task,workers:string[],staff:Map<string,string>,send:Send}) {
  const [worker, choose] = useState(task.workerId && workers.includes(task.workerId) ? task.workerId : '')
  if (task.state === 'running' || task.state === 'paused') return <p>Açık oturum kapandıktan sonra atama değiştirilebilir.</p>
  if (!workers.length) return null
  return <form className="task-form" onSubmit={e => {
    e.preventDefault()
    if (worker && worker !== task.workerId) send({workId:task.workId,workerId:worker})
  }}>
    <label>Personel<select required value={worker} onChange={e => choose(e.target.value)}>
      <option disabled value="">İşçi seçin</option>
      {workers.map(id => <option key={id} value={id}>P-{staff.get(id)}</option>)}
    </select></label>
    <button disabled={!worker || worker === task.workerId}>{task.workerId ? 'Atamayı değiştir' : 'Görevi ata'}</button>
  </form>
}

function Worker({task,remaining,blocked,send}:{task:Task,remaining:number,blocked:boolean,send:Send}) {
  const [kind, select] = useState<'good'|'scrap'|'rework'>('good')
  const [note, change] = useState('')
  const active = task.state === 'running'
  const paused = task.state === 'paused'
  const log = (action:TaskAction,quantity=0,text='') => send({workId:task.workId,action,quantity,note:text.trim()})
  function report(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const n = Number(fields.get('quantity'))
    if (active && Number.isSafeInteger(n) && n > 0 && n <= remaining)
      log(kind,n,String(fields.get('note') ?? ''))
  }
  return <div className="task-actions">
    {blocked && <p>Bu göreve geçmeden önce çalışan görevi duraklatın veya oturumunu bitirin.</p>}
    {!active && !paused && !remaining && <p>{task.started < task.target ?
      'Başlatılacak yeni adet bekleniyor.' : 'Başlatılan tüm adetler bildirildi.'}</p>}
    <div className="task-buttons">
      {!active && !paused && remaining > 0 && <button disabled={blocked} onClick={() => log('begin')}>Başlat</button>}
      {active && <button className="secondary" onClick={() => log('pause')}>Duraklat</button>}
      {paused && <button disabled={blocked} onClick={() => log('resume')}>Devam et</button>}
      {(paused || active) && <button className="secondary" onClick={() => log('finish')}>Oturumu bitir</button>}
    </div>
    {active && remaining > 0 && <form className="task-form" onSubmit={report}>
      <label>Bildirim türü<select value={kind} onChange={e => select(e.target.value as typeof kind)}>
        <option value="good">Sağlam</option><option value="scrap">Fire</option><option value="rework">Yeniden işleme</option>
      </select></label>
      <label>Adet<input name="quantity" type="number" required min="1" step="1" max={remaining}
        inputMode="numeric" placeholder={'En fazla ' + remaining} /></label>
      <label>Not (isteğe bağlı)<input name="note" /></label>
      <button>{labels[kind]} bildir</button>
    </form>}
    <form className="task-form" onSubmit={e => {e.preventDefault(); if (note.trim()) log('issue',0,note)}}>
      <label>Sorun açıklaması<input required value={note} onChange={e => change(e.target.value)} /></label>
      <button className="secondary" disabled={!note.trim()}>Sorun bildir</button>
    </form>
  </div>
}
