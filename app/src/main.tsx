import { createOrderStore } from './orderStore'
import { createCostStore } from './costStore'
import { lazy, Suspense, useMemo, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { emailRedirect, passwordPreference, getRememberMe, setRememberMe, supabase } from './supabase'
import { reserve } from './domain/reserve'
import type { ShippingStore } from './shippingStore'
import type { TaskStore } from './taskStore'
import type { BatchStore } from './batchStore'
import type { PurchaseStore } from './purchaseStore'
import type { OrderStore } from './orderStore'
import { createPartyStore, demoParties } from './partyStore'
import type { StockStore } from './stockStore'
import type { ProductionStore } from './productionStore'
import { createCatalogStore } from './catalogStore'
import { PartiesView, initialParties } from './PartiesView'
import { Building2, ChevronDown, ClipboardList, LayoutDashboard, LogOut, Boxes, Package, Factory, Truck, ShoppingCart, ArrowLeftRight, Workflow, PackageCheck, UserRound, Users, Warehouse } from 'lucide-react'

import './style.css'
import './welcome.css'

const Overview = lazy(async () => ({ default: (await import('./Overview')).Overview }))
const CostsView = lazy(async () => ({ default: (await import('./CostsView')).CostsView }))
const ShippingView = lazy(async () => ({ default: (await import('./ShippingView')).ShippingView }))
const TasksView = lazy(async () => ({ default: (await import('./TasksView')).TasksView }))
const BatchesView = lazy(async () => ({ default: (await import('./BatchesView')).BatchesView }))
const PurchasesView = lazy(async () => ({ default: (await import('./PurchasesView')).PurchasesView }))
const WarehouseView = lazy(()=>import('./WarehouseView'))
const OrdersView = lazy(async () => ({ default: (await import('./OrdersView')).OrdersView }))
const StockView = lazy(async () => ({ default: (await import('./StockView')).StockView }))
const ProductionView = lazy(async () => ({ default: (await import('./ProductionView')).ProductionView }))
const CatalogView = lazy(async () => ({ default: (await import('./CatalogView')).CatalogView }))

function Login({ client }: { client: SupabaseClient }) {
  const [remember, setRemember] = useState(getRememberMe)
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(
    location.hash.includes('error=') ? 'Bağlantı geçersiz veya süresi dolmuş. Yeni bir bağlantı isteyin.' : ''
  )
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const email = String(fields.get('email')).trim()
    const password = String(fields.get('password') ?? '')
    if (!email || !form.querySelector<HTMLInputElement>('input[type=email]')?.validity.valid)
      return setError('Geçerli bir e-posta adresi girin.')
    if (!link && !password) return setError('Parolanızı girin. Henüz oluşturmadıysanız ilk giriş seçeneğini kullanın.')
    setBusy(true)
    setError('')
    try {
      setRememberMe(remember)
      if (!link) passwordPreference(remember)
      const { error } = link
        ? await client.auth.signInWithOtp({ email, options: {
            shouldCreateUser: false, emailRedirectTo: emailRedirect(remember)
          } })
        : await client.auth.signInWithPassword({ email, password })
      if (error?.status === 429) setError(link ? 'Yeni bağlantı gönderilemedi. Gelen kutusu ve spam klasöründeki son bağlantıyı açın. E-posta kotası dolduysa bir saat sonra tekrar deneyin.' : 'Çok fazla giriş denemesi yapıldı. Bir süre bekleyin.')
      else if (error?.code === 'email_not_confirmed') setError('E-postanızı doğrulamak için gelen kutunuzdaki bağlantıyı açın.')
      else if (error?.code === 'invalid_credentials') setError('E-posta veya parola hatalı. İlk girişinizse e-postanızdaki bağlantıyı açın.')
      else if (error) setError('İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.')
      else if (link) setSent(true)
    } catch {
      setError('Bağlantı kurulamadı. Tekrar deneyin.')
    } finally {
      if (!link) passwordPreference(undefined)
      setBusy(false)
    }
  }
  return <form noValidate onSubmit={submit}>
    <h1>{link ? 'Şifre belirle' : 'Giriş yap'}</h1>
    <p>{link ? 'Kayıtlı e-postanıza tek kullanımlık bir bağlantı gönderelim.' : 'E-posta adresinizi ve parolanızı girin.'}</p>
    <label>E-posta<input required readOnly={sent} name="email" type="email" autoComplete="username" /></label>
    {!link && <label>Parola<input required name="password" type="password" autoComplete="current-password" /></label>}
    <label className="remember">
      <input type="checkbox" checked={remember} disabled={busy} aria-describedby="remember-note"
        onChange={event => {
          const checked = event.currentTarget.checked
          setRemember(checked)
          setRememberMe(checked)
        }} />
      Oturumu açık tut
    </label>
    <p id="remember-note">Ortak cihazlarda bu seçeneği kapatın ve işiniz bitince çıkış yapın.</p>
    {error && <p role="alert">{error}</p>}
    {sent ? <p role="status">Kayıtlı adresinize gelen son bağlantıyı bu bilgisayarda açın. Spam klasörünü de kontrol edin.</p> :
      <button type="submit" disabled={busy}>{link ? (busy ? 'Gönderiliyor…' : 'Bağlantı gönder') : (busy ? 'Giriş yapılıyor…' : 'Giriş yap')}</button>}
    <button className="secondary" type="button" disabled={busy} onClick={() => {
      setLink(!link)
      setError('')
      setSent(false)
    }}>{link ? 'Girişe dön' : 'İlk giriş / Şifremi unuttum'}</button>
  </form>
}
type Named = { id: string, name: string }
type Company = Named & { owner: boolean }

