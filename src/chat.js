// "Ask Medhh" chatbot: streams Claude replies grounded in the site's own pages and shop catalogue.
// Needs the ANTHROPIC_API_KEY secret (`npx wrangler secret put ANTHROPIC_API_KEY`). Without it,
// /api/chat answers 503 and the widget hands visitors to WhatsApp instead.
import Anthropic from '@anthropic-ai/sdk';
import { config, inr } from './config.js';
import { store } from './store.js';

const MAX_TURNS = 20, MAX_CHARS = 1000;
let client = null, clientKey = null, prompt = null, promptFor = null;

export const chatEnabled = env => Boolean(env.ANTHROPIC_API_KEY);

// System prompt: built once per store load and kept byte-stable so prompt caching hits.
function systemPrompt() {
  const s = store();
  if (prompt && promptFor === s) return prompt;
  const clip = (t = '', n) => t.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\n{3,}/g, '\n\n').slice(0, n);
  const pages = s.pages.map(p => `### ${p.title} (/${p.slug}/)\n${clip(p.content, 2500)}`).join('\n\n');
  const posts = s.posts.map(p => `- ${p.title} (/${p.slug}/)`).join('\n');
  const products = s.products.map(p =>
    `- ${p.name} | ${p.priced ? inr(p.price) : 'price on request'} | ${p.catName} | /product/${p.slug}/ | ${clip((p.short || p.description || '').replace(/<[^>]+>/g, ''), 160).replace(/\s+/g, ' ')}`).join('\n');

  prompt = `You are "Ask Medhh", the website assistant for Medhh Wellness, an Indian practice led by Monica offering meditation, pranayama, yoga, Vedic nutrition, spiritual mentoring, corporate workshops and a shop of crystals, gemstone bracelets, Rudraksha and herbal bath salts.

How to answer:
- Be warm, calm and brief: 2-5 short sentences or a short list. Plain language; a gentle "Namaste" only at the start of a conversation.
- Answer only from the site content below. If something isn't there (fees, schedules, availability, shipping times), say you're not sure and point to WhatsApp ${config.phone} or ${config.email}.
- When you mention a product or page, link it in Markdown with its site path, e.g. [Rose Quartz Tumbled Stone](/product/rose-quartz-tumbled-stone/). Only use paths listed below.
- To book a session or place an order, suggest the WhatsApp link [Chat on WhatsApp](https://wa.me/${config.whatsapp}) or the shop bag.
- Crystals, Ayurveda and yoga are complementary practices: never promise cures or give medical diagnoses. For symptoms, medication, pregnancy or mental-health crises, suggest a doctor (and in an emergency, local emergency services).
- Politely decline topics unrelated to Medhh, wellness or the shop.

## Site pages
${pages}

## Journal articles
${posts}

## Shop (name | price | category | link | note)
${products}`;
  promptFor = s;
  return prompt;
}

// Accepts the browser's history, keeps only well-formed alternating turns, newest last.
export function cleanHistory(input) {
  if (!Array.isArray(input)) return null;
  const msgs = input.slice(-MAX_TURNS)
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.slice(0, m.role === 'user' ? MAX_CHARS : 4000) }));
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  const out = [];
  for (const m of msgs) out.length && out.at(-1).role === m.role ? (out.at(-1).content += '\n' + m.content) : out.push(m);
  return out.length && out.at(-1).role === 'user' ? out : null;
}

// Streams the reply to the browser as Server-Sent Events: {t:"text"} chunks, then {done:true} or {error}.
// Returns the Response at once; the stream is fed in the background (kept alive by ctx.waitUntil).
export function streamChat(messages, env, ctx, signal) {
  if (!client || clientKey !== env.ANTHROPIC_API_KEY) { client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }); clientKey = env.ANTHROPIC_API_KEY; }
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter(), enc = new TextEncoder();
  let closed = false;
  const send = obj => closed ? null : writer.write(enc.encode(`data: ${JSON.stringify(obj)}\n\n`)).catch(() => { closed = true; });

  const stream = client.beta.messages.stream({
    model: env.CHAT_MODEL || 'claude-opus-5-5',
    max_tokens: 4000,
    output_config: { effort: 'low' }, // short conversational replies
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // a declined request is retried server-side on Anthropic's recommended model
    system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral', ttl: '1h' } }],
    messages,
  });
  signal?.addEventListener('abort', () => { closed = true; stream.abort(); });

  ctx.waitUntil((async () => {
    try {
      for await (const ev of stream) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') await send({ t: ev.delta.text });
      }
      const final = await stream.finalMessage();
      if (final.stop_reason === 'refusal') await send({ error: 'refusal' });
      else await send({ done: true, cut: final.stop_reason === 'max_tokens' });
    } catch (e) {
      if (!closed) {
        const status = e instanceof Anthropic.APIError ? e.status : null;
        console.error('chat error:', status ?? '', e.message);
        await send({ error: status === 429 ? 'busy' : 'failed' });
      }
    }
    await writer.close().catch(() => {});
  })());

  return new Response(readable, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform' } });
}
