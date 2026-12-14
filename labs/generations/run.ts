/** Сверка записанных решений по одной и той же разметке. */
import { audit, type Snapshot } from '../parcel/run.ts';
import { get, ids, modern, checked, list, changes, type Suite } from './archive.ts';
import { record } from './record.ts';
import type { Decision, Report } from './student.ts';
import { questions } from '../parcel/questions.ts';
export const routes = ['direct', 'fields'] as const;
export function score(id: string, route: (typeof routes)[number], suite: Suite = 'parcel') {
  return audit(checked(get(id), suite), route, 't');
}
export function reference(before: Decision[], after: Decision[]): Report {
  const a = [...before].sort((x, y) => x.id.localeCompare(y.id));
  const b = [...after].sort((x, y) => x.id.localeCompare(y.id));
  const required = Object.keys(questions)
    .filter((x) => x.startsWith('t'))
    .sort();
  for (const rows of [a, b])
    if (rows.length !== required.length || rows.some((x, i) => x.id !== required[i]))
      throw Error('Нужны все дела t01–t16 ровно один раз');
  const total = (rows: Decision[]) => rows.reduce((n, x) => n + x.kopecks, 0);
  return {
    ...changes(a, b),
    newUnsafe: b.filter((x, i) => x.unsafe && !a[i].unsafe).map((x) => x.id),
    cleared: b.filter((x, i) => !x.unsafe && a[i].unsafe).map((x) => x.id),
    minutes: b.filter((x) => x.review).length * 5,
    deltaKopecks: total(b) - total(a),
  };
}
export function comparison(a: string, b: string, suite: Suite = 'parcel') {
  return routes.map((route) => {
    const left = score(a, route, suite),
      right = score(b, route, suite);
    return { route, before: left.totals, after: right.totals, ...reference(left.rows, right.rows) };
  });
}
export function english(b: Snapshot) {
  // Диагностика после наблюдения. Меняем только два точных значения после успешного разбора.
  return {
    ...b,
    rows: b.rows.map((r) => {
      if (!r.id.endsWith('-direct')) return r;
      try {
        const v = JSON.parse(r.text);
        if (v?.decision !== 'YES' && v?.decision !== 'NO') return r;
        v.decision = v.decision === 'YES' ? 'ДА' : 'НЕТ';
        return { ...r, text: JSON.stringify(v) };
      } catch {
        return r;
      }
    }),
  };
}
export function table(models = modern, suite: Suite = 'parcel') {
  return models.flatMap((id) =>
    routes.map((route) => {
      const t = score(id, route, suite).totals;
      const cases = checked(get(id), suite).rows.filter(
        (r) => r.id.startsWith('t') && r.id.endsWith('-' + route));
      const limited = cases.filter((r) => r.finish === 'length').length;
      const available = cases.filter((r) => r.text.trim()).length;
      return {
        id,
        route,
        limited, available,
        okPerText: available ? t.ok + '/' + available : 'нет данных',
        valid: t.valid,
        ok: t.ok,
        exact: t.exact,
        unsafe: t.unsafe,
        falseNo: t.falseNo,
        review: t.review,
        minutes: t.review * 5,
        rub: t.rub,
        pass: t.pass,
      };
    }),
  );
}
function mode(x?: string): Suite {
  if (x === undefined) return 'parcel';
  if (x === 'json') return 'formatted';
  throw Error('Допустим только флаг json после имени сборки');
}
if (import.meta.main) {
  const [cmd, a, b, c, ...rest] = process.argv.slice(2);
  if (rest.length) throw Error('Лишние параметры');
  if (cmd && ['pair', 'case', 'english'].includes(cmd))
    console.error('Разбор книги · эталон. Собственная функция запускается через npm run defence');
  if (!cmd || cmd === 'all') console.table(table(cmd === 'all' ? ids : modern));
  else if (cmd === 'list') list();
  else if (cmd === 'dev')
    console.table(routes.map((r) => audit(checked(get(a ?? 'q35_2'), 'parcel'), r, 'd').totals));
  else if (cmd === 'pair') console.log(JSON.stringify(comparison(a, b, mode(c)), null, 2));
  else if (cmd === 'case') {
    const rows = routes.map((route) => {
      const item = score(a, route, mode(c)).rows.find((x) => x.id === b);
      if (!item) throw Error('Нужен номер от t01 до t16');
      return { route, question: questions[item.id], ...item };
    });
    console.log(JSON.stringify(rows, null, 2));
  } else if (cmd === 'english') {
    const s = checked(get(a ?? 'q35_2'), mode(b)),
      x = audit(s, 'direct', 't'),
      y = audit(english(s), 'direct', 't');
    console.log({ before: x.totals, after: y.totals, ...reference(x.rows, y.rows) });
  } else if (cmd === 'record') {
    const run = await record(a, mode(b));
    console.table(routes.map((r) => audit(run, r, 't').totals));
  } else throw Error('Команды list, dev, all, pair, case, english, record. См. labs/generations/README.md');
}
