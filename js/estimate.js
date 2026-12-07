// estimate.js: a simple, documented time heuristic for one step.
//
// How it works (also explained in README.md and in the app under
// "Why this estimate?"):
//   1. Look at the first verb of the step and pick a category.
//   2. Start from that category's base minutes.
//   3. If the step names a size (words, pages, sources, slides, problems,
//      chapters, minutes of video), scale by a per-unit rate instead.
//   4. Round up to the next 5 minutes, never below 5 or above 90.
// These are rough starting points for planning, not promises. Every
// estimate is editable in the app.

import {
  findWords, findPages, findSources, findSlides, findProblems,
  findChapters, findMinutes,
} from './extract.js';

export const MIN_MINUTES = 5;
export const MAX_MINUTES = 90;
export const BIG_STEP_MINUTES = 45;

// verb -> category
const CATEGORY_VERBS = {
  read: ['read', 'skim', 'reread', 're-read', 'review'],
  research: ['research', 'find', 'search', 'look', 'gather', 'collect', 'locate', 'investigate', 'explore', 'interview', 'visit', 'observe', 'attend', 'go', 'survey'],
  plan: ['outline', 'plan', 'brainstorm', 'choose', 'pick', 'select', 'decide', 'list', 'identify', 'define', 'map', 'sketch', 'note', 'take'],
  write: ['write', 'draft', 'compose', 'summarize', 'summarise', 'describe', 'explain', 'discuss', 'argue', 'respond', 'reply', 'answer', 'reflect', 'introduce', 'conclude', 'analyze', 'analyse', 'compare', 'contrast', 'evaluate', 'justify', 'propose', 'paraphrase', 'annotate', 'translate', 'document', 'post'],
  revise: ['revise', 'edit', 'proofread', 'check', 'reread', 'improve', 'polish', 'fix', 'correct'],
  cite: ['cite', 'reference', 'format', 'use', 'include', 'add', 'label', 'attach', 'insert', 'quote'],
  submit: ['submit', 'upload', 'turn', 'hand', 'send', 'email', 'print', 'save', 'share', 'sign', 'register', 'download', 'install', 'open'],
  create: ['create', 'design', 'build', 'make', 'draw', 'code', 'implement', 'prepare', 'construct', 'develop', 'produce', 'record', 'film', 'illustrate', 'debug', 'test', 'run'],
  present: ['present', 'practice', 'practise', 'rehearse', 'perform', 'speak', 'meet'],
  solve: ['solve', 'calculate', 'compute', 'complete', 'work', 'do', 'fill', 'measure', 'graph', 'prove'],
  watch: ['watch', 'listen', 'view'],
  study: ['study', 'memorize', 'memorise', 'learn', 'practice'],
};

// Base minutes when the step names no size.
export const BASE_MINUTES = {
  read: 15, research: 20, plan: 10, write: 20, revise: 15, cite: 10,
  submit: 5, create: 30, present: 15, solve: 20, watch: 15, study: 20, other: 15,
};

// Per-unit rates (minutes), applied when a size is named in the step.
export const RATES = {
  writeWordsPerMinute: 10,  // drafting incl. thinking: 250 words ~ 25 min
  reviseWordsPerMinute: 50, // reading back and fixing: 1,000 words ~ 20 min
  readMinutesPerPage: 3,
  readMinutesPerChapter: 20,
  findMinutesPerSource: 10,
  createMinutesPerSlide: 5,
  solveMinutesPerProblem: 6,
  watchMultiplier: 1.25,    // pausing and taking notes
  presentMultiplier: 3,     // rehearse about three times
};

const VERB_TO_CATEGORY = new Map();
for (const [cat, verbs] of Object.entries(CATEGORY_VERBS)) {
  for (const v of verbs) if (!VERB_TO_CATEGORY.has(v)) VERB_TO_CATEGORY.set(v, cat);
}

export function categoryOf(stepText) {
  const first = String(stepText).trim().toLowerCase().match(/^[a-z'-]+/);
  if (!first) return 'other';
  return VERB_TO_CATEGORY.get(first[0]) || 'other';
}

export function roundMinutes(m) {
  const r = Math.ceil(m / 5) * 5;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, r));
}

// context.words: whole-assignment word count, used for drafting/revising
// steps that refer to the main piece of writing but do not repeat the number.
export function estimateStep(stepText, context = {}) {
  const text = String(stepText);
  const category = categoryOf(text);
  let raw = BASE_MINUTES[category];
  let reason = `"${category === 'other' ? 'general' : category}" step: starts at ${raw} min.`;

  const words = findWords(text) || (context.words || 0);
  const pages = findPages(text);
  const sources = findSources(text);
  const slides = findSlides(text);
  const problems = findProblems(text);
  const chapters = findChapters(text);
  const minutes = findMinutes(text);

  if (category === 'write' && words) {
    raw = words / RATES.writeWordsPerMinute;
    reason = `Writing about ${words} words at roughly ${RATES.writeWordsPerMinute} words a minute.`;
  } else if (category === 'revise' && words) {
    raw = Math.max(10, words / RATES.reviseWordsPerMinute);
    reason = `Checking about ${words} words at roughly ${RATES.reviseWordsPerMinute} words a minute.`;
  } else if (category === 'read' && pages) {
    raw = pages * RATES.readMinutesPerPage;
    reason = `${pages} page(s) at about ${RATES.readMinutesPerPage} min a page.`;
  } else if (category === 'read' && chapters) {
    raw = chapters * RATES.readMinutesPerChapter;
    reason = `${chapters} chapter(s) at about ${RATES.readMinutesPerChapter} min each.`;
  } else if ((category === 'research' || category === 'cite') && sources) {
    raw = sources * RATES.findMinutesPerSource;
    reason = `${sources} source(s) at about ${RATES.findMinutesPerSource} min each.`;
  } else if (slides && (category === 'create' || category === 'other')) {
    raw = slides * RATES.createMinutesPerSlide;
    reason = `${slides} slide(s) at about ${RATES.createMinutesPerSlide} min each.`;
  } else if (problems && (category === 'solve' || category === 'write' || category === 'other')) {
    raw = problems * RATES.solveMinutesPerProblem;
    reason = `${problems} question(s) at about ${RATES.solveMinutesPerProblem} min each.`;
  } else if (category === 'watch' && minutes) {
    raw = minutes * RATES.watchMultiplier;
    reason = `${minutes} min of media, plus time to pause and take notes.`;
  } else if (category === 'present' && minutes) {
    raw = minutes * RATES.presentMultiplier;
    reason = `A ${minutes} min talk, rehearsed about ${RATES.presentMultiplier} times.`;
  }

  const rounded = roundMinutes(raw);
  if (rounded !== raw) reason += ` Rounded to ${rounded} min (5 to ${MAX_MINUTES} min range).`;
  return { minutes: rounded, category, reason, rawMinutes: raw };
}
