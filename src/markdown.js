// Minimal, safe Markdown → HTML for scraped content (headings, lists, links, bold, paragraphs).
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const OLD = /^https?:\/\/(www\.)?(medhhwellness|medhhyogshala)\.com/i; // old domain links become local
const inline = s => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, h) => {
    const href = h.replace(/&amp;/g, '&');
    if (!/^(https?:|mailto:|tel:|\/)/i.test(href)) return t;           // drop javascript: etc.
    const local = href.replace(OLD, '') || '/';                         // keep users on this site
    const ext = /^https?:/i.test(local);
    return `<a href="${esc(local)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`;
  });

export function markdown(md = '', { shift = 1 } = {}) {
  return md.split(/\n{2,}/).map(block => {
    const b = block.trim();
    if (!b) return '';
    const h = b.match(/^(#{1,6}) (.+)/);
    if (h) return `<h${Math.min(6, h[1].length + shift)}>${inline(h[2])}</h${Math.min(6, h[1].length + shift)}>`;
    if (/^- /m.test(b)) {
      const lines = b.split('\n');
      const pre = lines.filter(l => !l.startsWith('- ')).map(inline).join('<br>');
      const items = lines.filter(l => l.startsWith('- ')).map(l => `<li>${inline(l.slice(2))}</li>`).join('');
      return (pre ? `<p>${pre}</p>` : '') + `<ul>${items}</ul>`;
    }
    return `<p>${inline(b).replace(/\n/g, '<br>')}</p>`;
  }).join('\n');
}

export const excerpt = (md = '', n = 180) => {
  const t = md.replace(/^#+ .*$/gm, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*#>-]/g, '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, t.lastIndexOf(' ', n)) + '…' : t;
};
