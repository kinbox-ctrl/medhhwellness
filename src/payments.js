// Pending payments and their 7-day reminders. Monica records who owes for what in /admin → Payments.
// - Every pending entry becomes "due" 7 days after it was added or last reminded.
// - Admin shows due ones with a one-click WhatsApp reminder (opens WhatsApp with the message filled in).
// - If RESEND_API_KEY and REMINDER_FROM are set, a daily cron also emails due people who have an email address.
import { config, inr } from './config.js';
import { ensureSchema } from './dynamic.js';

export const REMIND_EVERY_DAYS = 7;
const DAY = 86_400_000;

const since = r => Date.parse((r.last_reminded || r.created_at).replace(' ', 'T') + 'Z');
export const isDue = (r, now = Date.now()) => r.status === 'pending' && now - since(r) >= REMIND_EVERY_DAYS * DAY;
export const nextReminder = r => new Date(since(r) + REMIND_EVERY_DAYS * DAY);

export function reminderText(r) {
  const amount = r.amount ? ` of ${inr(r.amount)}` : '';
  return `Namaste ${r.name} 🙏 A gentle reminder from Medhh Wellness: the payment${amount} for "${r.item}" is still pending.`
    + (r.pay_link ? ` You can pay here: ${r.pay_link}` : ' Please reply here and we will share the payment details.')
    + ' If you have already paid, please ignore this message. Thank you!';
}

export const waTo = (phone, text) => {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.length === 10) d = '91' + d; // Indian numbers entered without the country code
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
};

// Daily cron: email everyone who is due and has an email address.
export async function sendDueReminders(env) {
  if (!env.DB || !env.RESEND_API_KEY || !env.REMINDER_FROM) return { sent: 0, skipped: 'email not configured' };
  await ensureSchema(env);
  const { results } = await env.DB.prepare("select * from payments where status = 'pending' and email != ''").all();
  let sent = 0;
  for (const r of results.filter(r => isDue(r))) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.REMINDER_FROM, to: [r.email], reply_to: config.email,
        subject: `Payment reminder: ${r.item}`,
        text: reminderText(r) + `\n\nMedhh Wellness\n${config.phone}`,
      }),
    });
    if (res.ok) {
      sent++;
      await env.DB.prepare("update payments set last_reminded = datetime('now'), reminders = reminders + 1 where id = ?").bind(r.id).run();
    } else console.error('reminder email failed', r.id, res.status, await res.text());
  }
  return { sent };
}
