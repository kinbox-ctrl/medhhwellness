// Postgres (Supabase or any Postgres) connection. Used only when DATABASE_URL is set.
import pg from 'pg';

let pool;
export function db() {
  if (!process.env.DATABASE_URL) return null;
  pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
    max: 5,
  });
  return pool;
}

// Loads the whole catalogue in one round trip; the site is small enough to serve from memory.
export async function loadFromPg() {
  const q = sql => db().query(sql).then(r => r.rows.map(x => x.data));
  const [pages, posts, products, productCategories] = await Promise.all([
    q('select data from pages where published order by id'),
    q('select data from posts where published order by published_at desc'),
    q('select data from products where published order by id desc'),
    q('select data from product_categories order by id'),
  ]);
  return { pages, posts, products, productCategories };
}
