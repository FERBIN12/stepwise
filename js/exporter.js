// exporter.js: plain-text checklist for download or copying.
import { totalMinutes, formatMinutes } from './splitter.js';

export function toPlainText(task) {
  const steps = task.steps || [];
  const lines = [];
  lines.push(task.title ? `${task.title}` : 'My steps');
  lines.push('='.repeat(Math.min(60, (task.title || 'My steps').length)));
  if (task.due) lines.push(`Due (as written in the prompt): ${task.due}`);
  const done = steps.filter((s) => s.done).length;
  lines.push(`${done} of ${steps.length} steps done. About ${formatMinutes(totalMinutes(steps))} in total.`);
  lines.push('');
  steps.forEach((s, i) => {
    lines.push(`[${s.done ? 'x' : ' '}] ${i + 1}. ${s.text} (about ${s.minutes} min)`);
  });
  const remember = [...(task.deliverables || []).map((d) => d.label), ...(task.notes || [])];
  if (remember.length) {
    lines.push('', 'Things to remember', '------------------');
    remember.forEach((r) => lines.push(`- ${r}`));
  }
  lines.push('', 'Made with StepWise. Steps come from simple rules, not AI: check them against your prompt.');
  return lines.join('\n') + '\n';
}

export function fileNameFor(title) {
  const slug = String(title || 'my-steps').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return `${slug || 'my-steps'}-steps.txt`;
}
