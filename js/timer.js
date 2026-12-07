// timer.js: a pausable countdown with an injectable clock, so it can be
// tested without waiting. The UI polls remainingMs() a few times a second.

export function createTimer(durationMs, now = () => Date.now()) {
  let total = Math.max(0, durationMs);
  let elapsedBefore = 0; // ms elapsed in earlier runs
  let startedAt = null;  // clock time of the current run, or null if paused

  const elapsed = () => elapsedBefore + (startedAt === null ? 0 : now() - startedAt);

  return {
    start() { if (startedAt === null && elapsed() < total) startedAt = now(); },
    pause() { if (startedAt !== null) { elapsedBefore += now() - startedAt; startedAt = null; } },
    reset(newDurationMs = total) { total = Math.max(0, newDurationMs); elapsedBefore = 0; startedAt = null; },
    addMs(ms) { total = Math.max(0, total + ms); },
    isRunning() { return startedAt !== null && elapsed() < total; },
    isDone() { return total > 0 && elapsed() >= total; },
    remainingMs() { return Math.max(0, total - elapsed()); },
    totalMs() { return total; },
    fraction() { return total ? Math.min(1, elapsed() / total) : 0; },
  };
}

export function formatClock(ms) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// Spoken form for screen readers: "12 minutes 5 seconds left".
export function spokenClock(ms) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  const parts = [];
  if (m) parts.push(`${m} minute${m === 1 ? '' : 's'}`);
  if (r || !m) parts.push(`${r} second${r === 1 ? '' : 's'}`);
  return `${parts.join(' ')} left`;
}
