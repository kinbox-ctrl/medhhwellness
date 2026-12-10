// Shiva page content. Deity associations are the commonly cited traditional ones for each mukhi
// (sources differ on a few, e.g. 13 and 14): have Monica review before relying on them.
export const MUKHI = [
  { n: 1, deity: 'Shiva', deva: 'शिव' },
  { n: 2, deity: 'Ardhanarishvara', deva: 'अर्धनारीश्वर' },
  { n: 3, deity: 'Agni', deva: 'अग्नि' },
  { n: 4, deity: 'Brahma', deva: 'ब्रह्मा' },
  { n: 5, deity: 'Kalagni Rudra', deva: 'कालाग्नि रुद्र' },
  { n: 6, deity: 'Kartikeya', deva: 'कार्तिकेय' },
  { n: 7, deity: 'Mahalakshmi', deva: 'महालक्ष्मी' },
  { n: 8, deity: 'Ganesha', deva: 'गणेश' },
  { n: 9, deity: 'Durga', deva: 'दुर्गा' },
  { n: 10, deity: 'Vishnu', deva: 'विष्णु' },
  { n: 11, deity: 'Ekadasha Rudra', deva: 'एकादश रुद्र' },
  { n: 12, deity: 'Surya', deva: 'सूर्य' },
  { n: 13, deity: 'Kamadeva', deva: 'कामदेव' },
  { n: 14, deity: 'Hanuman · Deva Mani', deva: 'देव मणि' },
  { n: 15, deity: 'Pashupatinath', deva: 'पशुपतिनाथ' },
  { n: 16, deity: 'Mahamrityunjaya', deva: 'महामृत्युंजय' },
];

// Finds a shop product for a given mukhi ("5 Mukhi …", "Five Mukhi …", "Panchmukhi …").
const WORDS = ['', 'ek', 'do', 'teen', 'char', 'panch', 'chhe', 'saat', 'aath', 'nau', 'das', 'gyarah', 'barah', 'terah', 'chaudah', 'pandrah', 'solah'];
export const mukhiProduct = (products, n) => products.find(p => {
  const name = p.name.toLowerCase();
  return !/\bmala\b/.test(name) && (new RegExp(`\\b${n}\\s*-?\\s*mukhi`).test(name) || new RegExp(`\\b${WORDS[n]}\\s*-?\\s*mukhi`).test(name));
});
