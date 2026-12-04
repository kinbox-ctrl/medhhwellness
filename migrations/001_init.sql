-- Medhh content schema (Postgres / Supabase).
-- Each row keeps the full scraped record in `data` (jsonb) plus indexed columns for lookup.

create table if not exists pages (
  id          bigint primary key,
  slug        text unique not null,
  title       text not null,
  published   boolean not null default true,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

create table if not exists posts (
  id           bigint primary key,
  slug         text unique not null,
  title        text not null,
  published    boolean not null default true,
  published_at timestamptz not null,
  data         jsonb not null,
  updated_at   timestamptz not null default now()
);

create table if not exists product_categories (
  id     bigint primary key,
  slug   text unique not null,
  name   text not null,
  data   jsonb not null
);

create table if not exists products (
  id          bigint primary key,
  slug        text unique not null,
  name        text not null,
  sku         text,
  price       numeric(10,2) not null default 0,
  in_stock    boolean not null default true,
  published   boolean not null default true,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

create index if not exists products_price_idx on products (price) where published;
create index if not exists posts_published_idx on posts (published_at desc) where published;
