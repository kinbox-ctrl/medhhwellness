// Tarot section on the home page. These are the defaults; /admin → Tarot saves its own copy in D1 settings.
export const DEFAULT_TAROT = {
  show: true,
  lede: 'A calm, one-to-one reading on video or in person. The cards are used as a mirror for reflection, to bring clarity to a question and to see your next step more gently.',
  sessions: [
    { name: 'One question', what: 'A three-card spread on a single question you bring: what is happening, what helps, where it may lead.', spread: '3 cards', price: '' },
    { name: 'Love and relationships', what: 'A reading on a connection: what each of you brings, what is in the way and what could open it.', spread: '6 cards', price: '' },
    { name: 'Career and life path', what: 'The Celtic Cross for a decision or crossroads in work or purpose, read alongside your own intuition.', spread: '10 cards', price: '' },
    { name: 'The year ahead', what: 'One card for each month and one for the year as a whole, to set intentions and plan your practice.', spread: '13 cards', price: '' },
  ],
  cert: { title: '', by: '', image: '' },
};

export function tarotFrom(settings) {
  try { return settings.tarot ? { ...DEFAULT_TAROT, ...JSON.parse(settings.tarot) } : DEFAULT_TAROT; } catch { return DEFAULT_TAROT; }
}
