import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimer, formatClock, spokenClock } from '../js/timer.js';
import { toPlainText, fileNameFor } from '../js/exporter.js';
import { load, save, DEFAULT_SETTINGS } from '../js/store.js';

test('timer counts down, pauses and finishes with a fake clock', () => {
  let now = 0;
  const t = createTimer(60000, () => now);
  t.start();
  now = 20000;
  assert.equal(t.remainingMs(), 40000);
  t.pause();
  now = 50000;
  assert.equal(t.remainingMs(), 40000, 'paused time does not count');
  assert.ok(!t.isRunning());
  t.start();
  now = 90000;
  assert.ok(t.isDone());
  assert.equal(t.remainingMs(), 0);
  t.addMs(5 * 60000);
  assert.ok(!t.isDone());
  t.reset(10000);
  assert.equal(t.remainingMs(), 10000);
});

test('clock formats', () => {
  assert.equal(formatClock(25 * 60000), '25:00');
  assert.equal(formatClock(61000), '01:01');
  assert.equal(formatClock(500), '00:01');
  assert.equal(spokenClock(61000), '1 minute 1 second left');
  assert.equal(spokenClock(0), '0 seconds left');
});

test('plain-text export', () => {
  const txt = toPlainText({
    title: 'Essay', due: 'Friday',
    steps: [{ text: 'Read it', minutes: 5, done: true }, { text: 'Write it', minutes: 30, done: false }],
    notes: ['Goal: an essay'], deliverables: [{ label: 'About 500 words' }],
  });
  assert.match(txt, /\[x\] 1\. Read it \(about 5 min\)/);
  assert.match(txt, /\[ \] 2\. Write it \(about 30 min\)/);
  assert.match(txt, /1 of 2 steps done\. About 35 min in total\./);
  assert.match(txt, /- About 500 words/);
  assert.match(txt, /not AI/);
  assert.equal(fileNameFor('Essay 2: A Place!'), 'essay-2-a-place-steps.txt');
});

test('store survives bad data and blocked storage', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.deepEqual(load(storage).settings, DEFAULT_SETTINGS);
  assert.ok(save({ task: { title: 'x' }, settings: { ...DEFAULT_SETTINGS, dyslexia: true } }, storage));
  assert.equal(load(storage).settings.dyslexia, true);
  mem.set('stepwise.v1', '{broken');
  assert.equal(load(storage).task, null);
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(save({ task: null, settings: {} }, blocked), false);
  assert.equal(load(blocked).task, null);
});
