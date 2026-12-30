// Shop catalogue: Shop by Category / Crystal / Intention / Purpose / Zodiac / Collection, filters
// (colour, material, price, size), search and sort, all client-side over the server-rendered cards.
(() => {
  const grid = document.getElementById('grid');
  const D = JSON.parse(document.getElementById('shopData')?.textContent || 'null');
  if (!grid || !D) return;
  const cards = [...grid.children];
  cards.forEach((c, i) => (c.dataset.i = i));
  const $ = id => document.getElementById(id);
  const KEYS = ['cat', 'crystal', 'intent', 'purpose', 'zodiac', 'coll', 'colour', 'material', 'price', 'size'];
  const ATTR = { price: 'priceBand' };
  const vals = (c, k) => (c.dataset[ATTR[k] || k] || '').split('|');
  const st = { ...Object.fromEntries(KEYS.map(k => [k, D.initial[k] || ''])), q: D.initial.q || '', sort: 'feat', limit: 12, by: D.by };
  const q = $('q'), sort = $('sort'), more = $('more');
  const selects = [...document.querySelectorAll('.filters select[data-k]')];
  const chips = [...document.querySelectorAll('[data-k][data-v]')];
  const LABEL = { cat: 'Category', crystal: 'Crystal', intent: 'Intention', purpose: 'Purpose', zodiac: 'Zodiac', coll: 'Collection', colour: 'Colour', material: 'Material', price: 'Price', size: 'Size' };
  const nameOf = (k, v) => k === 'cat' ? D.cats[v]?.name : D.names[k]?.[v] || v;

  const fits = (c, skip) => {
    for (const k of KEYS) if (k !== skip && st[k] && !vals(c, k).includes(st[k])) return false;
    const term = st.q.trim().toLowerCase();
    return !term || term.split(/\s+/).every(w => c.dataset.search.includes(w));
  };

  const render = () => {
    let shown = 0;
    for (const c of cards) { c.dataset.ok = fits(c) ? 1 : ''; if (c.dataset.ok) shown++; }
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

    // chips: pressed state and live counts (what you'd get if you picked it, with the other filters kept)
    for (const ch of chips) {
      const k = ch.dataset.k, v = ch.dataset.v, active = st[k] === v;
      ch.classList.toggle('on', active); ch.setAttribute('aria-pressed', active);
      const i = ch.querySelector('[data-n]');
      if (i && v) {
        const all = cards.filter(c => vals(c, k).includes(v)).length;
        const now = cards.filter(c => fits(c, k) && vals(c, k).includes(v)).length;
        i.textContent = all ? now : 'soon';
        ch.classList.toggle('none-now', !!all && !now && !active);
      }
    }
    const main = st.cat ? (D.cats[st.cat]?.parent || st.cat) : '';
    document.querySelectorAll('.cat-subs').forEach(r => (r.hidden = r.dataset.parent !== main));
    for (const s of selects) s.value = st[s.dataset.k];

    // what is applied
    const used = KEYS.filter(k => st[k] && !(D.landing && D.landing.key === k && D.landing.slug === st[k]));
    $('status').textContent = `${shown} piece${shown === 1 ? '' : 's'}`;
    $('pills').replaceChildren(...used.map(k => {
      const b = document.createElement('button');
      b.className = 'pill'; b.dataset.clear = k;
      b.innerHTML = `<span>${LABEL[k]}:</span> ${nameOf(k, st[k])} <b aria-hidden="true">×</b>`;
      b.setAttribute('aria-label', `Remove ${LABEL[k].toLowerCase()} filter ${nameOf(k, st[k])}`);
      return b;
    }), ...(used.length > 1 ? [Object.assign(document.createElement('button'), { className: 'link', textContent: 'Clear all', onclick: reset })] : []));

    // the category's description (not repeated on its own landing page)
    const cat = st.cat && D.cats[st.cat], desc = $('catDesc');
    const own = D.landing?.key === 'cat' && D.landing.slug === st.cat;
    desc.hidden = !cat || own;
    if (cat && !own) desc.innerHTML = `<b>${cat.name}.</b> ${cat.desc}` + (cat.inc ? `<span>Includes ${cat.inc}.</span>` : '');

    // a crystal or zodiac sign shows the forms it comes in (tumbles, bracelets, towers…)
    const forms = $('forms');
    const showForms = (st.crystal || st.zodiac || st.intent || st.purpose) && !st.cat && shown;
    forms.hidden = !showForms;
    if (showForms) {
      const tally = {};
      for (const c of cards) if (c.dataset.ok) { const leaf = vals(c, 'cat').find(s => D.cats[s]?.parent) || vals(c, 'cat')[0]; if (leaf) tally[leaf] = (tally[leaf] || 0) + 1; }
      forms.replaceChildren(Object.assign(document.createElement('span'), { textContent: 'Available as' }), ...Object.entries(tally).map(([s, n]) => {
        const b = document.createElement('button'); b.className = 'chip'; b.dataset.form = s; b.innerHTML = `${D.cats[s].name} <i>${n}</i>`; return b;
      }));
    }

    // an empty category, or a made-to-order one, gets an enquiry panel
    const soon = !shown && st.cat && !st.q && KEYS.every(k => k === 'cat' || !st[k] || (D.landing?.key === k)) && !cards.some(c => vals(c, 'cat').includes(st.cat));
    const enquire = cat && cat.enquire;
    const box = $('catSoon');
    box.hidden = !(soon || enquire);
    if (soon || enquire) {
      $('catSoonTitle').textContent = soon ? `${cat.name}: coming soon` : `Customise your ${cat.name.toLowerCase()}`;
      const w = $('catSoonWa');
      w.href = w.href.split('?')[0] + '?text=' + encodeURIComponent(enquire
        ? `Namaste Medhh 🙏 I would like a customised piece. Gemstone: … Metal: … Ring size / wrist size: … Budget: …`
        : `Namaste Medhh 🙏 I am looking for ${cat.name.toLowerCase()}.`);
      const l = $('catSoonLink'); l.hidden = !cat.link;
      if (cat.link) { l.href = cat.link; l.textContent = cat.linkText || `Visit ${cat.name}`; }
    }
    $('empty').hidden = shown > 0 || soon;

    // address bar
    const u = new URLSearchParams();
    const keepPath = D.landing && st[D.landing.key] === D.landing.slug;
    for (const k of KEYS) if (st[k] && !(keepPath && k === D.landing.key)) u.set(k, st[k]);
    if (st.q) u.set('q', st.q);
    history.replaceState(null, '', (keepPath ? D.landing.path : '/medhh-shop/') + (u.size ? '?' + u : '') + location.hash);
  };

  const again = () => { st.limit = 12; render(); };
  function reset() { KEYS.forEach(k => (st[k] = D.landing && D.landing.key === k ? D.landing.slug : '')); st.q = ''; q.value = ''; again(); }

  chips.forEach(ch => ch.addEventListener('click', () => {
    const k = ch.dataset.k, v = ch.dataset.v;
    if (k === 'cat' && v === 'shiv-tattva' && !D.landing) { location.href = '/shiva/'; return; }
    st[k] = st[k] === v && k !== 'cat' ? '' : v;
    again();
  }));
  selects.forEach(s => s.addEventListener('change', () => { st[s.dataset.k] = s.value; again(); }));
  $('pills').addEventListener('click', e => { const b = e.target.closest('[data-clear]'); if (b) { st[b.dataset.clear] = ''; again(); } });
  $('forms').addEventListener('click', e => { const b = e.target.closest('[data-form]'); if (b) { st.cat = b.dataset.form; again(); } });
  more.addEventListener('click', () => { st.limit += 12; render(); });
  let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value; again(); }, 120); });
  sort.addEventListener('change', () => { st.sort = sort.value; render(); });
  $('reset').addEventListener('click', reset);

  // "Shop by" tabs (arrow keys move between them)
  const tabs = [...document.querySelectorAll('.by-tabs [role=tab]')];
  const pick = tab => {
    tabs.forEach(x => { const on = x === tab; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $('panel-' + x.dataset.by).hidden = !on; });
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => pick(tab));
    tab.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (d) { const nx = tabs[(i + d + tabs.length) % tabs.length]; pick(nx); nx.focus(); e.preventDefault(); }
    });
  });

  // on phones the chip rows scroll sideways: bring the selected chip into view
  document.querySelectorAll('.by-panel .chips').forEach(row => {
    const on = row.querySelector('.chip.on');
    if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  });
  render();
})();

// product page gallery thumbnails
document.querySelectorAll('.pd-thumbs button').forEach(b => b.addEventListener('click', () => {
  document.querySelector('.pd-main img').src = b.dataset.src;
}));
