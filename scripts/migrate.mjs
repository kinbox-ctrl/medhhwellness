// Applies migrations/*.sql in order (tracked in schema_migrations); --seed also loads import/catalogue.sql.
// Usage: npm run db:migrate   |   npm run db:seed
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set (see .dev.vars.example)'); process.exit(1); }
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false }, max: 1 });

await pool.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz default now())');
const done = new Set((await pool.query('select name from schema_migrations')).rows.map(r => r.name));
const dir = new URL('../migrations/', import.meta.url);

for (const f of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
  if (done.has(f)) continue;
  await pool.query(await readFile(new URL(f, dir), 'utf8'));
  await pool.query('insert into schema_migrations (name) values ($1)', [f]);
  console.log('applied', f);
}

if (process.argv.includes('--seed')) {
  await pool.query(await readFile(new URL('../import/catalogue.sql', import.meta.url), 'utf8'));
  console.log('seeded import/catalogue.sql');
}
await pool.end();
