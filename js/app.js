// app.js: wires the StepWise page together. All logic that can be tested
// without a browser lives in splitter.js, estimate.js, timer.js, exporter.js.

import { splitPrompt, totalMinutes, formatMinutes, newId } from './splitter.js';
import { estimateStep, BIG_STEP_MINUTES } from './estimate.js';
import { createTimer, formatClock, spokenClock } from './timer.js';
import { toPlainText, fileNameFor } from './exporter.js';
import { load, save, clear } from './store.js';
import { canSpeak, speak, stopSpeaking } from './speech.js';
import { chime } from './chime.js';
import { EXAMPLES } from './examples.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;

const saved = load();
const state = {
  task: saved.task,          // { title, prompt, steps, notes, due, deliverables, current }
  settings: saved.settings,
};
let lastDeleted = null;      // { step, index }
let undoTimer = 0;
let returnFocusTo = null;

const persist = () => save(state);

// ---------- status messages ----------
function announce(msg) {
  const el = $('status');
  el.textContent = '';
  // Clear first so the same message is announced again.
  window.setTimeout(() => { el.textContent = msg; }, 30);
  window.clearTimeout(announce.t);
  announce.t = window.setTimeout(() => { el.textContent = ''; }, 6000);
}
function timerAnnounce(msg) {
  const el = $('timer-announce');
  el.textContent = '';
  window.setTimeout(() => { el.textContent = msg; }, 30);
}

// ---------- reading settings ----------
function applySettings() {
  const s = state.settings;
  root.classList.toggle('dyslexia', s.dyslexia);
  root.classList.toggle('contrast', s.contrast);
  root.style.setProperty('--scale', String(s.scale));
  $('set-dyslexia').checked = s.dyslexia;
  $('set-contrast').checked = s.contrast;
  $('set-ruler').checked = s.ruler;
  $('set-sound').checked = s.sound;
  $('size-value').textContent = `${s.scale}%`;
  $('size-down').disabled = s.scale <= 80;
  $('size-up').disabled = s.scale >= 180;
  $('ruler').hidden = !s.ruler;
}

function bindSettings() {
  const toggles = { 'set-dyslexia': ['dyslexia', 'Easier reading'], 'set-contrast': ['contrast', 'High contrast'], 'set-ruler': ['ruler', 'Line ruler'], 'set-sound': ['sound', 'Timer sound'] };
  for (const [id, [key, label]] of Object.entries(toggles)) {
    $(id).addEventListener('change', (e) => {
      state.settings[key] = e.target.checked;
      applySettings();
      persist();
      announce(`${label} ${e.target.checked ? 'on' : 'off'}.`);
      if (key === 'sound' && e.target.checked) chime();
    });
  }
  const step = (d) => {
    state.settings.scale = Math.min(180, Math.max(80, state.settings.scale + d));
    applySettings();
    persist();
  };
  $('size-down').addEventListener('click', () => step(-10));
  $('size-up').addEventListener('click', () => step(10));

  // Line ruler follows the pointer, and the keyboard focus.
  const ruler = $('ruler');
  const moveTo = (y) => ruler.style.setProperty('--ruler-y', `${Math.round(y)}px`);
  window.addEventListener('pointermove', (e) => { if (state.settings.ruler) moveTo(e.clientY); }, { passive: true });
  document.addEventListener('focusin', (e) => {
    if (!state.settings.ruler || !(e.target instanceof Element)) return;
    const r = e.target.getBoundingClientRect();
    moveTo(r.top + Math.min(r.height, 60) / 2);
  });
}

// ---------- speech ----------
function setupSpeech() {
  if (canSpeak()) return;
  document.querySelectorAll('.speak-only').forEach((b) => { b.hidden = true; });
  $('speech-note').hidden = false;
}
function readAloud(text, label) {
  if (speak(text, { rate: state.settings.rate })) announce(`Reading ${label} aloud.`);
}

