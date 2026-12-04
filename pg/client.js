// Postgres (Supabase or any Postgres). On Cloudflare, connect through a Hyperdrive binding (env.HYPERDRIVE);
// DATABASE_URL also works (local scripts, or a direct connection). Workers can't keep a socket open
// between requests, so each load opens one client and closes it; Hyperdrive pools on Cloudflare's side.
import pg from 'pg';

export const dbUrl = env => env?.HYPERDRIVE?.connectionString || env?.DATABASE_URL || null;

// Loads the whole catalogue in one connection; the site is small enough to serve from memory.
export async function loadFromPg(env) {
  const url = dbUrl(env);
  const direct = !env?.HYPERDRIVE && !/localhost|127\.0\.0\.1/.test(url);
  const client = new pg.Client({ connectionString: url, ssl: direct ? { rejectUnauthorized: false } : false });
  await client.connect();
  try {
    const q = sql => client.query(sql).then(r => r.rows.map(x => x.data));
    const [pages, posts, products, productCategories] = await Promise.all([
      q('select data from pages where published order by id'),
      q('select data from posts where published order by published_at desc'),
      q('select data from products where published order by id desc'),
      q('select data from product_categories order by id'),
    ]);
    return { pages, posts, products, productCategories };
  } finally {
    await client.end().catch(() => {});
  }
}
