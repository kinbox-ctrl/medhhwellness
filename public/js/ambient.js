// Ambient Om chanting: a recorded chant ("Om Mantra Chanting Soothing Voice" by deepbimali,
// Internet Archive, CC BY 3.0, trimmed to a breath-to-breath loop). Off until the visitor asks.
(() => {
  const btn = document.getElementById('ambBtn');
  if (!btn || !window.AudioContext) return;
  const LABEL_ON = 'Stop Om chanting', LABEL_OFF = 'Play Om chanting';
  const SRC = '/audio/om-chant.mp3', LEVEL = .7;

  let ctx, buf, loading, src, gain;

  const load = () => loading ??= fetch(SRC)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
    .then(b => (buf = b));

  async function start() {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    btn.classList.add('loading');
    try { await load(); } catch { btn.classList.remove('loading'); loading = null; setState(false); return; }
    btn.classList.remove('loading');
    if (btn.getAttribute('aria-pressed') !== 'true') return;   // stopped while loading
    gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(gain);
    const t = ctx.currentTime;
    src.start(t);
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(LEVEL, t + 3);
  }

  function stop() {
    if (!ctx || !src) return;
    const t = ctx.currentTime, s = src, g = gain;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 1.8);
    s.stop(t + 1.9); setTimeout(() => g.disconnect(), 2100);
    src = gain = null;
  }

  function setState(on) {
    btn.setAttribute('aria-pressed', on);
    btn.setAttribute('aria-label', on ? LABEL_ON : LABEL_OFF);
    btn.title = on ? 'Stop Om chanting' : 'Om chanting';
  }

  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    setState(on);
    on ? start() : stop();
  });
})();