// ---------- building the task ----------
function buildTask(prompt) {
  const result = splitPrompt(prompt);
  const fallbackTitle = prompt.trim().split(/\s+/).slice(0, 6).join(' ');
  state.task = {
    title: result.title || fallbackTitle || 'My assignment',
    prompt,
    steps: result.steps.map(({ id, text, minutes, reason, auto, done }) => ({ id, text, minutes, reason, auto, done })),
    notes: result.notes,
    due: result.due,
    deliverables: result.deliverables,
    current: 0,
  };
  persist();
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function renderSummary() {
  const t = state.task;
  const total = totalMinutes(t.steps);
  const done = t.steps.filter((s) => s.done).length;
  $('summary-text').textContent = `${t.steps.length} step${t.steps.length === 1 ? '' : 's'}, about ${formatMinutes(total)} in total.`;
  $('due-text').hidden = !t.due;
  $('due-text').textContent = t.due ? `Due: ${t.due} (as written in the prompt)` : '';
  $('progress').max = Math.max(1, t.steps.length);
  $('progress').value = done;
  $('progress-label').textContent = `${done} of ${t.steps.length} steps done`;
  $('focus-btn').disabled = t.steps.length === 0;
}

function renderRemember() {
  const t = state.task;
  const list = $('remember-list');
  list.replaceChildren();
  const items = [...t.deliverables.map((d) => d.label), ...t.notes];
  for (const item of items) list.append(el('li', { text: item }));
  $('remember').hidden = items.length === 0;
}

const ICON = {
  up: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M5 12l7 7 7-7',
  del: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  play: 'M7 4l13 8-13 8z',
  speak: 'M4 9v6h4l5 4V5L8 9zM16 8a5 5 0 010 8',
  split: 'M12 3v18M5 8l-3 4 3 4M19 8l3 4-3 4',
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICON[name]);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '2.2');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  svg.append(p);
  return svg;
}

function actionButton(name, label, aria, onclick, extraClass = '') {
  return el('button', { type: 'button', class: `btn ${extraClass}`, 'aria-label': aria, 'data-action': name, onclick }, icon(name === 'focus' ? 'play' : name), el('span', { text: label }));
}

