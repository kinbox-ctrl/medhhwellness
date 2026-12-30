// Outgoing email through Resend (https://resend.com). Needs two Worker settings:
//   RESEND_API_KEY  (secret)
//   REMINDER_FROM   e.g. "Medhh Wellness <hello@medhhwellness.com>", from a domain verified in Resend
// Without them nothing is sent, but every attempt is still written to mail_log so /admin can show what
// would have gone out (and the member always sees their Meet link in their dashboard anyway).
import { config } from './config.js';

const b64 = s => { let bin = ''; for (const x of new TextEncoder().encode(s)) bin += String.fromCharCode(x); return btoa(bin); };

export const mailReady =env => !!(env.RESEND_API_KEY && env.REMINDER_FROM);

export async function ensureMailLog(env) {
  await env.DB.prepare(`create table if not exists mail_log (
    id integer primary key autoincrement,
    to_addr text not null,
    subject text not null,
    status text not null,                 -- sent | skipped | failed
    detail text not null default '',
    created_at text not null default (datetime('now'))
  )`).run();
}

// attachments: [{ filename, content (string), type }]
export async function sendMail(env, { to, subject, text, attachments = [], replyTo }) {
  const recipients = [].concat(to).filter(Boolean);
  if (!recipients.length) return 'skipped';
  let status = 'skipped', detail = 'email not set up (RESEND_API_KEY / REMINDER_FROM)';
  if (mailReady(env)) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: env.REMINDER_FROM, to: recipients, reply_to: replyTo || config.email, subject, text,
          attachments: attachments.map(a => ({ filename: a.filename, content: b64(a.content), content_type: a.type })),
        }),
      });
      status = res.ok ? 'sent' : 'failed';
      detail = res.ok ? '' : `${res.status} ${(await res.text()).slice(0, 300)}`;
    } catch (e) { status = 'failed'; detail = String(e.message || e).slice(0, 300); }
  }
  if (status !== 'sent') console.log(`mail ${status}: ${subject} -> ${recipients.join(', ')} ${detail}`);
  await env.DB.prepare('insert into mail_log (to_addr, subject, status, detail) values (?, ?, ?, ?)')
    .bind(recipients.join(', '), subject.slice(0, 300), status, detail).run().catch(() => {});
  return status;
}

// A calendar invite (.ics) so the session lands in the member's Google/Apple/Outlook calendar.
const icsDate = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);
export function icsFor({ uid, title, startsAt, minutes, description, location }) {
  const start = Date.parse(startsAt);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Medhh Wellness//Sessions//EN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@medhhwellness.com`,
    `DTSTAMP:${icsDate(Date.now())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(start + (minutes || 60) * 60_000)}`,
    `SUMMARY:${icsText(title)}`,
    `DESCRIPTION:${icsText(description)}`,
    location ? `LOCATION:${icsText(location)}` : '',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
}
