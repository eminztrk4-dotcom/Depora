import { URL } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const migrations = new URL('../../supabase/migrations/', import.meta.url)

// Read a single trusted Depora application export in memory, never credentials.
async function input() {
  const stream = process.stdin
  if (stream.isTTY) stream.setRawMode(true)
  process.stdout.write('Ready for snapshot\n')
  let value = ''
  try {
    for await (const chunk of stream.iterator({destroyOnReturn:false})) {
      value += chunk.toString()
      if (/\r|\n/.test(value)) break
    }
    return JSON.parse(Buffer.from(value.trim(),'base64').toString())
  } finally {
    if (stream.isTTY && !stream.destroyed) stream.setRawMode(false)
    stream.pause()
  }
}

async function verify(backup) {
  const db = new PGlite()
  let restored
  try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select (current_setting('request.jwt.claims',true)::jsonb ->> 'sub')::uuid
    $$;
    grant usage on schema auth to authenticated, anon;
  `)
    const files = (await readdir(migrations)).filter(f=>f.endsWith('.sql')).sort()
    assert.deepEqual(files,Object.keys(backup.schema).sort())
    for(const file of files) {
      const sql = await readFile(new URL(file,migrations),'utf8')
      assert.equal(createHash('md5').update(sql.replaceAll('\r','').trim()).digest('hex'),backup.schema[file])
      await db.exec(sql)
    }
    const names = (await db.query("select tablename from pg_tables where schemaname='public' order by tablename")).rows.map(r=>r.tablename)
    assert.deepEqual(names,backup.tables)
    const tables = ['auth.users',...["organizations","branches","warehouses","memberships","warehouse_access","parties","products","variants","kit_components","production_versions","orders","order_lines","stock_events","purchase_orders","purchase_receipts","production_batches","work_orders","work_events","task_events","finished_receipts","shipments","delivery_events","cost_reports"].map(t=>'public.'+t)]
    assert.deepEqual([...tables].sort(),Object.keys(backup.data).sort())
    for(const table of tables) {
      const rows = backup.data[table]
      if(!rows.length) continue
      await db.query('insert into '+table+' select * from jsonb_populate_recordset(null::'+table+',$1::jsonb)',[JSON.stringify(rows)])
    }
    const dump = await db.dumpDataDir('none',true)
    restored = new PGlite({loadDataDir:dump})
    for(const table of tables) {
      const result = await restored.query('select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)),\'[]\') = (select jsonb_agg(x order by x) from jsonb_array_elements($1::jsonb) x) as equal, count(*)::int as n from '+table+' t',[JSON.stringify(backup.data[table])])
      const {equal,n} = result.rows[0]
      assert.ok(n===backup.data[table].length && (!n || equal),table)
    }
    const members = backup.data['public.memberships']
    for(const user of [...backup.data['auth.users'],{id:randomUUID()}]) {
      await restored.transaction(async tx=>{
        await tx.exec('set local role authenticated')
        await tx.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:user.id})])
        const mine = members.filter(m=>m.user_id===user.id && m.active)
        for(const table of ['organizations','branches','warehouses']) {
          const col = table==='organizations'?'id':'organization_id'
          const expected = backup.data['public.'+table].filter(row=>mine.some(m=>m.organization_id===row[col] && (col==='id'||m.roles.includes('owner'))))
          const actual = await tx.query('select id from public.'+table)
          assert.deepEqual(actual.rows.map(r=>r.id).sort(),expected.map(r=>r.id).sort())
        }
      })
    }
    console.log('Verified migrations, tables, users, public rows, access:',files.length,names.length,backup.data['auth.users'].length,tables.slice(1).reduce((n,t)=>n+backup.data[t].length,0))
  } finally {await restored?.close(); await db.close()}
}
try {await verify(await input())} catch(e) {
  console.error('Restore failed',e.code,e.stack?.split('\n').slice(1,5))
  process.exitCode=1
}