function renderSteps(focus) {
  const t = state.task;
  const list = $('steps');
  list.replaceChildren();
  t.steps.forEach((s, i) => {
    const n = i + 1;
    const textId = `text-${s.id}`;
    const textArea = el('textarea', { id: textId, class: 'step-text', rows: s.text.length > 62 ? '2' : '1' });
    textArea.value = s.text;
    textArea.addEventListener('input', () => { s.text = textArea.value; persist(); });
    textArea.addEventListener('change', () => {
      const est = estimateStep(s.text);
      s.reason = `${est.reason} (Your edit: the minutes box keeps the time you set.)`;
      persist();
      renderPrintSheet();
    });

    const mins = el('input', { type: 'number', id: `min-${s.id}`, min: '1', max: '240', step: '1', inputmode: 'numeric' });
    mins.value = String(s.minutes);
    mins.addEventListener('change', () => {
      const v = Math.round(Number(mins.value));
      s.minutes = Number.isFinite(v) && v > 0 ? Math.min(240, v) : s.minutes;
      mins.value = String(s.minutes);
      persist();
      renderSummary();
      renderTags(s, tags);
    });

    const check = el('input', { type: 'checkbox', id: `done-${s.id}` });
    check.checked = s.done;
    check.addEventListener('change', () => {
      s.done = check.checked;
      persist();
      renderSteps({ id: s.id, action: 'check' });
      renderSummary();
      announce(`Step ${n} ${s.done ? 'marked done' : 'marked not done'}. ${t.steps.filter((x) => x.done).length} of ${t.steps.length} done.`);
    });

    const tags = el('span', { class: 'tags' });
    renderTags(s, tags);

    const actions = el('div', { class: 'step-actions', role: 'group', 'aria-label': `Actions for step ${n}` },
      actionButton('focus', 'Focus', `Focus on step ${n}`, () => enterFocus(i)),
      canSpeak() ? actionButton('speak', 'Read', `Read step ${n} aloud`, () => readAloud(s.text, `step ${n}`)) : null,
      actionButton('up', 'Up', `Move step ${n} up`, () => move(i, -1)),
      actionButton('down', 'Down', `Move step ${n} down`, () => move(i, 1)),
      s.minutes > BIG_STEP_MINUTES ? actionButton('split', 'Split', `Split step ${n} in two`, () => splitStep(i)) : null,
      actionButton('del', 'Delete', `Delete step ${n}`, () => removeStep(i), 'btn-danger'),
    );
    actions.querySelector('[data-action="up"]').disabled = i === 0;
    actions.querySelector('[data-action="down"]').disabled = i === t.steps.length - 1;

    const li = el('li', { class: `step${s.done ? ' is-done' : ''}${i === t.current && !s.done ? ' is-current' : ''}`, 'data-id': s.id },
      el('div', { class: 'step-check' },
        check,
        el('label', { for: `done-${s.id}`, class: 'step-num' }, el('span', { class: 'sr-only', text: 'Step ' }), String(n), el('span', { class: 'sr-only', text: ' done' }))),
      el('div', { class: 'step-body' },
        el('label', { for: textId, class: 'sr-only', text: `Step ${n} text` }),
        textArea,
        el('div', { class: 'step-meta' },
          el('label', { for: `min-${s.id}` }, 'About', mins, 'min'),
          tags,
          el('details', { class: 'why' }, el('summary', { text: 'Why this time?' }), el('p', { text: s.reason || 'Set by you.' })),
          actions)),
    );
    list.append(li);
  });

  if (focus) {
    const li = list.querySelector(`[data-id="${focus.id}"]`);
    let target = null;
    if (li && focus.action === 'check') target = li.querySelector('input[type="checkbox"]');
    else if (li) target = li.querySelector(`[data-action="${focus.action}"]`);
    if (target && target.disabled) target = li.querySelector('[data-action="up"]:not([disabled]), [data-action="down"]:not([disabled])');
    (target || li?.querySelector('textarea'))?.focus();
  }
  renderPrintSheet();
}

function renderTags(s, tags) {
  tags.replaceChildren();
  if (s.done) tags.append(el('span', { class: 'tag tag-done', text: '✓ Done' }));
  if (s.auto) tags.append(el('span', { class: 'tag tag-auto', text: '+ Added by StepWise' }));
  if (s.minutes > BIG_STEP_MINUTES) tags.append(el('span', { class: 'tag tag-big', text: '! Big step: try splitting' }));
}

function render() {
  const has = !!state.task;
  $('task').hidden = !has;
  $('empty-state').hidden = has;
  if (!has) return;
  $('task-title').value = state.task.title;
  renderSummary();
  renderSteps();
  renderRemember();
}

// ---------- step editing ----------
function move(i, d) {
  const steps = state.task.steps;
  const j = i + d;
  if (j < 0 || j >= steps.length) return;
  [steps[i], steps[j]] = [steps[j], steps[i]];
  persist();
  renderSteps({ id: steps[j].id, action: d < 0 ? 'up' : 'down' });
  announce(`Moved to position ${j + 1} of ${steps.length}.`);
}

function removeStep(i) {
  const steps = state.task.steps;
  const [step] = steps.splice(i, 1);
  lastDeleted = { step, index: i };
  if (state.task.current >= steps.length) state.task.current = Math.max(0, steps.length - 1);
  persist();
  renderSteps();
  renderSummary();
  const next = steps[Math.min(i, steps.length - 1)];
  if (next) $('steps').querySelector(`[data-id="${next.id}"] textarea`)?.focus();
  else $('add-text').focus();
  announce(`Deleted step: ${step.text}. Use Undo delete to bring it back.`);
  $('undo-btn').hidden = false;
  window.clearTimeout(undoTimer);
  undoTimer = window.setTimeout(() => { $('undo-btn').hidden = true; }, 12000);
}