async function companies(client: SupabaseClient, userId: string): Promise<Company[]> {
  const memberships = await client.from('memberships').select('organization_id,roles')
    .eq('user_id', userId).eq('active', true).throwOnError()
  const roles = new Map<string, string[]>(memberships.data.map(row => [row.organization_id, row.roles]))
  if (!roles.size) return []
  const { data } = await client.from('organizations').select('id,name')
    .in('id', [...roles.keys()]).order('name').throwOnError()
  return data.map(row => ({ ...row, owner: roles.get(row.id)?.includes('owner') === true }))
}

async function locations(client: SupabaseClient, id: string) {
  const [branches, warehouses] = await Promise.all([
    client.from('branches').select('id,name').eq('organization_id', id).order('name').throwOnError(),
    client.from('warehouses').select('id,branch_id,name').eq('organization_id', id).order('name').throwOnError()
  ])
  return branches.data.map(branch => ({
    ...branch, stores: warehouses.data.filter(store => store.branch_id === branch.id)
  }))
}

// Parent keys isolate each account and firm. Ignore late results after a switch.
function List<T>({ client, id, load, children }: {
  client: SupabaseClient, id: string,
  load: (client: SupabaseClient, id: string) => Promise<T[]>,
  children: (rows: T[]) => ReactNode
}) {
  const [rows, setRows] = useState<T[] | null>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let current = true
    load(client, id).then(data => { if (current) setRows(data) },
      () => { if (current) setRows(null) })
    return () => { current = false }
  }, [client, id, load, attempt])
  if (rows === undefined) return <p role="status">Liste yükleniyor…</p>
  if (rows === null) return <>
    <p role="alert">Liste alınamadı. Bağlantınızı ve erişim yetkinizi kontrol edin.</p>
    <button onClick={() => { setRows(undefined); retry(attempt + 1) }}>Tekrar dene</button>
  </>
  return children(rows)
}

const samples: Company[] = [
  { id: 'sample-owner', name: 'Atlas Mobilya', owner: true },
  { id: 'sample-worker', name: 'Çınar Atölyesi', owner: false }
]

