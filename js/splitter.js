// splitter.js: turns an assignment prompt into small, plain-language steps.
//
// This is a deterministic, rule-based splitter. It is NOT an AI model and
// does not send text anywhere. Same input, same output, every time.
//
// Rules, in order:
//   1. Split the prompt into lines. Lines that start with "1.", "a)", "-",
//      "*" or a bullet are list items; other lines are split into sentences
//      (common abbreviations like "e.g." and "Dr." are protected).
//   2. Each sentence is split again at ";", ", then", " then ", and at
//      " and " / ", " when the part after it starts with an action verb
//      and the part before it is already an action ("Read X and write Y").
//   3. Lead-ins are removed: "You will need to", "Students must", "Please",
//      "First,", "Next,", "Finally," and similar.
//   4. A clause that then starts with an action verb becomes a step.
//      Other clauses become "Things to remember" (nothing is thrown away),
//      except sentences that only state the due date.
//   5. "In this assignment, you will ..." sentences are the goal, not a
//      step: they go to "Things to remember" as "Goal: ...".
//   6. A few long words are swapped for plain ones (see PLAIN_WORDS).
//   7. StepWise adds a few helper steps and marks them as added:
//      "Read the whole prompt once" at the start, "Find N sources" if the
//      prompt asks for sources and no step mentions them, and a final
//      "Check every item in Things to remember" before submitting.
//   8. Each step gets a time estimate (estimate.js). A writing step longer
//      than 45 minutes is split into equal parts of about 250-300 words.

import { estimateStep, BIG_STEP_MINUTES, RATES } from './estimate.js';
import { findWords, findPageLength, findSources, findDueDate, findDeliverables } from './extract.js';

export const ACTION_VERBS = new Set([
  'read', 'skim', 'reread', 're-read', 'review', 'write', 'draft', 'compose', 'outline', 'plan',
  'research', 'find', 'search', 'look', 'gather', 'collect', 'locate', 'choose', 'pick',
  'select', 'decide', 'identify', 'list', 'describe', 'explain', 'discuss', 'analyze',
  'analyse', 'compare', 'contrast', 'evaluate', 'summarize', 'summarise', 'define', 'argue',
  'reflect', 'respond', 'reply', 'answer', 'solve', 'calculate', 'compute', 'complete',
  'create', 'design', 'build', 'make', 'draw', 'prepare', 'present', 'record', 'revise',
  'edit', 'proofread', 'cite', 'reference', 'format', 'include', 'use', 'submit', 'upload',
  'turn', 'hand', 'post', 'watch', 'listen', 'view', 'interview', 'test', 'run', 'measure',
  'observe', 'label', 'organize', 'organise', 'brainstorm', 'practice', 'practise', 'rehearse',
  'memorize', 'memorise', 'study', 'learn', 'take', 'check', 'attach', 'save', 'email', 'send',
  'meet', 'share', 'print', 'illustrate', 'provide', 'support', 'justify', 'propose',
  'conduct', 'apply', 'translate', 'annotate', 'sketch', 'code', 'implement', 'debug',
  'document', 'explore', 'investigate', 'examine', 'consider', 'state', 'show',
  'demonstrate', 'construct', 'develop', 'produce', 'introduce', 'highlight', 'quote',
  'paraphrase', 'give', 'add', 'insert', 'fill', 'sign', 'register', 'download', 'install',
  'open', 'visit', 'go', 'attend', 'survey', 'graph', 'prove', 'film', 'perform', 'speak',
  'improve', 'polish', 'fix', 'correct', 'do', 'work', 'note', 'map', 'conclude', 'ensure',
]);

// Long word -> plain word. Applied to step text only.
export const PLAIN_WORDS = [
  [/\butili[sz]e\b/gi, 'use'], [/\butili[sz]ing\b/gi, 'using'],
  [/\bdemonstrate\b/gi, 'show'], [/\bapproximately\b/gi, 'about'],
  [/\bsubsequently\b/gi, 'then'], [/\bcommence\b/gi, 'start'],
  [/\bin order to\b/gi, 'to'], [/\bprior to\b/gi, 'before'],
  [/\bregarding\b/gi, 'about'], [/\bsufficient\b/gi, 'enough'],
  [/\badditional\b/gi, 'more'], [/\bensure that\b/gi, 'make sure'],
  [/\bensure\b/gi, 'make sure'], [/\bnumerous\b/gi, 'many'],
  [/\bobtain\b/gi, 'get'], [/\bindicate\b/gi, 'show'],
  [/\bfacilitate\b/gi, 'help'], [/\bpertaining to\b/gi, 'about'],
  [/\bin accordance with\b/gi, 'following'], [/\bendeavou?r\b/gi, 'try'],
];

const ABBREVIATIONS = ['e.g.', 'i.e.', 'etc.', 'vs.', 'Dr.', 'Mr.', 'Mrs.', 'Ms.', 'Prof.', 'pp.', 'p.', 'No.', 'approx.', 'Fig.', 'ch.', 'a.m.', 'p.m.', 'U.S.', 'St.'];
const DOT = '\u0001';

