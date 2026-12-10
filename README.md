# Medhh Wellness

Website and shop for **Medhh Wellness**: meditation, pranayama, Vedic nutrition, spiritual mentoring and the Medhh crystal shop.
Runs on **Cloudflare Workers**: EJS views precompiled at build time, `public/` served as static assets. Content comes from Postgres (Supabase) through a Hyperdrive binding when one is configured, otherwise from the bundled `import/site.json`.

## Run

```bash
npm install
cp .dev.vars.example .dev.vars   # optional
npm run dev                      # wrangler dev, http://localhost:8787
npm run deploy                   # wrangler deploy (pushes to main also deploy via Workers Builds)
```

### Admin (`/admin`)

Monica manages the site at `/admin` (one password, set as the `ADMIN_PASSWORD` secret):

- **Workshops & podcast**: dates, "coming soon" slots, registration / listen links, banner photo, and which one is the homepage banner.
- **Shop products**: add pieces to any category (Premium Gemstones, Bracelets, Rings, Decor, Combos, Shiva Collection…). Rings in gold or silver hide the price and go to WhatsApp.
- **Booking links**: a Cal.com (or any) link per service for instant slot booking; empty = WhatsApp.

Everything, photos included, lives in Cloudflare D1 (`DB`, created as `medhh-admin` on first deploy). Photos are shrunk in the browser before upload. Edits show on the site within a minute.

### Cloudflare setup

- **Vars** (`SITE_URL`, `CHECKOUT_URL`, `WHATSAPP_NUMBER`) live in `wrangler.jsonc`.
- **Admin password (required for /admin):** `npx wrangler secret put ADMIN_PASSWORD`, or dashboard → Workers → medhhwellness → Settings → Variables and Secrets.
- **Chatbot:** `npx wrangler secret put ANTHROPIC_API_KEY` (optional `CHAT_MODEL` var). Without it the widget hands visitors to WhatsApp.
- **Postgres (optional):** `npx wrangler hyperdrive create medhh-db --connection-string="postgresql://..."`, then uncomment the `hyperdrive` block in `wrangler.jsonc` with the printed id.
- **Templates:** `views/*.ejs` compile to `src/views.gen.js` (gitignored) on every `wrangler dev`/`deploy`. A new variable used in a view must be added to `LOCALS` in `scripts/build-views.mjs`.

## Structure

| Path | What |
|---|---|
| `wrangler.jsonc` | Worker config: entry, static assets, vars, Hyperdrive |
| `src/` | `worker.js` routes (URLs match the old WordPress site), `store.js` content loading, `chat.js` Ask Medhh, `catalog.js` shop categories/intentions, `markdown.js`, `config.js` |
| `views/` | EJS templates: home, shop, product, journal, post, page, 404, `partials/` |
| `public/` | CSS, JS, images, `uploads/` (product and blog images as WebP) |
| `pg/` | Postgres client |
| `migrations/` | SQL schema, applied in order |
| `import/` | `site.json` (scraped content), `catalogue.sql` (generated seed), `urls.txt` |
| `scripts/` | `build-views.mjs` (EJS precompile), scrape, image optimisation, SQL generation, migrations |
| `brand/` | logo, palette, type, voice |
| `docs/` | content issues to fix, original static prototype |

## Routes

`/` · `/services/` · `/workshops/` · `/shiva/` · `/admin` · `/medhh-shop/` (`?cat=` `?intent=`) · `/product/:slug/` · `/blogs/` · `/:slug/` (posts and pages) · `/sitemap.xml` · `/robots.txt` · `/healthz`

## Scripts

| Command | Does |
|---|---|
| `npm run scrape` | Re-scrape medhhwellness.com via the WordPress/WooCommerce APIs and convert images to WebP |
| `npm run import:sql` | Build `import/catalogue.sql` from `import/site.json` |
| `npm run db:migrate` | Apply `migrations/*.sql` |
| `npm run db:seed` | Migrate and load `import/catalogue.sql` |

## Checkout

"Add to cart" still sends shoppers to the existing WooCommerce cart (`CHECKOUT_URL`). Products without a price go to WhatsApp enquiry.