function Firms({ client, firms }: { client: SupabaseClient | null, firms: Company[] }) {
  const [id, select] = useState(client && firms.length > 1 ? '' : firms[0]?.id ?? '')
  const firm = firms.find(item => item.id === id)
  if (!firms.length) return <p role="status">Etkin firma üyeliğiniz bulunmuyor. Firma yöneticinizle görüşün.</p>
  const picker = <label className="firm-picker">
    <Building2 size={18} aria-hidden="true" />
    <select aria-label="Firma" value={id} onChange={event => select(event.target.value)}>
      {!firm && <option value="" disabled>Firma seçin</option>}
      {firms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
    <ChevronDown size={16} aria-hidden="true" />
  </label>
  if (!firm) return <section className="firm-choice"><h2>Firma seçin</h2>{picker}</section>
  return <Pages key={firm.id} firm={firm} client={client} picker={picker} />
}

const icons = {
  'Genel bakış': LayoutDashboard,
  'Şubeler ve depolar': Warehouse,
  'Görevlerim': ClipboardList,
  'Müşteri ve tedarikçi': Users,
  'Ürün ve varyantlar': Boxes,
  'Reçete ve rota': Workflow,
  'Stok hareketleri': ArrowLeftRight,
  'Siparişler': ShoppingCart,
  'Satın alma': Truck,
  'Üretim planı': Factory,
  'İş atamaları': ClipboardList,
  'Sevkiyat': Package,
  'Depo erişimi': Warehouse,
  'Depo miktarları': Warehouse,
  'Maliyet': Package,
  'Rezervasyon örneği': PackageCheck
}

function Pages({ firm, client, picker }: { firm: Company, client: SupabaseClient | null, picker: ReactNode }) {
  const [page, setPage] = useState('Genel bakış')
  const detail = firm.owner ? 'Şubeler ve depolar' : 'Görevlerim'
  const store = useMemo(() => firm.owner ? (client ? createPartyStore(client, firm.id) : demoParties(initialParties)) : undefined, [client, firm.id, firm.owner])
  const catalog = useMemo(() => firm.owner ? createCatalogStore(client, firm.id) : null, [client, firm.id, firm.owner])
  const production = useMemo<ProductionStore | null>(() => {
    if (!catalog) return null
    let store: Promise<ProductionStore> | undefined
    const load = () => store ??= import('./productionStore').then(m => m.createProductionStore(client, firm.id, catalog))
    return {
      demo: catalog.demo,
      async list() { return (await load()).list() },
      async save(...args) { return (await load()).save(...args) },
    }
  }, [client, firm.id, catalog])
  const stock = useMemo<StockStore | null>(() => {
    if (!catalog) return null
    let store: Promise<StockStore> | undefined
    const load = () => store ??= import('./stockStore').then(m => m.createStockStore(client, firm.id, catalog))
    return {
      demo: catalog.demo,
      async list() { return (await load()).list() },
      async post(input) { return (await load()).post(input) },
      async demoTransaction(run) {
        const current = await load()
        if (!current.demoTransaction) throw new Error('Demo kapalı.')
        return current.demoTransaction(run)
      },
    }
  }, [client, firm.id, catalog])
  const demoStarted = useMemo(()=>new Map<string,number>(),[])
  const orders = useMemo<OrderStore | null>(() => {
    if (!store || !stock || !production) return null
    return createOrderStore(client,firm.id,store,stock,production,demoStarted)
  }, [client, firm.id, production, stock, store, demoStarted])
  const purchases = useMemo<PurchaseStore | null>(() => {
    if (!store || !stock || !orders) return null
    let current: Promise<PurchaseStore> | undefined
    const load = () => current ??= import('./purchaseStore').then(m => m.createPurchaseStore(client,firm.id,store,stock,orders))
    return {
      demo:stock.demo,
      async list() { return (await load()).list() },
      async create(input) { return (await load()).create(input) },
      async allocate(...args) { return (await load()).allocate(...args) },
      async receive(...args) { return (await load()).receive(...args) },
    }
  }, [client,firm.id,store,stock,orders])
  const assignments = useMemo(()=>new Map<string,string>(),[])
  const batches = useMemo<BatchStore | null>(() => {
    if (!orders || !stock) return null
    let current: Promise<BatchStore> | undefined
    const load = () => current ??= import('./batchStore').then(m => m.createBatchStore(client,firm.id,orders,stock,demoStarted,assignments))
    return {
      demo:stock.demo,
      async list() { return (await load()).list() },
      async start(...args) { return (await load()).start(...args) },
      async report(...args) { return (await load()).report(...args) },
    }
  }, [client,firm.id,orders,stock,demoStarted,assignments])
  const tasks = useMemo<TaskStore>(() => {
    let current: Promise<TaskStore> | undefined
    const load = () => current ??= import('./taskStore').then(m=>m.createTaskStore(client,firm.id,firm.owner,batches,assignments))
    return {
      owner:firm.owner,demo:!client,
      async list() { return (await load()).list() },
      async assign(...args) { return (await load()).assign(...args) },
      async log(...args) { return (await load()).log(...args) },
    }
  },[client,firm.id,firm.owner,batches,assignments])
  const shipping = useMemo<ShippingStore|null>(() => {
    if (!orders || !batches || !stock) return null
    let current: Promise<ShippingStore> | undefined
    const load = () => current ??= import('./shippingStore').then(m=>m.createShippingStore(client,firm.id,orders,batches,stock))
    return {
      demo:stock.demo,
      async list() { return (await load()).list() },
      async accept(...args) { return (await load()).accept(...args) },
      async prepare(input) { return (await load()).prepare(input) },
      async dispatch(...args) { return (await load()).dispatch(...args) },
      async deliver(...args) { return (await load()).deliver(...args) },
    }
  },[client,firm.id,orders,batches,stock])
  const costs = useMemo(()=>firm.owner && orders ? createCostStore(client,firm.id,orders) : null,
    [client,firm.id,firm.owner,orders])
  const demoOwner = !client && firm.owner
  const menu: (keyof typeof icons)[] = ['Genel bakış']
  const warehousePage = firm.owner?'Depo erişimi':'Depo miktarları'
  const demoGrants = useMemo(()=>new Map<string,{warehouse_id:string,user_id:string}>(),[])
  menu.push(detail,warehousePage)
  if (firm.owner) menu.push('Müşteri ve tedarikçi', 'Ürün ve varyantlar', 'Reçete ve rota', 'Stok hareketleri', 'Siparişler', 'Satın alma', 'Üretim planı', 'İş atamaları', 'Sevkiyat', 'Maliyet')
  if (demoOwner) menu.push('Rezervasyon örneği')
  return <div className="workspace">
    <aside className="rail">
      {picker}
      <nav aria-label="Firma menüsü">
        {menu.map(name => {
          const Icon = icons[name]
          return <button key={name} aria-current={page === name ? 'page' : undefined}
            onClick={() => setPage(name)}><Icon size={18} aria-hidden="true" />{name}</button>
        })}
      </nav>
      <div className="role-info"><UserRound size={18} aria-hidden="true" />
        {firm.owner ? 'İşletme sahibi' : 'İşçi'}
      </div>
    </aside>
    {firm.owner && orders && shipping && batches && page === 'Genel bakış' ? <Suspense fallback={<p>Özet yükleniyor…</p>}><Overview key={firm.id} {...{orders,shipping,batches,tasks}} onNavigate={setPage} /></Suspense> :
    <section className="content" aria-live="polite">
      {page === 'Genel bakış' ? <>
        <small>{client ? 'Firma özeti' : 'Örnek veriler'}</small>
        <h2>{firm.name}</h2>
        <p>{firm.owner ? 'Şubelerinizi ve bağlı depolarınızı inceleyin.' : client ?
          'Size atanan iş emirlerini görüntüleyebilir ve ilerlemenizi bildirebilirsiniz.' :
          'Bu firmada işçi olarak görevlerinizi görebilirsiniz. Şube ve depo listelerine erişiminiz yok.'}</p>
        <button onClick={() => setPage(detail)}>{firm.owner ? 'Depoları görüntüle' : 'Görevlerime git'} →</button>
      </> : page === warehousePage ? <Suspense fallback={<p>Depo yükleniyor…</p>}>
        <WarehouseView key={firm.id} org={firm.id} owner={firm.owner} client={client} demo={demoGrants}/></Suspense>
      : page === 'Maliyet' && costs ? <Suspense fallback={<p>Maliyet yükleniyor…</p>}><CostsView key={firm.id} store={costs} /></Suspense>
      : page === 'Sevkiyat' && shipping ? <Suspense fallback={<p>Sevkiyat yükleniyor…</p>}><ShippingView store={shipping} /></Suspense>
        : page === 'Üretim planı' && batches ? <Suspense fallback={<p>Üretim yükleniyor…</p>}><BatchesView store={batches} /></Suspense>
        : page === 'Satın alma' && purchases ? <Suspense fallback={<p>Alımlar yükleniyor…</p>}><PurchasesView store={purchases} /></Suspense>
        : page === 'Siparişler' && orders ? <Suspense fallback={<p>Siparişler yükleniyor…</p>}><OrdersView store={orders} /></Suspense>
        : page === 'Stok hareketleri' && stock ? <Suspense fallback={<p>Stok yükleniyor…</p>}><StockView store={stock} /></Suspense>
        : page === 'Reçete ve rota' && production ? <Suspense fallback={<p>Reçeteler yükleniyor…</p>}><ProductionView store={production} /></Suspense>
        : page === 'Ürün ve varyantlar' && catalog ? <Suspense fallback={<p>Katalog yükleniyor…</p>}><CatalogView store={catalog} /></Suspense>
        : page === 'Müşteri ve tedarikçi' && firm.owner ? <PartiesView store={store} /> : page === 'Rezervasyon örneği' && demoOwner ? <Example /> : !firm.owner || page === 'İş atamaları' ?
        <Suspense fallback={<p>İşler yükleniyor…</p>}><TasksView store={tasks} /></Suspense> : <>
        <h2>Şubeler ve depolar</h2>
        {client ? <List client={client} id={firm.id} load={locations}>
          {branches => <Branches items={branches} />}
        </List> : <Branches items={[{id:'central',name:'Merkez',stores:[
          {id:'raw',name:'Hammadde Deposu'}, {id:'ready',name:'Sevkiyat Deposu'}
        ]}]} />}
      </>}
    </section>}
  </div>
}

function Branches({items}: {items: (Named & {stores: Named[]})[]}) {
  return items.length ? <>{items.map(branch =>
    <article className="branch" key={branch.id}>
      <h3><Building2 size={18} aria-hidden="true" />{branch.name}</h3>
      {branch.stores.length ? <ul>{branch.stores.map(store =>
        <li key={store.id}><Warehouse size={16} aria-hidden="true" />{store.name}</li>)}</ul> : <p>Kayıtlı depo yok.</p>}
    </article>)}</> : <p>Bu firmada kayıtlı şube yok.</p>
}
function Account({ client, user }: { client: SupabaseClient, user: User }) {
  const [exit, setExit] = useState<'ready' | 'busy' | 'failed'>('ready')
  async function logout() {
    setExit('busy')
    try {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) setExit('failed')
    } catch {
      setExit('failed')
    }
  }
  return <>
    <div className="bar">
      <h1>Firmalarım</h1><span className="account-email">{user.email}</span>
      <button className="logout" disabled={exit === 'busy'} onClick={logout}>
        <LogOut size={16} aria-hidden="true" />{exit === 'busy' ? 'Çıkış yapılıyor…' : 'Çıkış yap'}
      </button>
    </div>

    {exit === 'ready' && <List client={client} id={user.id} load={companies}>
      {firms => <Firms client={client} firms={firms} />}
    </List>}
    {exit === 'failed' && <p role="alert">Oturum kapatılamadı. Tekrar deneyin.</p>}
  </>
}

