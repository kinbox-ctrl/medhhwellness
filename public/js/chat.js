// "Ask Medhh" chat widget: floating launcher + panel, streams replies from /api/chat (SSE).
// History lives in sessionStorage; if the assistant is offline it hands over to WhatsApp.
(() => {
  const KEY = 'medhhChat', WA = 'https://wa.me/919108606669';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // tiny safe Markdown: **bold**, [text](/local or wa.me), "- " lists, paragraphs
  const md = s => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\(((?:\/[^)\s]*)|(?:https:\/\/wa\.me\/[^)\s]*))\)/g, (_, t, u) => `<a href="${u}"${u.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`)
    .split(/\n{2,}/).map(b => /^\s*[-•] /m.test(b)
      ? '<ul>' + b.split('\n').filter(l => l.trim()).map(l => `<li>${l.replace(/^\s*[-•] /, '')}</li>`).join('') + '</ul>'
      : `<p>${b.replace(/\n/g, '<br>')}</p>`).join('');

  let msgs = []; try { msgs = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch {}
  const save = () => sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-20)));
  const CHIPS = ['Which crystal helps with anxiety?', 'How do I book a meditation session?', 'What is Vedic nutrition?', 'Gift ideas under ₹1,000'];

  document.body.insertAdjacentHTML('beforeend', `
    <button class="chat-fab" id="chatFab" aria-expanded="false" aria-controls="chatBox"><span class="chat-orb"></span><span>Ask Medhh</span></button>
    <section class="chat" id="chatBox" role="dialog" aria-label="Ask Medhh assistant" hidden>
      <header class="chat-head"><span class="chat-orb"></span><div><b>Ask Medhh</b><small>Your guide to practices &amp; the shop</small></div>
        <button class="chat-icon" id="chatReset" title="New conversation" aria-label="New conversation">↺</button>
        <button class="chat-icon" id="chatClose" aria-label="Close chat">×</button></header>
      <div class="chat-log" id="chatLog" aria-live="polite"></div>
      <form class="chat-form" id="chatForm"><textarea id="chatIn" rows="1" maxlength="1000" placeholder="Ask about practices, crystals, booking…" aria-label="Your message"></textarea><button aria-label="Send">↑</button></form>
      <p class="chat-note">AI assistant. It can make mistakes and does not give medical advice. <a href="${WA}" target="_blank" rel="noopener">Talk to Monica</a></p>
    </section>`);
  const $ = id => document.getElementById(id);
  const box = $('chatBox'), log = $('chatLog'), input = $('chatIn'), fab = $('chatFab');

  const bubble = (role, html) => { const d = document.createElement('div'); d.className = 'cm ' + role; d.innerHTML = html; log.append(d); log.scrollTop = log.scrollHeight; return d; };
  function paint() {
    log.innerHTML = '';
    bubble('assistant', md('Namaste 🙏 I can help you choose a practice, find the right crystal or book a session with Monica. What brings you here today?'));
    msgs.forEach(m => bubble(m.role, md(m.content)));
    if (!msgs.length) { const c = bubble('chips', CHIPS.map(q => `<button type="button">${esc(q)}</button>`).join('')); c.onclick = e => e.target.closest('button') && ask(e.target.textContent); }
  }
  const toggle = open => {
    box.hidden = !open; fab.setAttribute('aria-expanded', open); fab.classList.toggle('on', open);
    if (open) { paint(); requestAnimationFrame(() => box.classList.add('open')); input.focus(); } else box.classList.remove('open');
  };

  let busy = false;
  async function ask(text) {
    text = text.trim(); if (!text || busy) return;
    busy = true; input.value = ''; input.style.height = '';
    log.querySelector('.chips')?.remove();
    msgs.push({ role: 'user', content: text }); save(); bubble('user', md(text));
    const out = bubble('assistant typing', '<i></i><i></i><i></i>');
    let reply = '';
    const fail = msg => { out.classList.remove('typing'); out.innerHTML = md(msg); msgs.pop(); save(); };
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: msgs }) });
      if (!r.ok || !r.body) {
        const code = (await r.json().catch(() => ({}))).error;
        return fail(code === 'busy' ? 'Many questions at once! Please try again in a few minutes, or [message us on WhatsApp](' + WA + ').'
          : 'Our assistant is resting right now. Monica\'s team replies quickly on [WhatsApp](' + WA + ') 🙏');
      }
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '', end = null;
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += value;
        let i; while ((i = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (!line.startsWith('data: ')) continue;
          const ev = JSON.parse(line.slice(6));
          if (ev.t) { reply += ev.t; out.classList.remove('typing'); out.innerHTML = md(reply); log.scrollTop = log.scrollHeight; }
          else end = ev;
        }
      }
      if (!end || end.error || !reply) return fail(end?.error === 'refusal' ? "I can't help with that one, but Monica's team can on [WhatsApp](" + WA + ').' : 'Something went wrong. Please try again, or [reach us on WhatsApp](' + WA + ').');
      msgs.push({ role: 'assistant', content: reply }); save();
    } catch { fail('Connection lost. Please try again, or [reach us on WhatsApp](' + WA + ').'); }
    finally { busy = false; }
  }

  fab.onclick = () => toggle(box.hidden);
  $('chatClose').onclick = () => { toggle(false); fab.focus(); };
  $('chatReset').onclick = () => { msgs = []; save(); paint(); input.focus(); };
  $('chatForm').onsubmit = e => { e.preventDefault(); ask(input.value); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input.value); } });
  input.addEventListener('input', () => { input.style.height = ''; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) toggle(false); });
  // keep in-chat site links inside the panel's flow: close the panel when navigating
  log.addEventListener('click', e => { const a = e.target.closest('a[href^="/"]'); if (a) toggle(false); });
})();
