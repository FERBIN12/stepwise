// extract.js: finds numbers that matter in assignment text (word counts,
// pages, sources, slides, problems, chapters, minutes, citation style and
// due dates). Pure functions, no DOM, so they are unit tested in Node.

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
};
const NUM = '(\\d[\\d,]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)';
const DASH = '(?:-|\\u2013|\\u2014|to|through)';

export function toNumber(raw) {
  if (raw == null) return NaN;
  const s = String(raw).toLowerCase().replace(/,/g, '');
  if (s in NUMBER_WORDS) return NUMBER_WORDS[s];
  return Number.parseInt(s, 10);
}

function rangeMax(a, b) {
  const x = toNumber(a);
  const y = b == null ? NaN : toNumber(b);
  return Number.isFinite(y) && y >= x ? y : x;
}

// "1,200 words", "800-1000 words", "a 1200-word essay" -> upper bound in words.
export function findWords(text) {
  const re = new RegExp(`${NUM}(?:\\s*${DASH}\\s*${NUM})?[\\s-]*words?\\b`, 'i');
  const m = re.exec(text);
  return m ? rangeMax(m[1], m[2]) : 0;
}

// "3 pages", "2-3 double-spaced pages" -> pages. "pages 10-25" -> 16 pages to read.
export function findPageLength(text) {
  const m = new RegExp(`${NUM}(?:\\s*${DASH}\\s*${NUM})?[\\s-]*(?:(?:double|single)[\\s-]spaced\\s+)?pages?\\b`, 'i').exec(text);
  return m ? rangeMax(m[1], m[2]) : 0;
}

export function findPages(text) {
  const n = findPageLength(text);
  if (n) return n;
  const m = new RegExp(`\\b(?:pages?|pp\\.?)\\s*(\\d+)\\s*${DASH}\\s*(\\d+)`, 'i').exec(text);
  if (m) return Math.max(1, toNumber(m[2]) - toNumber(m[1]) + 1);
  return 0;
}

// "at least 3 credible sources", "three peer-reviewed references".
export function findSources(text) {
  const re = new RegExp(`${NUM}\\s+(?:[a-z-]+\\s+){0,2}?(?:sources?|references?|citations?|scholarly articles?|articles?|quotes?|quotations?)\\b`, 'i');
  const m = re.exec(text);
  return m ? toNumber(m[1]) : 0;
}

export function findSlides(text) {
  const m = new RegExp(`${NUM}(?:\\s*${DASH}\\s*${NUM})?[\\s-]*slides?\\b`, 'i').exec(text);
  return m ? rangeMax(m[1], m[2]) : 0;
}

// "10 problems", "questions 1-10", "exercises 4 through 9".
export function findProblems(text) {
  let m = new RegExp(`\\b(?:questions?|problems?|exercises?)\\s+(\\d+)\\s*${DASH}\\s*(\\d+)`, 'i').exec(text);
  if (m) return Math.max(1, toNumber(m[2]) - toNumber(m[1]) + 1);
  m = new RegExp(`${NUM}\\s+(?:[a-z-]+\\s+)?(?:questions?|problems?|exercises?)\\b`, 'i').exec(text);
  return m ? toNumber(m[1]) : 0;
}

// "chapters 3-5" -> 3, "chapter 2" -> 1, "two chapters" -> 2.
export function findChapters(text) {
  let m = new RegExp(`\\bchapters?\\s+(\\d+)\\s*(?:${DASH}|and)\\s*(\\d+)`, 'i').exec(text);
  if (m) return Math.max(1, toNumber(m[2]) - toNumber(m[1]) + 1);
  m = new RegExp(`${NUM}\\s+chapters\\b`, 'i').exec(text);
  if (m) return toNumber(m[1]);
  return /\bchapter\s+\d+/i.test(text) ? 1 : 0;
}

// "a 5-minute presentation", "watch the 20 minute video".
export function findMinutes(text) {
  const m = new RegExp(`${NUM}[\\s-]*(?:minutes?|mins?)\\b`, 'i').exec(text);
  return m ? toNumber(m[1]) : 0;
}

export function findStyle(text) {
  const m = /\b(APA|MLA|Chicago|Harvard|IEEE)\b/.exec(text);
  return m ? m[1] : '';
}

const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DAYS = '(?:mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(?:day)?';
const TIME = '(?:\\s*(?:at|by|before)?\\s*\\d{1,2}(?::\\d{2})?\\s*(?:am|pm|a\\.m\\.|p\\.m\\.)|\\s*(?:at|by)\\s+(?:noon|midnight))?';
const DATE = `(?:(?:${DAYS}),?\\s+)?(?:(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?)${TIME}|${DAYS}${TIME}|tomorrow${TIME}|tonight|next week|end of (?:the )?(?:day|week|class)`;

// Returns the due date exactly as written ("Friday, March 14 at 11:59 PM").
// StepWise does not guess the year or time zone; it only quotes the prompt.
export function findDueDate(text) {
  const re = new RegExp(`\\b(?:due|deadline|submit(?:ted)?|upload(?:ed)?|post(?:ed)?|turn(?:ed)? in|hand(?:ed)? in)\\b[^.\\n]{0,40}?\\b(?:on|by|before|is|:)?\\s*(${DATE})`, 'i');
  const m = re.exec(text);
  if (!m) return '';
  return m[1].replace(/\s+/g, ' ').trim().replace(/[.,;]$/, '');
}

// One summary of the whole prompt, used for "Things to remember".
export function findDeliverables(text) {
  const out = [];
  const words = findWords(text);
  if (words) out.push({ kind: 'words', value: words, label: `About ${words.toLocaleString('en-US')} words` });
  const pages = findPageLength(text);
  if (pages && !words) out.push({ kind: 'pages', value: pages, label: `${pages} page${pages === 1 ? '' : 's'}` });
  const sources = findSources(text);
  if (sources) out.push({ kind: 'sources', value: sources, label: `Use ${sources} source${sources === 1 ? '' : 's'}` });
  const slides = findSlides(text);
  if (slides) out.push({ kind: 'slides', value: slides, label: `${slides} slides` });
  const style = findStyle(text);
  if (style) out.push({ kind: 'style', value: style, label: `${style} citation style` });
  return out;
}