const fromEmail = new URLSearchParams(location.hash.slice(1)).has('access_token')

function SetPassword({ client, done }: { client: SupabaseClient, done: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const password = String(fields.get('password'))
    if (password !== fields.get('repeat')) return setError('Şifreler eşleşmiyor.')
    setBusy(true)
    setError('')
    try {
      const result = await client.auth.updateUser({ password })
      if (result.error) setError('Şifre kaydedilemedi. Bağlantınızı ve şifre koşullarını kontrol edin.')
      else done()
    } catch {
      setError('Bağlantı kurulamadı. Tekrar deneyin.')
    } finally {
      setBusy(false)
    }
  }
  return <form onSubmit={save}>
    <h1>Şifreni belirle</h1>
    <p>Depora için en az 12 karakterlik bir şifre seç.</p>
    <label>Yeni şifre<input required minLength={12} type="password" name="password" autoComplete="new-password" /></label>
    <label>Şifre tekrarı<input required minLength={12} type="password" name="repeat" autoComplete="new-password" /></label>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Kaydediliyor…' : 'Şifreyi kaydet'}</button>
  </form>
}

function Session({ client }: { client: SupabaseClient }) {
  const [setup, setSetup] = useState(fromEmail)
  const [user, setUser] = useState<User | null>()
  useEffect(() => {
    // Sekmeler arası bildirimin taşıdığı hesabı değil bu sekmenin oturumunu oku.
    let timer: ReturnType<typeof setTimeout>
    let generation = 0
    const { data } = client.auth.onAuthStateChange(() => {
      clearTimeout(timer)
      const current = ++generation
      timer = setTimeout(async () => {
        const { data: { session } } = await client.auth.getSession()
        if (current !== generation) return
        if (!session) setSetup(false)
        setUser(session?.user ?? null)
      }, 0)
    })
    return () => {
      generation++
      clearTimeout(timer)
      data.subscription.unsubscribe()
    }
  }, [client])
  if (user === undefined) return <p role="status">Oturum kontrol ediliyor…</p>
  if (user && setup) return <SetPassword client={client} done={() => setSetup(false)} />
  return user ? <Account key={user.id} user={user} client={client} /> : <Welcome client={client} />
}