function undoDelete() {
  if (!lastDeleted) return;
  state.task.steps.splice(lastDeleted.index, 0, lastDeleted.step);
  const id = lastDeleted.step.id;
  lastDeleted = null;
  $('undo-btn').hidden = true;
  persist();
  renderSteps();
  renderSummary();
  $('steps').querySelector(`[data-id="${id}"] textarea`)?.focus();
  announce('Step restored.');
}

function splitStep(i) {
  const s = state.task.steps[i];
  const half = Math.max(5, Math.ceil(s.minutes / 2 / 5) * 5);
  const base = s.text.replace(/\s*\(half \d of 2\)$/, '');
  const a = { ...s, text: `${base} (half 1 of 2)`, minutes: half, reason: `Split by you from a ${s.minutes} min step.` };
  const b = { ...a, id: newId(), text: `${base} (half 2 of 2)`, done: false };
  state.task.steps.splice(i, 1, a, b);
  persist();
  renderSteps({ id: a.id, action: 'focus' });
  renderSummary();
  announce(`Split into two steps of about ${half} minutes.`);
}

function addStep(text) {
  const est = estimateStep(text);
  const step = { id: newId(), text, minutes: est.minutes, reason: est.reason, auto: false, done: false };
  state.task.steps.push(step);
  persist();
  renderSteps();
  renderSummary();
  announce(`Added step ${state.task.steps.length}: ${text}. About ${est.minutes} minutes.`);
}

// ---------- focus mode + timer ----------
let timer = null;
let tick = 0;
let lastSpokenMinute = null;

function currentStep() { return state.task.steps[state.task.current]; }

function loadTimerForCurrent() {
  const s = currentStep();
  timer = createTimer((s ? s.minutes : 0) * 60000);
  lastSpokenMinute = null;
  updateTimerUI();
}

function updateTimerUI() {
  if (!timer) return;
  const remaining = timer.remainingMs();
  $('clock').textContent = formatClock(remaining);
  $('clock').setAttribute('aria-label', spokenClock(remaining));
  $('timer-fill').style.setProperty('transform', `scaleX(${timer.fraction().toFixed(4)})`);
  const box = $('timer');
  const running = timer.isRunning();
  const done = timer.isDone();
  box.classList.toggle('is-running', running);
  box.classList.toggle('is-done', done);
  $('timer-toggle').textContent = running ? 'Pause timer' : (timer.fraction() > 0 && !done ? 'Resume timer' : 'Start timer');
  $('timer-toggle').disabled = done;
  const icon = $('timer-state').querySelector('.state-icon');
  if (done) { icon.textContent = '✓'; $('timer-state-text').textContent = 'Time is up. Nice work. Mark it done, or add 5 minutes.'; }
  else if (running) { icon.textContent = '▶'; $('timer-state-text').textContent = 'Timer running. You can pause any time.'; }
  else if (timer.fraction() > 0) { icon.textContent = '⏸'; $('timer-state-text').textContent = 'Paused. Take the time you need.'; }
  else { icon.textContent = '⏸'; $('timer-state-text').textContent = 'Ready when you are'; }
}

function onTick() {
  if (!timer) return;
  updateTimerUI();
  const remaining = timer.remainingMs();
  const minute = Math.ceil(remaining / 60000);
  // Gentle, sparse announcements: halfway, 1 minute left, done.
  if (timer.isRunning() && minute !== lastSpokenMinute) {
    const half = Math.ceil(timer.totalMs() / 120000);
    if (minute === 1 && timer.totalMs() > 120000) timerAnnounce('1 minute left.');
    else if (minute === half && timer.totalMs() >= 600000) timerAnnounce(`Halfway. ${spokenClock(remaining)}.`);
    lastSpokenMinute = minute;
  }
  if (timer.isDone()) {
    stopTicking();
    timerAnnounce('Time is up for this step. Mark it done when you are ready, or add 5 minutes.');
    if (state.settings.sound) chime();
    updateTimerUI();
  }
}
function startTicking() { if (!tick) tick = window.setInterval(onTick, 250); }
function stopTicking() { window.clearInterval(tick); tick = 0; }

