import { PGlite } from '@electric-sql/pglite'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const root = new URL('../../supabase/', import.meta.url)
const sql = path => readFile(new URL(path, root), 'utf8')

test('Local PostgreSQL: tenant access, parties, catalog, production versions, stock, sales orders, purchasing, production batches, worker tasks, shipments, cost reports, material allocation, order changes and warehouse access', async () => {
  const db = new PGlite()
  try {
    // Minimal Auth contract for local tests. No external connection.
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
    for (const file of (await readdir(new URL('migrations/', root))).sort()) {
      if (file.endsWith('.sql')) await db.exec(await sql('migrations/' + file))
    }
    for (const name of ['tenant_access', 'parties', 'catalog', 'catalog_details', 'production_versions', 'stock_events', 'sales_orders', 'purchasing', 'production_batches', 'worker_tasks', 'shipments', 'cost_reports', 'allocate_material', 'order_changes', 'warehouse_access']) {
      const scenario = await sql('tests/' + name + '.sql')
      await db.exec(scenario)
      if (name === 'allocate_material') {
        const boughtPart = scenario.replace("'Panels','raw'", "'Panels','semi'")
        assert.notEqual(boughtPart,scenario)
        await db.exec(boughtPart)
      }
      assert.equal((await db.query('select count(*)::int n from auth.users')).rows[0].n, 0)
    }
  } finally {
    await db.close()
  }
})
