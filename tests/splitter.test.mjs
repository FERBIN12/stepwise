import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  splitPrompt, splitClauses, stripLeadIns, startsWithAction, plainLanguage, toUnits,
  totalMinutes, formatMinutes,
} from '../js/splitter.js';
import { EXAMPLES } from '../js/examples.js';

const texts = (r) => r.steps.map((s) => s.text);

test('empty prompt gives no steps', () => {
  const r = splitPrompt('   ');
  assert.equal(r.steps.length, 0);
  assert.equal(r.notes.length, 0);
});

test('same input always gives the same steps (deterministic)', () => {
  const a = splitPrompt(EXAMPLES.essay);
  const b = splitPrompt(EXAMPLES.essay);
  assert.deepEqual(texts(a), texts(b));
  assert.deepEqual(a.steps.map((s) => s.minutes), b.steps.map((s) => s.minutes));
});

test('lead-ins are removed', () => {
  assert.equal(stripLeadIns('You will need to read chapter 2'), 'read chapter 2');
  assert.equal(stripLeadIns('First, students should write a draft'), 'write a draft');
  assert.equal(stripLeadIns('Please make sure to cite your sources'), 'cite your sources');
  assert.equal(stripLeadIns('Finally, be sure to proofread'), 'proofread');
});

test('imperative verb detection', () => {
  assert.ok(startsWithAction('Read the article'));
  assert.ok(startsWithAction('You should summarize it'));
  assert.ok(!startsWithAction('This essay is worth 20% of your grade'));
  assert.ok(!startsWithAction('List of terms is on page 4'));
});

test('"and" splits two actions but keeps "compare and contrast" together', () => {
  assert.deepEqual(splitClauses('Read chapter 3 and write a summary'), ['Read chapter 3', 'write a summary']);
  assert.deepEqual(splitClauses('Compare and contrast the two poems'), ['Compare and contrast the two poems']);
  assert.deepEqual(splitClauses('Find and cite 3 sources'), ['Find and cite 3 sources']);
});

test('"then", commas and semicolons split actions', () => {
  assert.deepEqual(splitClauses('Draft the essay, then revise it'), ['Draft the essay', 'revise it']);
  assert.deepEqual(splitClauses('Read the article, take notes, and write a reply'), ['Read the article', 'take notes', 'write a reply']);
  assert.deepEqual(splitClauses('Watch the video; answer the quiz'), ['Watch the video', 'answer the quiz']);
  assert.deepEqual(splitClauses('Write about your family, friends and school'), ['Write about your family, friends and school']);
});

test('numbered and bulleted lines become separate units', () => {
  const units = toUnits('Do this:\n1. Read pages 1-5\n2) Answer questions 1-3\n- Upload it\n• Share it');
  assert.deepEqual(units.filter((u) => u.list).map((u) => u.text), ['Read pages 1-5', 'Answer questions 1-3', 'Upload it', 'Share it']);
});

test('sentence split protects abbreviations and decimals', () => {
  const units = toUnits('Read the notes, e.g. the slides from Dr. Lee. Measure 2.5 cm lines.');
  assert.deepEqual(units.map((u) => u.text), ['Read the notes, e.g. the slides from Dr. Lee.', 'Measure 2.5 cm lines.']);
});

test('plain language swaps and tidy capitals', () => {
  assert.equal(plainLanguage('you will utilize approximately 3 sources in order to support it.'), 'Use about 3 sources to support it');
});

test('essay example: title, goal, due date, deliverables, helper steps', () => {
  const r = splitPrompt(EXAMPLES.essay);
  assert.equal(r.title, 'Essay 2: A Place in Our Community');
  assert.equal(r.due, 'Friday, March 14 at 11:59 PM');
  assert.deepEqual(r.deliverables.map((d) => d.kind), ['words', 'sources', 'style']);
  assert.ok(r.notes.some((n) => n.startsWith('Goal: Write a 1,200-word')));
  assert.ok(r.notes.includes('Include an introduction with a clear thesis'));
  const t = texts(r);
  assert.ok(r.steps[0].auto, 'first step is the added "read the prompt" step');
  assert.ok(t.includes('Visit the space'));
  assert.ok(t.includes('Find at least 3 credible sources'));
  assert.ok(t.includes('Write a thesis statement'));
  assert.ok(t.includes('Outline your main points'));
  assert.ok(t.includes('Proofread for spelling'));
  // the 1,200 word draft is cut into parts of about 300 words
  const parts = t.filter((x) => x.startsWith('Draft the essay: part'));
  assert.equal(parts.length, 4);
  // check step sits right before submit
  const submit = t.findIndex((x) => x.startsWith('Submit your essay'));
  assert.equal(submit, t.length - 1);
  assert.match(t[submit - 1], /^Check every item/);
  assert.ok(r.steps[submit - 1].auto);
});

test('no step is longer than 90 minutes and every step has a reason', () => {
  for (const ex of Object.values(EXAMPLES)) {
    for (const s of splitPrompt(ex).steps) {
      assert.ok(s.minutes >= 5 && s.minutes <= 90, `${s.text}: ${s.minutes}`);
      assert.ok(s.reason.length > 10);
    }
  }
});

test('lab example: numbered list, ranges and due date via "upload ... by"', () => {
  const r = splitPrompt(EXAMPLES.lab);
  const t = texts(r);
  assert.equal(r.title, 'Lab 4: Pendulum timing');
  assert.equal(r.due, 'Monday, April 7');
  assert.ok(t.includes('Read pages 42-51 of the lab manual'));
  assert.equal(r.steps.find((s) => s.text.startsWith('Read pages')).minutes, 30);
  assert.equal(r.steps.find((s) => s.text.startsWith('Answer questions')).minutes, 40);
  assert.ok(t.includes('Record your results in a table'));
  assert.deepEqual(r.deliverables, [], 'reading pages are not a length requirement');
});

test('adds a "find sources" step when sources are asked for but never mentioned as a step', () => {
  const r = splitPrompt('Write a 400-word response to the reading. Your response must use two sources.');
  const t = texts(r);
  const find = t.indexOf('Find 2 sources you can use');
  assert.ok(find > 0);
  assert.ok(find < t.findIndex((x) => x.startsWith('Write a 400-word')));
});

test('non-action sentences become notes, not lost', () => {
  const r = splitPrompt('This project is worth 20% of your grade. Read chapter 4.');
  assert.ok(r.notes.includes('This project is worth 20% of your grade.'));
  assert.ok(texts(r).includes('Read chapter 4'));
});

test('duplicate steps are removed', () => {
  const r = splitPrompt('Read chapter 1. Read chapter 1.');
  assert.equal(texts(r).filter((x) => x === 'Read chapter 1').length, 1);
});

test('totals and formatting', () => {
  assert.equal(totalMinutes([{ minutes: 25 }, { minutes: 40 }]), 65);
  assert.equal(formatMinutes(65), '1 h 5 min');
  assert.equal(formatMinutes(120), '2 h');
  assert.equal(formatMinutes(15), '15 min');
});
