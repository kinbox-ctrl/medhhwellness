# Medhh Wellness

Website and shop for **Medhh Wellness**: meditation, pranayama, Vedic nutrition, spiritual mentoring and the Medhh crystal shop.
Node + Express + EJS. Content comes from Postgres (Supabase) when `DATABASE_URL` is set, otherwise from `import/site.json`.

## Run

```bash
npm install
cp .dev.vars.example .dev.vars   # optional
npm run dev                      # http://localhost:3000
```

## Structure

| Path | What |
|---|---|
| `server.js` | Express app and routes (URLs match the old WordPress site) |
| `src/` | `store.js` content loading, `catalog.js` shop categories/intentions, `markdown.js`, `config.js` |
| `views/` | EJS templates: home, shop, product, journal, post, page, 404, `partials/` |
| `public/` | CSS, JS, images, `uploads/` (product and blog images as WebP) |
| `pg/` | Postgres client |
| `migrations/` | SQL schema, applied in order |
| `import/` | `site.json` (scraped content), `catalogue.sql` (generated seed), `urls.txt` |
| `scripts/` | scrape, image optimisation, SQL generation, migrations |
| `brand/` | logo, palette, type, voice |
| `docs/` | content issues to fix, original static prototype |

## Routes

`/` · `/medhh-shop/` (`?cat=` `?intent=`) · `/product/:slug/` · `/blogs/` · `/:slug/` (posts and pages) · `/sitemap.xml` · `/robots.txt` · `/healthz`

## Scripts

| Command | Does |
|---|---|
| `npm run scrape` | Re-scrape medhhwellness.com via the WordPress/WooCommerce APIs and convert images to WebP |
| `npm run import:sql` | Build `import/catalogue.sql` from `import/site.json` |
| `npm run db:migrate` | Apply `migrations/*.sql` |
| `npm run db:seed` | Migrate and load `import/catalogue.sql` |

## Checkout

"Add to cart" still sends shoppers to the existing WooCommerce cart (`CHECKOUT_URL`). Products without a price go to WhatsApp enquiry.