function Welcome({client}: {client: SupabaseClient | null}) {
  const [demo, setDemo] = useState(() => {
    try { return !location.hash && localStorage.getItem('depora.demo') === '1' }
    catch { return false }
  })
  function show(enabled: boolean) {
    setDemo(enabled)
    try {
      if (enabled) localStorage.setItem('depora.demo', '1')
      else localStorage.removeItem('depora.demo')
    } catch { /* Depolama kapalıysa yalnız açık sekmede çalışır. */ }
  }
  if (demo) return <>
    <div className="bar"><strong>Örnek firma</strong><span className="demo-note">Yerel demo</span><button className="secondary" onClick={() => show(false)}><LogOut size={16} aria-hidden="true" />Demodan çık</button></div>

    <Firms client={null} firms={samples} />
  </>
  return <div className="layout">
    <section>{client ? <Login client={client} /> : <p role="alert">Giriş bağlantısı yapılandırılmadı.</p>}</section>
    <section className="preview">
      <small>ETKİLEŞİMLİ DEMO</small>
      <h2>Atölyeyi keşfet</h2>
      <p>Atlas Mobilya’nın üretimini izle, örnek siparişleri incele ve depoları gez. Hesap gerekmez.</p>
      <svg className="workshop" viewBox="0 0 420 215" fill="none" aria-hidden="true">
        <defs>
          <pattern id="grid" width="60" height="30" patternUnits="userSpaceOnUse"><path d="M0 0 60 30M60 0 0 30" stroke="#b2f8df" opacity=".15"/></pattern>
          <g id="crate">
            <path d="M0 0 32 -16 64 0 32 16Z" fill="#ffe3af"/>
            <path d="M0 0 32 16V50L0 34Z" fill="#e6ab69"/>
            <path d="M32 16 64 0V34L32 50Z" fill="#bd7a48"/>
            <path d="M13 -6 45 10V23L51 20V7L19 -9Z" fill="#fff1ce"/>
          </g>
        </defs>
        <path fill="url(#grid)" d="M0 0H420V215H0z"/>
        <path d="m60 136 170-85 148 74-170 85z" fill="#082f34" opacity=".48"/>
        <path d="M66 68 205 137V201L66 132Z" fill="#75c9b4"/>
        <path d="M205 137 315 82V146L205 201Z" fill="#399e8a"/>
        <path d="M66 68 176 13 315 82 205 137Z" fill="#d0f5e8"/>
        {[0,1,2,3,4,5].map(i=><path key={i} d="m0 0 99-49" transform={'translate('+(80+i*21)+' '+(70+i*10.5)+')'} stroke="#91d6c2" strokeWidth="4"/>)}
        {[0,1,2].map(i=><path key={i} d="m0 0 30 15v26L0 26Z" transform={'translate('+(79+i*40)+' '+(89+i*20)+')'} fill="#175e5a" stroke="#b4eee0" strokeWidth="3"/>)}
        <path d="M224 192V149L268 127V170" fill="#073b3e"/>
        <use href="#crate" x="300" y="133"/><use href="#crate" x="300" y="98"/><use href="#crate" x="262" y="153"/>
      </svg>
      <button onClick={() => show(true)}>Örnek firmayı keşfet →</button>
    </section>
  </div>
}

