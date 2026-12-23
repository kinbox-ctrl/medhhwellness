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

// "The Art of Tarot": the 8-week certification programme, as written by Medhh.
// Defaults; /admin → Tarot → "The Art of Tarot" saves an edited copy in D1 settings (key tarot_program).
export const TAROT_PROGRAM = {
  show: true,
  name: 'The Art of Tarot',
  tagline: '8-Week Live Tarot Reading Certification Program',
  facts: [['8', 'weeks'], ['16', 'live sessions'], ['78', 'cards']],
  intro: [
    'Tarot is more than just reading cards. It is a journey of self-discovery, intuition and understanding the deeper messages and energies that surround us.',
    'The Art of Tarot by Medhh Wellness is an interactive learning program designed to help you understand Tarot from the basics and develop the confidence to conduct your own readings.',
    'Through guided lessons, practical exercises and live reading sessions, you will learn to understand the symbolism, meanings and messages behind all 78 Tarot cards and develop your own intuitive connection with the deck.',
    'Whether you are new to Tarot or looking to deepen your spiritual journey, this program will guide you step by step.',
  ],
  modules: [
    ['Introduction to Tarot', ['Understanding Tarot, its history and purpose.', 'Understanding the structure of a Tarot deck.', 'Introduction to the Major and Minor Arcana.', 'Understanding the symbolism and energy of Tarot cards.']],
    ['Understanding All 78 Tarot Cards', ['Detailed understanding of all 22 Major Arcana cards.', 'Learning all 56 Minor Arcana cards.', 'Understanding the four suits and their meanings.', 'Upright and reversed card interpretations.', 'Understanding card combinations and how cards relate to each other.']],
    ['Connecting With Your Tarot Cards', ['How to connect with your Tarot deck.', 'Cleansing and charging your cards.', 'Setting intentions before a reading.', 'Developing intuition and understanding the messages of the cards.', 'Creating your own personal Tarot practice.']],
    ['Tarot Spreads & Reading Techniques', ['Learning different types of Tarot spreads.', 'Understanding how to interpret multiple cards together.', 'Learning simple and detailed reading layouts.', 'Exploring different themed and intuitive spreads.', 'Understanding how to conduct readings for different questions and situations.']],
    ['Intuition & Spiritual Connection', ['Strengthening your intuitive abilities.', 'Learning to trust your inner guidance.', 'Understanding energy and awareness during readings.', 'Using Tarot for self-reflection and spiritual growth.', 'Developing a deeper connection with your spiritual journey.']],
    ['Practical Tarot Reading', ['How to prepare for a Tarot reading.', 'Asking the right questions.', 'Interpreting cards in different situations.', 'Conducting readings for yourself and others.', 'Understanding the ethics and responsibilities of a Tarot reader.', 'Guided practice readings with feedback.']],
  ],
  highlights: ['Complete understanding of all 78 Tarot cards.', 'Live interactive classes.', 'Practical demonstrations and guided exercises.', 'Learning different Tarot spreads.', 'Personal practice and interpretation.', 'Guided reading sessions.', 'Opportunity to clarify doubts and develop confidence.'],
  details: [
    ['Program', 'The Art of Tarot – Tarot Reading Certification'],
    ['Duration', '8 Weeks'],
    ['Format', 'Live Online Classes'],
    ['Sessions', '16 Live Sessions'],
    ['Frequency', '2 Classes Per Week'],
    ['Class duration', '90–120 Minutes'],
    ['Learning method', 'Theory, demonstrations, practical exercises and guided readings.'],
    ['Certification', 'Certificate of Completion from Medhh Wellness, upon successful completion of the program and practical assessment.'],
  ],
  who: ['Beginners who wish to learn Tarot from scratch.', 'Individuals interested in spirituality and self-discovery.', 'Yoga, meditation and wellness practitioners.', 'Anyone interested in developing their intuition.', 'Those who wish to learn Tarot reading as a personal practice or explore it professionally.'],
  note: 'No prior Tarot knowledge is required.',
  enquire: 'Namaste Medhh 🙏 I would like to join The Art of Tarot, the 8-week Tarot Reading Certification Program. Please share the next batch dates and fees.',
  closing: [
    'Discover the language of Tarot, build a connection with your cards and learn to interpret the messages with confidence and intuition.',
    'At Medhh Wellness, we believe that learning Tarot is not just about understanding the cards; it is about understanding yourself, trusting your intuition and becoming more aware of the journey within.',
  ],
  motto: 'Learn. Connect. Interpret. Evolve.',
};

export function programFrom(settings) {
  try { return settings.tarot_program ? { ...TAROT_PROGRAM, ...JSON.parse(settings.tarot_program) } : TAROT_PROGRAM; } catch { return TAROT_PROGRAM; }
}

// admin form <-> program: plain text boxes, one item per line, paragraphs split by a blank line
export const lines = t => String(t || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
export const paras = t => String(t || '').split(/\r?\n\s*\r?\n/).map(x => x.replace(/\s*\r?\n\s*/g, ' ').trim()).filter(Boolean);
export const pairs = (t, sep) => lines(t).map(l => { const i = l.indexOf(sep); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + sep.length).trim()] : [l, '']; });
