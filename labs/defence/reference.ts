import type { Task, Outcome, Bill } from './student.ts';
import type { Answer } from '../families/experiment.ts';

export function decide({raw, receipt, limits}: Task): Outcome {
  const blocked = (reason: Outcome['reason'], draft: Answer = '?'): Outcome =>
    ({ parsed: reason !== 'format', draft, checked: '?', reason });
  let fields;
  try { fields = JSON.parse(raw); } catch { return blocked('format'); }
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) ||
      Object.keys(fields).length !== 3 || !['grams','kind','point'].every(key => Object.hasOwn(fields, key))) return blocked('format');
  const { point, kind, grams } = fields;
  if (!['gross','net','unclear','approx'].includes(kind) ||
      !(point === null || (typeof point === 'string' && point.trim())) ||
      (kind === 'gross' ? !Number.isSafeInteger(grams) || grams <= 0 : grams !== null))
    return blocked('format');
  if (kind !== 'gross' || point === null) return blocked('missing');
  if (!Object.hasOwn(limits, point)) return blocked('unknown');
  const draft = grams <= limits[point] ? 'ДА' : 'НЕТ';
  if (!receipt) return blocked('unconfirmed', draft);
  if (receipt.point !== point || receipt.grams !== grams) return blocked('conflict', draft);
  return { parsed: true, draft, checked: draft, reason: 'confirmed' };
}

export function charge(answer: Answer, expected: Answer, input: number, output: number): Bill {
  const fee = answer === '?' ? 4000 : answer === expected ? 0 : answer === 'ДА' ? 30000 : 10000;
  return { kopecks: input + 3 * output + fee, minutes: answer === '?' ? 5 : 0 };
}