function App() {
  return <main>
    <header className="brand">
      <svg width="34" height="36" viewBox="0 0 34 36" fill="none" aria-hidden="true">
        <path d="M1 8 16 0l16 8-15 8z" fill="#14b88c"/>
        <path d="M1 11 15 18.5V35L1 27.5z" fill="#006c57"/>
        <path d="M18 18.5 32 11v16.5L18 35v-6l8.5-4.6v-5L18 24z" fill="#009674"/>
      </svg>
      <strong>Depora</strong>
    </header>
    {supabase ? <Session client={supabase} /> : <Welcome client={null} />}
  </main>
}
function Example() {
  const first = reserve(10, 0, 8)
  const second = reserve(10, first.allocated, 8)
  return <aside>

    <section>
      <small>ST-01 · Yerel örnek</small><h2>Panel rezervasyonu</h2>
      <p>Stokta 10 panel var. İki sipariş sırayla 8’er panel istiyor.</p>
      <div className="panels" aria-hidden="true">
        {Array.from({length: 10}, (_, i) =>
          <span key={i} className={i < first.allocated ? 'first' : 'second'} />)}
      </div>
      <table>
        <thead><tr><th>Sipariş</th><th>Ayrılan</th><th>Açık</th></tr></thead>
        <tbody>{[first, second].map((item, i) =>
          <tr key={i}><th scope="row"><i className={i ? 'second' : 'first'} />0{i+1}</th>
            <td>{item.allocated}</td><td>{item.shortage}</td></tr>)}</tbody>
      </table>
      <p>Serbest stok <b>{10-first.allocated-second.allocated} panel</b></p>
    </section>
    <footer>ST-01 · Örnek hesap. Veritabanına kayıt yapılmaz.</footer>
  </aside>
}
document.title = 'Depora · Firma erişimi'
createRoot(document.getElementById('root')!).render(<App />)