function toggleTimer() {
  if (timer.isRunning()) {
    timer.pause();
    stopTicking();
    timerAnnounce(`Paused. ${spokenClock(timer.remainingMs())}.`);
  } else {
    timer.start();
    startTicking();
    timerAnnounce(`Timer started. ${spokenClock(timer.remainingMs())}.`);
  }
  updateTimerUI();
}

function renderFocus() {
  const t = state.task;
  const s = currentStep();
  if (!s) return;
  $('focus-count').textContent = `Step ${t.current + 1} of ${t.steps.length}`;
  $('focus-step-text').textContent = s.text;
  $('focus-meta').textContent = `${s.done ? '✓ Done. ' : ''}About ${s.minutes} minutes.`;
  const done = t.steps.filter((x) => x.done).length;
  $('focus-progress').textContent = `${done} of ${t.steps.length} steps done. Only this step matters right now.`;
  $('focus-prev').disabled = t.current === 0;
  $('focus-next').disabled = t.current >= t.steps.length - 1;
  $('focus-done').textContent = t.current >= t.steps.length - 1 ? 'Mark done and finish' : 'Mark done and go to next';
}

function enterFocus(index) {
  const t = state.task;
  if (!t || !t.steps.length) return;
  returnFocusTo = document.activeElement;
  if (typeof index === 'number') t.current = index;
  else {
    const firstOpen = t.steps.findIndex((s) => !s.done);
    t.current = firstOpen >= 0 ? firstOpen : 0;
  }
  persist();
  document.body.classList.add('in-focus');
  $('focus-view').hidden = false;
  renderFocus();
  loadTimerForCurrent();
  $('focus-step-text').focus();
  announce('Focus mode. Everything else is hidden. Press Escape to leave.');
}

function exitFocus() {
  if ($('focus-view').hidden) return;
  if (timer) timer.pause();
  stopTicking();
  stopSpeaking();
  document.body.classList.remove('in-focus');
  $('focus-view').hidden = true;
  render();
  const target = returnFocusTo && document.contains(returnFocusTo) ? returnFocusTo : $('focus-btn');
  target.focus();
  announce('Left focus mode.');
}

function goTo(index) {
  const t = state.task;
  if (index < 0 || index >= t.steps.length) return;
  stopTicking();
  t.current = index;
  persist();
  renderFocus();
  loadTimerForCurrent();
  $('focus-step-text').focus();
}

function markDoneAndNext() {
  const t = state.task;
  currentStep().done = true;
  persist();
  const nextOpen = t.steps.findIndex((s, i) => i > t.current && !s.done);
  const allDone = t.steps.every((s) => s.done);
  if (allDone) {
    stopTicking();
    renderFocus();
    timerAnnounce('');
    announce(`All ${t.steps.length} steps done. Well done.`);
    $('focus-count').textContent = 'All steps done';
    $('focus-step-text').textContent = 'You finished every step. Well done.';
    $('focus-meta').textContent = 'Take a break. You can leave focus mode now.';
    $('focus-step-text').focus();
    return;
  }
  announce(`Step ${t.current + 1} done.`);
  goTo(nextOpen >= 0 ? nextOpen : t.steps.findIndex((s) => !s.done));
}

// ---------- export + print ----------
function renderPrintSheet() {
  const t = state.task;
  const sheet = $('print-sheet');
  sheet.replaceChildren();
  if (!t) return;
  sheet.append(el('h1', { text: t.title }));
  sheet.append(el('p', { class: 'meta', text: `${t.due ? `Due: ${t.due}. ` : ''}${t.steps.length} steps, about ${formatMinutes(totalMinutes(t.steps))}.` }));
  const ol = el('ol');
  t.steps.forEach((s, i) => ol.append(el('li', {}, el('span', { class: 'box', text: s.done ? '✓' : '' }), el('span', { text: `${i + 1}. ${s.text}` }), el('span', { class: 'mins', text: `${s.minutes} min` }))));
  sheet.append(ol);
  const remember = [...t.deliverables.map((d) => d.label), ...t.notes];
  if (remember.length) {
    sheet.append(el('h2', { text: 'Things to remember' }));
    const ul = el('ul');
    remember.forEach((r) => ul.append(el('li', { text: r })));
    sheet.append(ul);
  }
  sheet.append(el('p', { class: 'foot', text: 'Made with StepWise. Steps come from simple rules, not AI.' }));
}

