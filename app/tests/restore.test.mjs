import { URL } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const migrations = new URL('../../supabase/migrations/', import.meta.url)

async function seed(db, a, b, worker) {
  // Same minimal Auth contract as database.test.mjs. No Supabase connection.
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
  for (const file of (await readdir(migrations)).sort()) {
    if (file.endsWith('.sql')) await db.exec(await readFile(new URL(file, migrations), 'utf8'))
  }
  await db.query('insert into auth.users values ($1),($2),($3)', [a.owner, b.owner, worker])
  for (const { org, owner, name } of [a, b]) {
    await db.query('insert into public.organizations(id,name) values ($1,$2)', [org, name])
    await db.query(`insert into public.memberships(organization_id,user_id,roles,active)
      values ($1,$2,array['owner'],true)`, [org, owner])
    // Identical customer codes must remain separate across organizations.
    await db.query(`insert into public.parties(organization_id,kind,code,name)
      values ($1,'customer','M-01',$2)`, [org, name])
  }
  await db.query(`insert into public.memberships(organization_id,user_id,roles,active)
    values ($1,$2,array['worker'],true),($3,$4,array['owner'],false)`, [a.org, worker, b.org, a.owner])
}

async function snapshot(db) {
  const data = {}
  const tables = await db.query("select format('%I.%I',schemaname,tablename) as name from pg_tables where schemaname in ('public','auth')")
  for (const {name:table} of tables.rows) {
    data[table] = (await db.query(`select * from ${table} t order by to_jsonb(t)`)).rows
  }
  return data
}

async function checkAccess(db, a, b, worker) {
  for (const [user, own, other] of [[a.owner, a, b], [b.owner, b, a], [worker, null, b]]) {
    await db.transaction(async tx => {
      await tx.exec('set local role authenticated')
      await tx.query("select set_config('request.jwt.claims',$1,true)",
        [JSON.stringify({ role: 'authenticated', sub: user })])
      const visible = await tx.query('select organization_id, name from public.parties')
      assert.deepEqual(visible.rows, own ? [{ organization_id: own.org, name: own.name }] : [])
      const update = await tx.query(`update public.parties set name='Probe'
        where organization_id=$1 returning organization_id`, [other.org])
      assert.deepEqual(update.rows, [])
      if (own) {
        const allowed = await tx.query('update public.parties set name=$1 returning organization_id', [own.name])
        assert.deepEqual(allowed.rows, [{ organization_id: own.org }])
      }
    })
  }
  await assert.rejects(db.transaction(async tx => {
    await tx.exec('set local role anon')
    await tx.query('select * from public.parties')
  }), { code: '42501' })
}

test('In-memory restore preserves tenant records, memberships and access policies', async () => {
  const a = { org: randomUUID(), owner: randomUUID(), name: 'Örnek A' }
  const b = { org: randomUUID(), owner: randomUUID(), name: 'Örnek B' }
  const worker = randomUUID()
  const source = new PGlite()
  let restored
  try {
    await seed(source, a, b, worker)
    await checkAccess(source, a, b, worker)
    // Keep the rollback-only fixture inside this disposable in-memory source.
    const fixture = await readFile(new URL('../tests/shipments.sql', migrations), 'utf8')
    assert.match(fixture,/rollback;\s*$/i)
    await source.exec(fixture.replace(/rollback;\s*$/i,'commit;'))
    const expected = await snapshot(source)
    for (const name of ['orders','order_lines','stock_events','production_batches','shipments','delivery_events'])
      assert.ok(expected['public.'+name].length, name)
    const backup = await source.dumpDataDir('none', true)
    assert.ok(backup.size > 0)
    await source.query("update public.parties set name='After backup' where organization_id=$1", [a.org])
    restored = new PGlite({ loadDataDir: backup })
    // No migrations or seed on the second instance.
    assert.deepEqual(await snapshot(restored), expected)
    await checkAccess(restored, a, b, worker)
    assert.deepEqual(await snapshot(restored), expected)
    assert.equal((await source.query('select name from public.parties where organization_id=$1', [a.org])).rows[0].name, 'After backup')
  } finally {
    await Promise.all([source.close(), restored?.close()])
  }
})
