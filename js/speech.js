// speech.js: read-aloud with the browser's built-in Web Speech API.
// Feature-detected: if the browser has no speech, the buttons are hidden
// and a note explains why. Speech runs on the device in most browsers;
// some browsers use an online voice, which the README mentions.

export const canSpeak = () => typeof window !== 'undefined'
  && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

export function speak(text, { rate = 1, onend } = {}) {
  if (!canSpeak() || !text) return false;
  window.speechSynthesis.cancel();
  const u = new window.SpeechSynthesisUtterance(text);
  u.rate = rate;
  u.lang = document.documentElement.lang || 'en';
  if (onend) { u.onend = onend; u.onerror = onend; }
  window.speechSynthesis.speak(u);
  return true;
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}
