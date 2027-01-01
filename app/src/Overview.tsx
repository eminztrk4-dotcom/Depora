import { useEffect, useState } from 'react'
import { Boxes, CalendarDays, ClipboardList, Factory, Truck } from 'lucide-react'
import type { OrderStore } from './orderStore'
import type { BatchStore } from './batchStore'
import type { ShippingStore } from './shippingStore'
import type { TaskStore } from './taskStore'
import { balance } from './stockStore'
import { Dashboard } from './Dashboard'

type Sources = {orders:OrderStore,batches:BatchStore,shipping:ShippingStore,tasks:TaskStore}
const groups = ['Açık satırlar','Gecikenler','Malzeme açığı','Kritik stok','Yeni görev','Duran işler','Üretim kabulü','Teslim edilenler']
const icons = [ClipboardList,CalendarDays,Boxes,Boxes,ClipboardList,Factory,Factory,Truck]
type Row = {id:string,title:string,detail:string,page:string,resolved:boolean}
async function load({orders,batches,shipping,tasks}:Sources) {
  const rows = groups.map(()=>[] as Row[])
  const unavailable = new Set<number>()
  const warnings:Row[] = []
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'}).format(new Date())
  const [data,work,ship,team] = await Promise.allSettled([orders.list(),batches.list(),shipping.list(),tasks.list()])
  if(data.status==='fulfilled') {
    const {catalog,events,warehouses} = data.value
    if(!warehouses.length) unavailable.add(3)
    else for(const p of catalog.products) {
      if(!p.minStock || p.active===false) continue
      const variants = catalog.variants.filter(v=>v.productId===p.id)
      if(!variants.length) { unavailable.add(3); continue }
      const free = variants.reduce((sum,v)=>sum+warehouses.reduce((n,w)=>n+balance(events,w.id,v.id).available,0),0)
      if(Number(free.toFixed(3))<p.minStock) rows[3].push({id:p.id,title:p.name,
        detail:'Serbest '+Number(free.toFixed(3))+' / minimum '+p.minStock+' '+p.unit,page:'Stok hareketleri',resolved:false})
    }
  } else unavailable.add(3)
  if(ship.status==='fulfilled') {
    if(data.status!=='fulfilled') unavailable.add(1)
    const dates = new Map(data.status==='fulfilled'?data.value.orders.map(o=>[o.id,o.dueDate]):[])
    for(const l of ship.value.lines) {
      const date = dates.get(l.orderId)?.slice(0,10)
      const row = {id:l.id,title:l.customer+' · '+l.product,page:'Sevkiyat',resolved:l.delivered===l.quantity,
        detail:'Teslim '+l.delivered+' / '+l.quantity+' · '+(date || 'Termin alınamadı')+' · '+l.orderId}
      rows[row.resolved?7:0].push(row)
      if(!row.resolved && date && date<today) rows[1].push(row)
      if(!row.resolved && !date) unavailable.add(1)
    }
    for(const b of ship.value.batches) if(b.available>0) rows[6].push({id:b.id,title:'Parti '+b.id,
      detail:b.available+' adet depo kabulü bekliyor',page:'Sevkiyat',resolved:false})
  } else for(const i of [0,1,6,7]) unavailable.add(i)
  if(work.status==='fulfilled') {
    for(const p of work.value.plans) if(p.remaining>p.plannable)
      (p.warning ? warnings : rows[2]).push({id:p.lineId,title:p.customer+' · '+p.product,
        detail:p.warning || 'Planlanamayan adet '+(p.remaining-p.plannable),page:'Üretim planı',resolved:false})
  } else unavailable.add(2)
  if(team.status==='fulfilled') {
    for(const t of team.value.tasks) {
      const row = {id:t.workId,title:t.name,detail:t.issue || 'Parti '+t.batchId,page:'İş atamaları',resolved:false}
      if(t.state==='paused') rows[5].push(row)
      else if(t.issue && t.state!=='finished') warnings.push(row)
      if(t.workerId && t.state==='idle' && t.started>t.good+t.scrap+t.rework) rows[4].push(row)
    }
  } else {unavailable.add(4);unavailable.add(5)}
  return {rows,unavailable,warnings}
}

export function Overview({orders,batches,shipping,tasks,onNavigate}:Sources & {onNavigate:(name:string)=>void}) {
  const [data,set] = useState<Awaited<ReturnType<typeof load>>>()
  const [filter,select] = useState(0)
  const [version,reload] = useState(0)
  const [sample,show] = useState(false)
  const [failed,fail] = useState(false)
  useEffect(()=>{
    let active = true
    load({orders,batches,shipping,tasks}).then(d=>{if(active)set(d)},()=>{if(active)fail(true)})
    return ()=>{active=false}
  },[orders,batches,shipping,tasks,version])
  return <div className="dash overview">
    <div className="d-head"><h1>Genel bakış</h1>
      <button onClick={()=>{set(undefined);fail(false);reload(version+1)}}>Yenile</button></div>
    {!data ? <p>{failed?'Özet alınamadı.':'Özet yükleniyor…'}</p> : <>
      {data.unavailable.size>0 && <p className="overview-warning" role="status">
        Eksik veri · {[...data.unavailable].map(i=>groups[i]).join(', ')}. Bağlantıyı ve kayıtları kontrol edip yenileyin.
      </p>}
      {data.warnings.length>0 && <section className="d-box">
        <h2>Planlama ve iş bildirimleri</h2>
        {data.warnings.map(row=><article className="d-item" key={row.page+row.id}>
          <strong>{row.title}</strong><p>{row.detail}</p>
          <button onClick={()=>onNavigate(row.page)}>{row.page} →</button>
        </article>)}
      </section>}
      <div className="metrics">{groups.map((name,i)=>{
        const Icon = icons[i]
        return <button key={name} className={'metric tone'+i%4} aria-pressed={filter===i} onClick={()=>select(i)}>
          <span><Icon size={20}/></span><div>{name}<strong>{data.unavailable.has(i)?'—':data.rows[i].length}</strong></div>
        </button>
      })}</div>
      <section className="d-box" aria-label="Filtrelenmiş kayıtlar">
        <h2>{groups[filter]}</h2>
        {data.unavailable.has(filter) && <p>{data.rows[filter].length
          ? 'Liste eksik olabilir. Yalnızca doğrulanabilen kayıtlar gösteriliyor.'
          : 'Veri alınamadı. Bağlantıyı ve kurulum durumunu kontrol edin.'}</p>}
        {!data.unavailable.has(filter) && !data.rows[filter].length && <p>Bu filtrede kayıt yok.</p>}
        {data.rows[filter].map(row=>
          <article className="d-item" key={row.id}>
            <strong>{row.title}</strong><p>{row.detail}</p>
            <small>{row.resolved?'Çözüldü':'Açık'} · {row.id}</small>
            <button onClick={()=>onNavigate(row.page)}>{row.page} →</button>
          </article>)}
      </section>
    </>}
    {orders.demo && <button onClick={()=>show(!sample)}>{sample?'Örnekleri gizle':'Sabit örnek verileri göster'}</button>}
    {orders.demo && sample && <Dashboard onNavigate={onNavigate}/>}
  </div>
}
