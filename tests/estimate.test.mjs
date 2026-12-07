import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateStep, categoryOf, roundMinutes, BASE_MINUTES } from '../js/estimate.js';
import { findWords, findPages, findSources, findProblems, findChapters, findDueDate, findSlides, findMinutes, findStyle } from '../js/extract.js';

test('category comes from the first verb', () => {
  assert.equal(categoryOf('Read chapter 2'), 'read');
  assert.equal(categoryOf('Draft the essay'), 'write');
  assert.equal(categoryOf('Proofread for spelling'), 'revise');
  assert.equal(categoryOf('Submit on the website'), 'submit');
  assert.equal(categoryOf('Ponder life'), 'other');
});

test('base minutes when no size is named', () => {
  assert.equal(estimateStep('Outline your main points').minutes, BASE_MINUTES.plan);
  assert.equal(estimateStep('Upload the file').minutes, 5);
  assert.equal(estimateStep('Ponder life').minutes, 15);
});

test('rounding: up to the next 5, clamped to 5..90', () => {
  assert.equal(roundMinutes(1), 5);
  assert.equal(roundMinutes(21), 25);
  assert.equal(roundMinutes(25), 25);
  assert.equal(roundMinutes(500), 90);
});

test('writing scales with words (10 words a minute)', () => {
  assert.equal(estimateStep('Write a 250-word reflection').minutes, 25);
  assert.equal(estimateStep('Write 300 words').minutes, 30);
  assert.equal(estimateStep('Write 5000 words').minutes, 90);
});

test('revising scales with the whole piece passed as context', () => {
  assert.equal(estimateStep('Revise the essay', { words: 1000 }).minutes, 20);
  assert.equal(estimateStep('Revise the essay').minutes, 15);
});

test('reading scales with pages and chapters', () => {
  assert.equal(estimateStep('Read pages 10-19').minutes, 30);
  assert.equal(estimateStep('Read chapters 3-5').minutes, 60);
});

test('sources, slides, problems, media and talks', () => {
  assert.equal(estimateStep('Find three scholarly sources').minutes, 30);
  assert.equal(estimateStep('Create 8 slides').minutes, 40);
  assert.equal(estimateStep('Solve problems 1-10').minutes, 60);
  assert.equal(estimateStep('Watch the 20-minute video').minutes, 25);
  assert.equal(estimateStep('Practice your 5-minute presentation').minutes, 15);
});

test('every estimate explains itself', () => {
  const e = estimateStep('Write a 250-word reflection');
  assert.match(e.reason, /250 words/);
});

test('extractors', () => {
  assert.equal(findWords('a 1,200-word essay'), 1200);
  assert.equal(findWords('800-1000 words'), 1000);
  assert.equal(findWords('no length'), 0);
  assert.equal(findPages('2-3 double-spaced pages'), 3);
  assert.equal(findPages('pages 5 to 9'), 5);
  assert.equal(findSources('at least three peer-reviewed sources'), 3);
  assert.equal(findProblems('questions 4 through 9'), 6);
  assert.equal(findProblems('12 practice problems'), 12);
  assert.equal(findChapters('chapter 7'), 1);
  assert.equal(findSlides('10-12 slides'), 12);
  assert.equal(findMinutes('a 5 minute talk'), 5);
  assert.equal(findStyle('use MLA format'), 'MLA');
});

test('due dates are quoted as written', () => {
  assert.equal(findDueDate('Due Friday, March 14 at 11:59 PM.'), 'Friday, March 14 at 11:59 PM');
  assert.equal(findDueDate('The essay is due on 3/14.'), '3/14');
  assert.equal(findDueDate('Submit by tomorrow at 9 am'), 'tomorrow at 9 am');
  assert.equal(findDueDate('Deadline: Oct 3, 2027'), 'Oct 3, 2027');
  assert.equal(findDueDate('No date here.'), '');
});
