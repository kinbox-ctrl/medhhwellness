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

// Classes: repeat (just this date / every week on chosen days until… / chosen dates), with a live count
document.querySelectorAll('[data-sched]').forEach(box => {
  const form = box.closest('form');
  const start = form.querySelector('[name="starts_at"]');
  const until = box.querySelector('[data-until]'), untilDate = box.querySelector('[data-until-date]');
  const pick = box.querySelector('[data-date-pick]'), list = box.querySelector('[data-date-list]'), store = box.querySelector('[data-dates]');
  const count = box.querySelector('[data-sched-count]');
  const days = [...box.querySelectorAll('[name="days"]')];
  let dates = [];
  const DAY = 864e5, day = d => Date.parse(d + 'T00:00:00Z');
  const fmt = t => new Date(t).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const mode = () => form.querySelector('[name="repeat_mode"]:checked')?.value || 'once';
  const startDay = () => (start.value || '').slice(0, 10);
  const render = () => {
    list.innerHTML = '';
    dates.forEach(d => {
      const li = document.createElement('li');
      li.innerHTML = `<span>${fmt(day(d))}</span><button type="button" aria-label="Remove ${fmt(day(d))}">×</button>`;
      li.querySelector('button').onclick = () => { dates = dates.filter(x => x !== d); render(); };
      list.append(li);
    });
    store.value = dates.join('\n');
    update();
  };
  function update() {
    const m = mode();
    box.querySelectorAll('[data-part]').forEach(p => { p.hidden = p.dataset.part !== m; });
    untilDate.hidden = until.value !== 'date';
    untilDate.querySelector('input').required = m === 'weekly' && until.value === 'date';
    const s = startDay();
    let n = 0, last = '';
    if (m === 'weekly' && s) {
      const t0 = day(s);
      let on = days.filter(d => d.checked).map(d => +d.value);
      if (!on.length) on = [new Date(t0).getUTCDay()];
      let end;
      if (until.value === 'date') end = untilDate.querySelector('input').value ? day(untilDate.querySelector('input').value) : NaN;
      else { const e = new Date(t0); e.setUTCMonth(e.getUTCMonth() + { '1m': 1, '3m': 3, '6m': 6, '1y': 12 }[until.value]); end = e.getTime() - DAY; }
      for (let t = t0; t <= end; t += DAY) if (on.includes(new Date(t).getUTCDay())) { n++; last = fmt(t); }
    } else if (m === 'dates' && s) { n = new Set([s, ...dates]).size; }
    count.textContent = m === 'once' ? '' : !s ? 'Choose the first date and time above.' : m === 'weekly' && until.value === 'date' && !untilDate.querySelector('input').value ? 'Choose the last date.' : n ? `${n} class${n > 1 ? 'es' : ''}${last ? `, the last on ${last}` : ''}.` : 'No classes in that period.';
  }
  box.querySelector('[data-date-add]').onclick = () => {
    const d = pick.value;
    if (d && d !== startDay() && !dates.includes(d)) { dates.push(d); dates.sort(); render(); }
    pick.value = '';
  };
  // the first date's weekday is ticked for "every week" until the admin picks days themselves
  let touched = false;
  days.forEach(d => d.addEventListener('change', () => { touched = true; update(); }));
  const tickStart = () => { if (!touched && startDay()) { const wd = new Date(day(startDay())).getUTCDay(); days.forEach(d => { d.checked = +d.value === wd; }); } };
  start.addEventListener('change', () => { tickStart(); update(); });
  form.querySelectorAll('[name="repeat_mode"]').forEach(r => r.addEventListener('change', () => { tickStart(); update(); }));
  [until, untilDate.querySelector('input')].forEach(x => x.addEventListener('change', update));
  update();
});

// member pickers: search, count of chosen; per-class pickers are filled from one template when opened
const wirePicker = root => {
  const q = root.querySelector('[data-member-search]'), rows = [...root.querySelectorAll('[data-member-list] label')];
  const n = root.querySelector('[data-member-count]');
  q?.addEventListener('input', () => { const v = q.value.trim().toLowerCase(); rows.forEach(r => { r.hidden = v && !r.dataset.q.includes(v); }); });
  const sync = () => { if (!n) return; const c = rows.filter(r => r.querySelector('input').checked).length; n.textContent = c ? `${c} member${c > 1 ? 's' : ''} chosen: booked into every class.` : 'Chosen members are booked into every class.'; };
  rows.forEach(r => r.querySelector('input').addEventListener('change', sync));
};
document.querySelectorAll('.sched-people').forEach(wirePicker);
document.querySelectorAll('[data-addm]').forEach(d => d.addEventListener('toggle', () => {
  const slot = d.querySelector('[data-mpick-slot]'), tpl = document.getElementById('mpickTpl');
  if (!d.open || slot.childElementCount || !tpl) return;
  slot.append(tpl.content.cloneNode(true)); wirePicker(slot);
}));
document.querySelectorAll('[data-pay-mode]').forEach(sel => {
  const box = sel.closest('fieldset') || sel.closest('form');
  const help = box.querySelector('[data-pay-help]'), fee = box.querySelector('[data-monthly-fee]');
  const sync = () => {
    if (help && sel.selectedOptions[0].dataset.help) help.textContent = sel.selectedOptions[0].dataset.help;
    if (fee) { fee.hidden = sel.value !== 'monthly'; fee.querySelector('input').required = sel.value === 'monthly' && !!box.querySelector('[name="members"]:checked'); }
  };
  sel.addEventListener('change', sync);
  box.addEventListener('change', e => { if (e.target.name === 'members') sync(); });
  sync();
});

// "Who it's for": a new class with members ticked becomes Personal, unless the admin chose for themselves
document.querySelectorAll('[data-audience]').forEach(box => {
  const form = box.closest('form'), personal = box.querySelector('[value="personal"]'), general = box.querySelector('[value="general"]');
  if (form.querySelector('[name="id"]')) return;
  let touched = false;
  box.addEventListener('change', () => { touched = true; });
  form.addEventListener('change', e => {
    if (e.target.name !== 'members' || touched) return;
    (form.querySelector('[name="members"]:checked') ? personal : general).checked = true;
  });
});
