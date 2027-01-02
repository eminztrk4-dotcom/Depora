import {useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'

type Grant = {warehouse_id:string,user_id:string}
type Row = {warehouse_id:string,warehouse_name:string,variant_id:string,sku:string,unit:string,physical:number,reserved:number}
type Data = {workers:string[],places:{id:string,name:string}[],grants:Grant[],rows:Row[]}
const empty:Data={workers:[],places:[],grants:[],rows:[]}
const fmt=new Intl.NumberFormat('tr-TR',{maximumFractionDigits:3})

export default function WarehouseView({client,org,owner,demo}:{
  client:SupabaseClient|null,org:string,owner:boolean,demo:Map<string,Grant>
}) {
  const [data,set]=useState<Data>()
  const [error,fail]=useState('')
  const [version,refresh]=useState(0)
  const [busy,lock]=useState(false)
  const [worker,choose]=useState('')
  const [place,select]=useState('')
  useEffect(()=>{
    let active=true
    async function load():Promise<Data>{
      if(!client) return owner ? {...empty,workers:['demo-001','demo-002'],grants:[...demo.values()],
        places:[{id:'main',name:'Merkez'},{id:'shop',name:'Atölye'}]} : empty
      const args={p_organization_id:org}
      if(!owner) {
        const rows:Row[]=[]
        for(;;) {
          const {data:page}=await client.rpc('warehouse_balances',args).order('warehouse_id').order('variant_id')
            .range(rows.length,rows.length+499).throwOnError()
          rows.push(...page)
          if(page.length<500) return {...empty,rows}
        }
      }
      const [members,places,grants]=await Promise.all([
        client.rpc('list_work_team',args).throwOnError(),
        client.from('warehouses').select('id,name').eq('organization_id',org).order('name').throwOnError(),
        client.rpc('list_warehouse_access',args).throwOnError()
      ])
      return {...empty,workers:members.data.map((m:{user_id:string})=>m.user_id),places:places.data,grants:grants.data}
    }
    load().then(d=>{if(active)set(d)},()=>{if(active)fail('Depo bilgileri alınamadı.')})
    return ()=>{active=false}
  },[org,client,owner,demo,version])
  function reload(){fail('');set(undefined);refresh(v=>v+1)}
  async function change(g:Grant,enabled:boolean){
    lock(true)
    try{
      if(client) await client.rpc('set_warehouse_access',{p_organization_id:org,p_user_id:g.user_id,
        p_warehouse_id:g.warehouse_id,p_enabled:enabled}).throwOnError()
      else if(enabled) demo.set(g.user_id+':'+g.warehouse_id,g)
      else demo.delete(g.user_id+':'+g.warehouse_id)
      reload()
    }catch{fail('İzin değişikliği doğrulanamadı. Listeyi yenileyin.')}
    finally{lock(false)}
  }
  return <div style={{overflowWrap:'anywhere',minWidth:0}}>
    <h2>{owner?'Depo erişimi':'Depo miktarları'}</h2>
    <p>Yalnızca seçilen depodaki miktarlar görünür. Bu izin fiyatları göstermez ve stok değişikliğine izin vermez.</p>
    {!client && <small>Yerel demo · Firma değişince deneme izinleri sıfırlanır.</small>}
    {error && <p role="alert">{error}</p>}
    <button className="secondary" disabled={busy} onClick={reload}>Listeyi yenile</button>
    {!data ? !error && <p>Yükleniyor…</p> : owner ? <>
      <label>Çalışan hesabı<select value={worker} onChange={e=>choose(e.target.value)}>
        <option value="">Çalışan seçin</option>
        {data.workers.map(id=><option key={id}>{id}</option>)}
      </select></label>
      <label>Yetki verilecek depo<select value={place} onChange={e=>select(e.target.value)}>
        <option value="">Depo seçin</option>
        {data.places.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
      </select></label>
      <button disabled={busy||!worker||!place||data.grants.some(g=>g.user_id===worker&&g.warehouse_id===place)}
        onClick={()=>change({user_id:worker,warehouse_id:place},true)}>Görüntüleme izni ver</button>
      <h3>Depo izinleri ({data.grants.length})</h3>
      {data.grants.map(g=><article key={g.user_id+g.warehouse_id}>
        <p>{data.places.find(w=>w.id===g.warehouse_id)?.name??g.warehouse_id} · {g.user_id}</p>
        <button className="secondary" disabled={busy} onClick={()=>change(g,false)}>İzni kaldır</button>
      </article>)}
    </> : data.rows.length ? data.rows.map(r=><article key={r.warehouse_id+r.variant_id}>
      <h3>{r.warehouse_name} · {r.sku}</h3>
      <p>Fiziksel {fmt.format(r.physical)} · Ayrılan {fmt.format(r.reserved)} · Serbest {fmt.format(r.physical-r.reserved)} {r.unit}</p>
    </article>) : <p>Görüntüleyebileceğiniz stok hareketi yok.</p>}
  </div>
}
