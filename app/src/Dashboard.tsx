import { useState } from 'react'
import { ArrowUpRight, Boxes, CalendarDays, ChevronDown, ChevronRight, ClipboardList, Factory, Truck, Warehouse, UsersRound } from 'lucide-react'
import './dashboard.css'

const stages = ['Üretimde', 'Sevke hazır', 'Malzeme bekliyor'] as const
const orders = [
  ['1048', 'İnegöl Salon Mobilya', 'Atlas yemek masası', 20, 0, '26 Ara', 'Montaj', 12],
  ['1047', 'Nilüfer Tasarım', 'Lina sandalye', 40, 1, '27 Ara', 'Paketleme', 40],
  ['1046', 'Mira İç Mimarlık', 'Meşe konsol', 8, 2, '28 Ara', 'Kaplama bekleniyor', 0],
  ['1045', 'Bursa Ev Concept', 'Ada sehpa', 16, 0, '29 Ara', 'Kesim', 6],
  ['1044', 'Orman Mobilya', 'Vera kitaplık', 12, 0, '30 Ara', 'Zımpara', 4],
  ['1043', 'Kent Dekor', 'Nova komodin', 24, 1, '31 Ara', 'Paketleme', 24],
] as const
const counts = stages.map((_, i) => orders.filter(row => row[4] === i).length)
const metrics = [
  {label:'Açık sipariş', value:orders.length, icon:ClipboardList, filter:-1},
  {label:stages[0], value:counts[0], icon:Factory, filter:0},
  {label:stages[1], value:counts[1], icon:Truck, filter:1},
  {label:stages[2], value:counts[2], icon:Boxes, filter:2},
]
const periods = [
  {label:'Son 7 gün', dates:['19','20','21','22','23','24','25'], values:[18,12,24,20,32,28,36]},
  {label:'Önceki 7 gün', dates:['12','13','14','15','16','17','18'], values:[16,20,12,28,26,24,18]},
]

export function Dashboard({onNavigate}: {onNavigate: (page:string) => void}) {
  const [filter, setFilter] = useState(-1)
  const [period, setPeriod] = useState(0)
  const [expanded, expand] = useState('')
  const week = periods[period]
  const rows = orders.filter(row => filter === -1 || row[4] === filter)
  return <div className="dash">
    <div className="d-head"><h1>Genel bakış</h1><span><CalendarDays size={16}/>25 Aralık 2026 · Demo</span></div>
    <div className="metrics" role="group" aria-label="Siparişleri duruma göre filtrele">
      {metrics.map(({label,value,icon:Icon,filter:key},i) =>
        <button key={key} className={'metric tone'+i} aria-pressed={filter===key}
          onClick={()=>{setFilter(filter===key?-1:key);expand('')}}>
          <span><Icon size={20}/></span><div>{label}<strong>{value}</strong></div>
        </button>)}
    </div>
    <div className="d-grid">
      <div className="d-box">
        <div className="d-head"><h2>Tamamlanan üretim</h2>
          <select aria-label="Üretim dönemi" value={period} onChange={e=>setPeriod(Number(e.target.value))}>
            {periods.map((item,i)=><option key={i} value={i}>{item.label}</option>)}
          </select>
        </div>
        <p className="d-total"><strong>{week.values.reduce((a,b)=>a+b,0)}</strong> adet · {week.dates[0]}–{week.dates[6]} Aralık</p>
        <div className="d-chart" aria-label="Günlük üretim">
          {week.values.map((v,i)=><div key={i}><span style={{height:v*2.5+'%'}}><b>{v}</b></span><em>{week.dates[i]} Ara</em></div>)}
        </div>
      </div>
      <div className="d-box d-shortcuts">
        <h2>Hızlı erişim</h2>
        {([['Şubeler ve depolar',Warehouse], ['Müşteri ve tedarikçi',UsersRound], ['Rezervasyon örneği',Boxes]] as const).map(([name,Icon]) =>
          <button key={name} onClick={()=>onNavigate(name)}><Icon size={19}/>{name}<ArrowUpRight size={16}/></button>)}
      </div>
    </div>
    <div className="d-box d-list">
      <div className="d-head"><h2>{filter<0?'Açık siparişler':stages[filter]} ({rows.length})</h2>
        {filter>=0 && <button onClick={()=>setFilter(-1)}>Tümünü göster</button>}</div>
      <div className="d-row d-labels"><span>Sipariş</span><span>Müşteri</span><span>Ürün</span><span>Teslim</span><span>Durum</span></div>
      {rows.map(([id,name,product,quantity,status,date,step,done])=>
        <div className="d-item" key={id}>
          <button className="d-row" aria-expanded={expanded===id} onClick={()=>expand(expanded===id?'':id)}>
            <b>#{id}</b><strong>{name}</strong><span>{product}</span><span>{date}</span>
            <span className={'d-chip tone'+(status+1)}>{stages[status]}</span>
            {expanded===id?<ChevronDown size={16}/>:<ChevronRight size={16}/>}
          </button>
          {expanded===id && <div className="d-detail"><b>{step}</b><progress value={done} max={quantity} aria-label="Tamamlanan miktar"/>{done} / {quantity} adet tamamlandı</div>}
        </div>)}
    </div>
  </div>
}
