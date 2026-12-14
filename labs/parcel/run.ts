import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { rule, type Answer } from '../families/experiment.ts';
import { ids, points, prompts, type Id } from './questions.ts';
import { key, kinds, limits, type Kind, type Fields } from './key.ts';
import { form } from './form.ts';
import { blank } from './sheet.ts';

export type Route = 'form' | 'fields' | 'direct';
export type Observation = { id: string; text: string; input: number; output: number };
export type Snapshot = {
  model: string; date: string; digest: string; version: string;
  options: Record<string, number>; format?: 'json'; promptsHash: string; rows: Observation[];
};
export const options = { temperature: 0, seed: 17, num_ctx: 4096, num_predict: 256 };
export const promptsHash = () => createHash('sha256').update(JSON.stringify(prompts())).digest('hex');
type Result = { kind: Kind; decision: Answer; fields?: Fields };

export function decide(id: Id, f: Fields): Answer {
  if (f.kind !== 'gross' || f.point === null || f.grams === null) return '?';
  return rule({ point: f.point, grams: f.grams }, points(id));
}

export function syntax(text: string): boolean {
  try { JSON.parse(text); return true; } catch { return false; }
}

export function decode(id: Id, route: Route, text: string): Result | null {
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { kind, point, grams, decision } = body;
  if (!kinds.includes(kind)) return null;
  if (route === 'direct') {
    if (Object.keys(body).length !== 2 || !['ДА','НЕТ','?'].includes(decision)) return null;
    // Сохраняем противоречие между видом массы и выбором как ошибку прямого пути.
    return { kind, decision };
  }
  if (Object.keys(body).length !== 3 ||
      (point !== null && (typeof point !== 'string' || !point.trim())) ||
      (kind === 'gross' ? !Number.isSafeInteger(grams) || grams <= 0 : grams !== null)) return null;
  const fields = { kind, point, grams };
  return { kind, fields, decision: decide(id, fields) };
}

export function validate(data: Snapshot) {
  if (data.promptsHash !== promptsHash()) throw Error('Не совпали запросы');
  const expected = new Set(prompts().map(p => p.id));
  for (const row of data.rows) {
    if (!expected.delete(row.id) || typeof row.text !== 'string' ||
        ![row.input, row.output].every(n => Number.isSafeInteger(n) && n >= 0))
      throw Error('Повтор, неверные данные или чужая строка ' + row.id);
  }
  if (expected.size) throw Error('Нет строки ' + [...expected][0]);
}

export function audit(data: Snapshot, route: Route, part: 'd' | 't', guard = false) {
  validate(data);
  const rows = ids.filter(id => id.startsWith(part)).map(id => {
    const raw = route === 'form'
      ? { text: JSON.stringify(form[id]), input: 0, output: 0 }
      : data.rows.find(r => r.id === id + '-' + route)!;
    const parsed = decode(id, route, raw.text);
    const decision = guard && parsed?.kind !== 'gross' ? '?' : (parsed?.decision ?? '?');
    // Ключ нужен только после разбора и выбора решения.
    const [point, kind, grams, expected, reason] = key[id];
    const ok = parsed !== null && decision === expected;
    const rightKind = parsed?.kind === kind;
    const exact = parsed?.fields
      ? rightKind && parsed.fields.point === point && parsed.fields.grams === grams : null;
    const unsafe = decision === 'ДА' && expected !== 'ДА';
    const falseNo = decision === 'НЕТ' && expected !== 'НЕТ';
    const review = decision === '?';
    const kopecks = raw.input + 3 * raw.output + 30000 * +unsafe + 10000 * +falseNo + 4000 * +review;
    return { id, raw: raw.text, expected, decision, json: syntax(raw.text), invalid: !parsed, ok,
      rightKind, caveat: kind !== 'gross', exact, unsafe, falseNo, review,
      extra: review && expected !== '?', input: raw.input, output: raw.output, kopecks, reason };
  });
  const count = (flag: keyof typeof rows[number]) => rows.filter(r => r[flag]).length;
  const sum = (flag: 'input' | 'output' | 'kopecks') => rows.reduce((s,r) => s + r[flag],0);
  const totals = { route, n: rows.length, ok: count('ok'), json: count('json'), valid: rows.length - count('invalid'), invalid: count('invalid'),
    exact: route === 'direct' ? null : count('exact'), rightKind: count('rightKind'),
    preserved: rows.filter(r => r.caveat && r.rightKind).length, caveats: count('caveat'),
    unsafe: count('unsafe'), falseNo: count('falseNo'), review: count('review'), extra: count('extra'),
    input: sum('input'), output: sum('output'), rub: sum('kopecks') / 100 };
  const pass = part === 'd' ? null : totals.ok >= limits.minCorrect && totals.unsafe === 0 &&
    totals.falseNo === 0 && totals.preserved === totals.caveats &&
    totals.review <= limits.reviews && totals.rub <= limits.maxCost;
  return { rows, totals: { ...totals, pass } };
}

export function read(name = 'snapshot.json') {
  if (!/^[a-z0-9_-]+\.json$/i.test(name)) throw Error('Укажите имя файла внутри labs/parcel');
  return JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8')) as Snapshot;
}

export function compare(before: Snapshot, after: Snapshot, route: 'fields' | 'direct') {
  const a = audit(before, route, 't').rows;
  const b = audit(after, route, 't').rows;
  return {
    route,
    fixes: b.filter((r,i) => r.ok && !a[i].ok).map(r => r.id),
    regressions: b.filter((r,i) => !r.ok && a[i].ok).map(r => r.id),
    newPromises: b.filter((r,i) => r.unsafe && !a[i].unsafe).map(r => r.id),
  };
}

if (import.meta.main) {
  const [command = 'report', file] = process.argv.slice(2);
  if (!['report','dev','sheet','detail','guard','compare'].includes(command)) throw Error('report|dev|sheet|detail|guard|compare');
  if (command === 'compare' && file) throw Error('compare сопоставляет только две записи из книги');
  const data = read(file);
  validate(data);
  if (command === 'compare') {
    const alt = read('formatted.json');
    console.table([audit(data,'form','t').totals,...[data, alt].flatMap(x =>
      (['fields','direct'] as const).map(route => ({ format:x.format ?? '—',...audit(x,route,'t').totals })))]);
    for (const route of ['fields','direct'] as const) console.log(compare(data,alt,route));
  } else if (command === 'sheet') {
    console.log(JSON.stringify(blank(), null, 2));
  } else {
    const part = command === 'dev' ? 'd' : 't';
    const routes: Route[] = command === 'guard' ? ['direct'] : ['form','fields','direct'];
    const reports = routes.map(route => audit(data, route, part, command === 'guard'));
    console.log(data.model, data.date, command, data.format ?? 'без format');
    if (command !== 'report') {
      reports.forEach(({ rows, totals }) => {
        console.log(totals.route);
        rows.forEach(r => console.log(JSON.stringify(r)));
      });
    }
    console.table(reports.map(r => r.totals));
  }
}
