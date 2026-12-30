// Shop catalogue: category chips, intention links, search and sort, all client-side over server-rendered cards.
(() => {
  const grid = document.getElementById('grid');
  if (!grid) return;
  const cards = [...grid.children];
  cards.forEach((c, i) => (c.dataset.i = i));
  const q = document.getElementById('q'), sort = document.getElementById('sort');
  const status = document.getElementById('status'), empty = document.getElementById('empty');
  const chips = [...document.querySelectorAll('.chip[data-cat]')];
  const params = new URLSearchParams(location.search);
  const intentNames = Object.fromEntries([...document.querySelectorAll('.it')].map(a => [a.dataset.intent, a.querySelector('.it-l').textContent]));
  const st = { cat: ({ sacred: 'shiva', altar: 'decor' })[params.get('cat')] || params.get('cat') || 'all', intent: params.get('intent') || '', q: '', sort: 'feat', limit: 12 };
  const more = document.getElementById('more');

  const render = () => {
    const term = st.q.trim().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const ok = (st.cat === 'all' || c.dataset.cats.split(' ').includes(st.cat))
        && (!st.intent || c.dataset.int.split(' ').includes(st.intent))
        && (!term || c.dataset.name.includes(term));
      c.dataset.ok = ok ? 1 : '';
      if (ok) shown++;
    }
    const by = {
      feat: (a, b) => a.dataset.i - b.dataset.i,
      lo: (a, b) => (+a.dataset.price || 1e9) - (+b.dataset.price || 1e9),
      hi: (a, b) => +b.dataset.price - +a.dataset.price,
      az: (a, b) => a.dataset.name.localeCompare(b.dataset.name),
    }[st.sort];
    let n = 0;
    for (const c of [...cards].sort(by)) { grid.append(c); c.hidden = !c.dataset.ok || ++n > st.limit; }
    more.hidden = shown <= st.limit;
    more.textContent = `Show more (${shown - st.limit})`;
    chips.forEach(ch => { const on = ch.dataset.cat === st.cat; ch.classList.toggle('on', on); ch.setAttribute('aria-pressed', on); });
    document.querySelectorAll('.it').forEach(a => a.classList.toggle('on', a.dataset.intent === st.intent));
    status.innerHTML = `${shown} piece${shown === 1 ? '' : 's'}` + (st.intent ? ` for <b>${intentNames[st.intent]}</b> <button class="link" data-clear-intent>clear</button>` : '');
    const desc = st.cat !== 'all' && chips.find(ch => ch.dataset.cat === st.cat)?.dataset.desc;
    if (desc) { const d = document.createElement('span'); d.className = 'cat-desc'; d.textContent = desc; status.append(d); }
    // An empty category (no products yet) gets a "coming soon" panel instead of "nothing matches".
    const chip = chips.find(ch => ch.dataset.cat === st.cat);
    const soon = !shown && st.cat !== 'all' && !st.intent && !term && !cards.some(c => c.dataset.cats.split(' ').includes(st.cat));
    const soonBox = document.getElementById('catSoon');
    if (soonBox) {
      soonBox.hidden = !soon;
      if (soon) {
        const name = chip?.dataset.name || 'This collection';
        document.getElementById('catSoonName').textContent = name;
        const waLink = document.getElementById('catSoonWa');
        waLink.href = waLink.href.split('?')[0] + '?text=' + encodeURIComponent(`Namaste Medhh 🙏 I am looking for ${name.toLowerCase()}.`);
      }
    }
    empty.hidden = shown > 0 || soon;
    if (soon) status.textContent = '';
    const u = new URLSearchParams();
    if (st.cat !== 'all') u.set('cat', st.cat);
    if (st.intent) u.set('intent', st.intent);
    history.replaceState(null, '', location.pathname + (u.size ? '?' + u : '') + location.hash);
  };

  const jump = () => document.getElementById('catalog').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  const again = () => { st.limit = 12; render(); };
  more.addEventListener('click', () => { st.limit += 12; render(); });
  chips.forEach(ch => ch.addEventListener('click', () => { st.cat = ch.dataset.cat; again(); }));
  document.querySelectorAll('.it').forEach(a => a.addEventListener('click', e => {
    e.preventDefault(); st.intent = st.intent === a.dataset.intent ? '' : a.dataset.intent; again(); jump();
  }));
  document.querySelectorAll('[data-cat-jump]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault(); st.cat = a.dataset.catJump; st.intent = ''; again(); jump();
  }));
  status.addEventListener('click', e => { if (e.target.matches('[data-clear-intent]')) { st.intent = ''; render(); } });
  let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value; again(); }, 120); });
  sort.addEventListener('change', () => { st.sort = sort.value; render(); });
  document.getElementById('reset').addEventListener('click', () => { Object.assign(st, { cat: 'all', intent: '', q: '', limit: 12 }); q.value = ''; render(); });

  render();
})();

// product page gallery thumbnails
document.querySelectorAll('.pd-thumbs button').forEach(b => b.addEventListener('click', () => {
  document.querySelector('.pd-main img').src = b.dataset.src;
}));

// On a phone the category chips scroll sideways: bring the selected one into view.
{
  const on = document.querySelector('.chips .chip.on'), row = on?.parentElement;
  if (on && row && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
}
