// Admin helpers: confirm deletes, show ring-metal options only for rings,
// and shrink phone photos in the browser before upload (keeps uploads fast and well under the 1.9 MB limit).
document.querySelectorAll('form[data-confirm]').forEach(f => f.addEventListener('submit', e => {
  if (!confirm(f.dataset.confirm)) e.preventDefault();
}));

const cat = document.getElementById('catSel'), metal = document.getElementById('metalBox');
if (cat && metal) {
  const sync = () => metal.classList.toggle('show', cat.value === 'crystal-jewellery' || cat.value === 'bracelets-crystal-jewellery');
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

// "Undo all changes" style buttons inside a form
document.querySelectorAll('[data-confirm-btn]').forEach(b => b.addEventListener('click', e => {
  if (!confirm(b.dataset.confirmBtn)) e.preventDefault();
}));
// filter long lists by name
document.querySelectorAll('input[data-filter]').forEach(input => input.addEventListener('input', () => {
  const q = input.value.trim().toLowerCase();
  document.querySelectorAll(input.dataset.filter + ' > li').forEach(li => { li.hidden = q && !li.dataset.name.includes(q); });
}));
// after opening WhatsApp in a new tab, refresh this one so the reminder shows as sent
document.querySelectorAll('[data-reload]').forEach(b => b.closest('form').addEventListener('submit', () => setTimeout(() => location.reload(), 800)));

// phone: section picker
document.getElementById('tabPick')?.addEventListener('change', e => { location.href = e.target.value; });

// Classes: "Create a Google Meet link automatically" hides the manual link field; toggles save at once.
document.querySelectorAll('[data-auto-meet]').forEach(c => {
  const field = c.closest('form').querySelector('[data-meet-field]');
  const sync = () => { if (field) field.hidden = c.checked; };
  c.addEventListener('change', sync); sync();
});
document.querySelectorAll('[data-autosubmit]').forEach(c => c.addEventListener('change', () => c.form.submit()));

// Product categories & tags: "Automatic" greys out the hand-picked boxes.
document.querySelectorAll('[data-taxg]').forEach(g => {
  const auto = g.querySelector('input[name^="auto_"]');
  const sync = () => g.classList.toggle('is-auto', auto.checked);
  // ticking any box switches the group to hand-picked
  g.querySelectorAll('.taxtree input, .taxopts input').forEach(b => b.addEventListener('change', () => { auto.checked = false; sync(); }));
  auto.addEventListener('change', sync); sync();
});