const LEAD_INS = [
  /^(?:in|for) (?:this|the) (?:assignment|essay|project|task|lab|homework|paper|activity|unit|module|week)\b,?\s*/i,
  /^(?:first(?:ly)?|second(?:ly)?|third(?:ly)?|next|then|after that|afterwards?|finally|lastly|also|to (?:begin|start)|once (?:you are|you're) done|when (?:you are|you're) (?:done|finished)|now|and)\b,?\s*/i,
  /^(?:please|kindly)\s+/i,
  /^(?:you|students|each student|all students|we|i)\s+(?:will|should|must|shall|need to|have to|are (?:expected|required|asked|going) to|can|may|are to|'ll)\s+(?:also\s+)?(?:need to\s+|want to\s+|have to\s+)?/i,
  /^(?:you'll|we'll)\s+(?:need to\s+|want to\s+)?/i,
  /^(?:be sure to|make sure (?:to|that you|you)|remember to|don't forget to|do not forget to|try to|it is (?:important|required|expected) (?:that you|to))\s+/i,
  /^(?:your (?:task|job|goal) (?:is|will be) to)\s+/i,
  /^(?:i (?:want|would like) you to)\s+/i,
];
const GOAL_RE = /^(?:in|for) (?:this|the) (?:assignment|essay|project|task|lab|homework|paper|activity)\b/i;

function protect(text) {
  let t = text;
  for (const a of ABBREVIATIONS) t = t.split(a).join(a.replace(/\./g, DOT));
  t = t.replace(/(\d)\.(\d)/g, `$1${DOT}$2`);
  return t;
}
const unprotect = (t) => t.split(DOT).join('.');

export function stripLeadIns(text) {
  let t = text.trim();
  for (let pass = 0; pass < 4; pass++) {
    const before = t;
    for (const re of LEAD_INS) t = t.replace(re, '');
    t = t.trim();
    if (t === before) break;
  }
  return t;
}

export function startsWithAction(text) {
  const t = stripLeadIns(text).toLowerCase();
  const m = t.match(/^[a-z'-]+/);
  if (!m) return false;
  const w = m[0];
  if (!ACTION_VERBS.has(w)) return false;
  // "use of", "work on" are fine, but "list of", "note that", "map of" are nouns or asides
  if (/^(?:list|map|note|test|record|plan|draft|support|document|work|review|state|answer|study|show|reference|quote|code|graph)\s+(?:of|is|was|are|that|will|should|must)\b/.test(t)) return false;
  return true;
}

const LIST_RE = /^\s*(?:\d{1,2}[.)]|[a-zA-Z][.)]|[-*•◦▪‣+]|\(\d{1,2}\)|\([a-z]\)|step\s+\d+[:.)]?)\s+/i;

// Lines -> [{text, list:bool, leadIn:string}]
export function toUnits(prompt) {
  const lines = String(prompt).replace(/\r\n?/g, '\n').split('\n');
  const units = [];
  let lastNonList = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (LIST_RE.test(line)) {
      units.push({ text: line.replace(LIST_RE, '').trim(), list: true, leadIn: lastNonList });
      continue;
    }
    const sentences = protect(line)
      .split(/(?<=[.!?])\s+(?=["'“(]?[A-Z0-9])/)
      .map((s) => unprotect(s).trim())
      .filter(Boolean);
    for (const s of sentences) units.push({ text: s, list: false, leadIn: '' });
    lastNonList = line;
  }
  return units;
}

const SPLIT_RE = /;\s*|,\s*(?:and\s+then|then|and)\s+|,\s+|\s+(?:and\s+then|then|and)\s+/gi;

// Split one sentence into clauses where an action follows an action.
export function splitClauses(sentence) {
  const s = sentence.trim();
  const parts = [];
  let cut = 0;
  let m;
  SPLIT_RE.lastIndex = 0;
  while ((m = SPLIT_RE.exec(s)) !== null) {
    const left = s.slice(cut, m.index);
    const right = s.slice(m.index + m[0].length);
    const semicolon = m[0].trim().startsWith(';');
    const leftWords = stripLeadIns(left).split(/\s+/).filter(Boolean).length;
    if (startsWithAction(right) && (semicolon || (startsWithAction(left) && leftWords >= 2))) {
      parts.push(left);
      cut = m.index + m[0].length;
    }
  }
  parts.push(s.slice(cut));
  return parts.map((p) => p.trim()).filter(Boolean);
}

export function plainLanguage(text) {
  let t = stripLeadIns(text);
  for (const [re, rep] of PLAIN_WORDS) t = t.replace(re, rep);
  t = t.replace(/\s+/g, ' ').replace(/[\s.;:,]+$/, '').trim();
  t = t.replace(/^(?:also|then|and)\s+/i, '');
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

function isOnlyDueDate(text) {
  return /^(?:it is |this is |the (?:assignment|essay|paper|project|work) is )?(?:due|deadline)\b/i.test(text.trim());
}

const WRITING_PIECE_RE = /\b(?:essay|paper|report|draft|article|story|response|reflection|assignment|post|letter|review|summary|it)\b/i;
let idCounter = 0;
export function newId() {
  idCounter += 1;
  return `s${Date.now().toString(36)}${idCounter.toString(36)}`;
}

function makeStep(text, context, extra = {}) {
  const useWords = context.words && /^(?:draft|write|revise|edit|proofread|check|reread|polish|improve)\b/i.test(text)
    && WRITING_PIECE_RE.test(text) && !findWords(text);
  const est = estimateStep(text, { words: useWords ? context.words : 0 });
  return {
    id: newId(), text, minutes: est.minutes, reason: est.reason,
    category: est.category, rawMinutes: est.rawMinutes, done: false, auto: false, ...extra,
  };
}

// Big drafting steps become parts of ~250-300 words each.
function chunkWriting(step, words) {
  if (step.category !== 'write' || step.rawMinutes <= BIG_STEP_MINUTES || !words) return [step];
  const parts = Math.ceil(words / 300);
  const per = Math.round(words / parts);
  const minutes = Math.min(BIG_STEP_MINUTES, Math.ceil(per / RATES.writeWordsPerMinute / 5) * 5);
  const out = [];
  for (let i = 1; i <= parts; i++) {
    out.push({
      ...step, id: newId(),
      text: `${step.text}: part ${i} of ${parts} (about ${per} words)`,
      minutes,
      reason: `Split from one ${Math.round(step.rawMinutes)} min writing step: about ${per} words at roughly ${RATES.writeWordsPerMinute} words a minute.`,
    });
  }
  return out;
}

const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function splitPrompt(prompt) {
  const text = String(prompt || '');
  const words = findWords(text) || findPageLength(text) * 275;
  const context = { words };
  const due = findDueDate(text);
  const deliverables = findDeliverables(text);
  const sources = findSources(text);
  const notes = [];
  const steps = [];
  const seen = new Set();

  const pushStep = (clause) => {
    const t = plainLanguage(clause);
    if (!t || seen.has(norm(t))) return;
    seen.add(norm(t));
    const step = makeStep(t, context);
    const wordsForChunk = findWords(t) || (step.reason.startsWith('Writing about') ? words : 0);
    steps.push(...chunkWriting(step, wordsForChunk));
  };
  const pushNote = (clause) => {
    const t = clause.trim().replace(/\s+/g, ' ');
    if (t && !notes.includes(t) && !/:$/.test(t)) notes.push(t);
  };

  const units = toUnits(text);
  // A short first line with no action and no full stop is the title.
  let title = '';
  if (units.length > 1 && !units[0].list && units[0].text.length <= 80
    && !/[.!?]$/.test(units[0].text) && !startsWithAction(units[0].text)) {
    title = units.shift().text;
  }

  for (const unit of units) {
    if (unit.list) {
      if (startsWithAction(unit.text)) {
        splitClauses(unit.text).forEach((c) => (startsWithAction(c) ? pushStep(c) : pushNote(c)));
      } else if (/\b(?:include|contain|cover|have|need|address)s?\b[^:]*:\s*$/i.test(unit.leadIn)) {
        pushNote(`Include ${unit.text.replace(/^(?:include|includes)\s+/i, '')}`);
      } else {
        pushNote(unit.text);
      }
      continue;
    }
    if (GOAL_RE.test(unit.text)) {
      pushNote(`Goal: ${plainLanguage(unit.text)}.`.replace(/\.\.$/, '.'));
      continue;
    }
    if (isOnlyDueDate(unit.text)) continue;
    for (const clause of splitClauses(unit.text)) {
      if (startsWithAction(clause)) pushStep(clause);
      else if (!isOnlyDueDate(clause)) pushNote(clause);
    }
  }

  // Helper steps, clearly marked as added by StepWise.
  if (steps.length || notes.length) {
    steps.unshift(makeStep('Read the whole prompt once, start to finish, and highlight what you must hand in', context, { auto: true }));
    steps[0].minutes = 5;
    steps[0].reason = 'Added by StepWise. A short first step makes starting easier: 5 min.';
  }
  if (sources && !steps.some((s) => /\b(?:sources?|references?|citations?|research|articles?)\b/i.test(s.text))) {
    const firstWrite = steps.findIndex((s) => s.category === 'write');
    const step = makeStep(`Find ${sources} source${sources === 1 ? '' : 's'} you can use`, context, { auto: true });
    step.reason = `Added by StepWise because the prompt asks for sources. ${step.reason}`;
    steps.splice(firstWrite > 0 ? firstWrite : steps.length, 0, step);
  }
  if (steps.length > 1) {
    const check = makeStep('Check every item in "Things to remember"', context, { auto: true });
    check.minutes = 10;
    check.reason = 'Added by StepWise. A last check against the prompt: 10 min.';
    let submitAt = -1;
    steps.forEach((s, i) => { if (s.category === 'submit' && /\b(?:submit|upload|turn|hand)\b/i.test(s.text)) submitAt = i; });
    steps.splice(submitAt >= 0 ? submitAt : steps.length, 0, check);
  }

  return { title, steps, notes, due, deliverables };
}

export function totalMinutes(steps) {
  return steps.reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
}

export function formatMinutes(total) {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}
