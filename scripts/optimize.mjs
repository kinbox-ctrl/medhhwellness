// Converts import/raw/* to WebP (max 1600px) in public/uploads/ and rewrites image paths in import/site.json.
import sharp from 'sharp';
import { readdir, readFile, writeFile, mkdir, copyFile, stat } from 'node:fs/promises';
import { join, dirname, parse } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'import');
const SRC = join(DATA, 'raw'), DST = join(ROOT, 'public', 'uploads');
await mkdir(DST, { recursive: true });

const map = {}; let before = 0, after = 0;
const files = await readdir(SRC);
await Promise.all(files.map(async f => {
  const { name, ext } = parse(f), src = join(SRC, f);
  const sz = (await stat(src)).size; before += sz;
  const out = ext === '.svg' ? f : `${name}.webp`;
  if (ext === '.svg') await copyFile(src, join(DST, out));
  else await sharp(src).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78, effort: 5 }).toFile(join(DST, out));
  const osz = (await stat(join(DST, out))).size; after += osz;
  map[`img/${f}`] = `/uploads/${out}`;
}));

for (const j of ['site.json']) {
  const p = join(DATA, j);
  await writeFile(p, (await readFile(p, 'utf8')).replace(/img\/[^"\s)]+/g, m => map[m] ?? m));
}
const mb = n => (n / 1048576).toFixed(1) + ' MB';
console.log(`${files.length} images: ${mb(before)} → ${mb(after)}`);