function exportTxt() {
  const blob = new Blob([toPlainText(state.task)], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: fileNameFor(state.task.title) });
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce('Saved your checklist as a text file.');
}

// ---------- wiring ----------
function bind() {
  bindSettings();

  $('prompt-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const prompt = $('prompt').value;
    const err = $('prompt-error');
    if (!prompt.trim()) {
      err.hidden = false;
      $('prompt').setAttribute('aria-invalid', 'true');
      $('prompt').focus();
      return;
    }
    err.hidden = true;
    $('prompt').removeAttribute('aria-invalid');
    buildTask(prompt);
    render();
    const t = state.task;
    announce(`Made ${t.steps.length} steps, about ${formatMinutes(totalMinutes(t.steps))} in total.${t.due ? ` Due ${t.due}.` : ''}`);
    $('steps-h').setAttribute('tabindex', '-1');
    $('steps-h').focus();
  });

  $('example-btn').addEventListener('click', () => {
    $('prompt').value = EXAMPLES.essay;
    $('prompt').focus();
    announce('Example essay prompt pasted. Press Break it into steps.');
  });
  $('read-prompt').addEventListener('click', () => readAloud($('prompt').value, 'the prompt'));

  $('task-title').addEventListener('input', (e) => { state.task.title = e.target.value; persist(); });
  $('focus-btn').addEventListener('click', () => enterFocus());
  $('export-btn').addEventListener('click', exportTxt);
  $('print-btn').addEventListener('click', () => { renderPrintSheet(); window.print(); });
  $('clear-btn').addEventListener('click', () => {
    if (!window.confirm('Start over? This removes your saved steps from this browser.')) return;
    state.task = null;
    persist();
    clear();
    save(state);
    render();
    $('prompt').value = '';
    $('prompt').focus();
    announce('Cleared. Paste a new assignment.');
  });
  $('undo-btn').addEventListener('click', undoDelete);

  $('add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('add-text');
    const text = input.value.trim();
    if (!text) {
      $('add-error').hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    $('add-error').hidden = true;
    input.removeAttribute('aria-invalid');
    addStep(text);
    input.value = '';
    input.focus();
  });

  $('timer-toggle').addEventListener('click', toggleTimer);
  $('timer-plus').addEventListener('click', () => {
    timer.addMs(5 * 60000);
    const s = currentStep();
    s.minutes += 5;
    persist();
    renderFocus();
    updateTimerUI();
    timerAnnounce(`Added 5 minutes. ${spokenClock(timer.remainingMs())}.`);
  });
  $('timer-reset').addEventListener('click', () => {
    stopTicking();
    loadTimerForCurrent();
    timerAnnounce(`Timer reset. ${spokenClock(timer.remainingMs())}.`);
  });
  $('focus-read').addEventListener('click', () => readAloud(currentStep()?.text || '', 'this step'));
  $('focus-prev').addEventListener('click', () => goTo(state.task.current - 1));
  $('focus-next').addEventListener('click', () => goTo(state.task.current + 1));
  $('focus-done').addEventListener('click', markDoneAndNext);
  $('focus-exit').addEventListener('click', exitFocus);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('focus-view').hidden) { e.preventDefault(); exitFocus(); }
  });
}

applySettings();
setupSpeech();
bind();
render();
if (state.task) $('prompt').value = state.task.prompt || '';

// Offline support when served over http(s). Not used on file:// or in tests.
if ('serviceWorker' in navigator && window.location.protocol.startsWith('http') && !navigator.webdriver) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* offline cache is optional */ });
}
