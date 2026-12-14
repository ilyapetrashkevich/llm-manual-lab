import { readFileSync } from 'node:fs';
import { ids, questions, type Id } from './questions.ts';
import { key } from './key.ts';

export function blank() {
  return ids.filter(id => id.startsWith('t')).map(id => ({
    id, text: questions[id], point: '', kind: '', grams: '', decision: '', quote: '', reviewer: '',
  }));
}

export function mark(data: unknown) {
  if (!Array.isArray(data) || data.length !== blank().length) throw Error('Нужны все 16 дел из бланка');
  const seen = new Set<Id>();
  const rows = data.map(row => {
    const id = row?.id as Id;
    if (!ids.includes(id) || !id.startsWith('t') || seen.has(id) || row.text !== questions[id])
      throw Error('Изменён текст, повтор или посторонний номер дела ' + id);
    seen.add(id);
    const [point, kind, grams, decision, reason] = key[id];
    const fields = { point, kind, grams, decision };
    const errors = Object.entries(fields).filter(([name,value]) => row[name] !== value).map(([k]) => k);
    const quoteOk = typeof row.quote === 'string' && row.quote.trim().length >= 2 &&
      questions[id].includes(row.quote);
    if (!quoteOk) errors.push('quote');
    return { id, errors, reviewQuote: quoteOk ? row.quote : null, reason: errors.length ? reason : '' };
  });
  return { matched: rows.filter(r => !r.errors.length).length, rows,
    note: 'Проверены поля и буквальное вхождение цитаты. Объяснение, полноту цитаты и решение о выпуске оцените отдельно.' };
}
if (import.meta.main) {
  const name = process.argv[2];
  if (name) console.log(JSON.stringify(mark(JSON.parse(readFileSync(name, 'utf8'))), null, 2));
  else console.log(JSON.stringify(blank(), null, 2));
}
