// Admin helpers: confirm deletes, show ring-metal options only for rings,
// and shrink phone photos in the browser before upload (keeps uploads fast and well under the 1.9 MB limit).
document.querySelectorAll('form[data-confirm]').forEach(f => f.addEventListener('submit', e => {
  if (!confirm(f.dataset.confirm)) e.preventDefault();
}));

const cat = document.getElementById('catSel'), metal = document.getElementById('metalBox');
if (cat && metal) {
  const sync = () => metal.classList.toggle('show', cat.value === 'rings');
  cat.addEventListener('change', sync); sync();
}

async function shrink(file, max) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || !window.createImageBitmap) return file;
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size < 1.5e6) return file;
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.85));
  return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' }) : file;
}

document.querySelectorAll('input[type=file][data-resize]').forEach(input => input.addEventListener('change', async () => {
  const f = input.files[0];
  if (!f) return;
  try {
    const small = await shrink(f, +input.dataset.resize);
    if (small !== f) { const dt = new DataTransfer(); dt.items.add(small); input.files = dt.files; }
  } catch { /* upload the original */ }
}));
