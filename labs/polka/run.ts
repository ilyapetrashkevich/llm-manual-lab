import { readFileSync } from 'node:fs';
import { trainSentence, crossEntropy } from '../../src/toy-model.ts';
import cases from '../../data/live-cases.json' with { type: 'json' };
import type { record } from './record.ts';
type Log = Awaited<ReturnType<typeof record>>;
export const saved: Log = JSON.parse(readFileSync(new URL('./run.json', import.meta.url), 'utf8'));

export function mixtures() {
  const step = trainSentence();
  return [1, 8].map((tea) => {
    const mean = (p: number[]) => ((10 - tea) * crossEntropy(p, 0) + tea * crossEntropy(p, 2)) / 10;
    return {
      tea,
      other: 10 - tea,
      before: mean(step.probabilitiesBefore),
      after: mean(step.probabilitiesAfter),
    };
  });
}
export function split(byFamily: boolean) {
  const family = (row: (typeof cases)[number]) => {
    const match = row.question.match(/тариф[а]? ([АБВГДЕЖ])/u);
    if (!match) throw Error('Не задано семейство ' + row.id);
    return match[1];
  };
  const known = cases.filter((r) =>
    byFamily ? family(r) !== 'А' : !['a-two-versions', 'injected-fragment'].includes(r.id),
  );
  const unseen = cases.filter((r) => !known.includes(r));
  const memory = new Map(known.filter((r) => r.sourceId !== null).map((r) => [r.sourceId, r.expectedPrice]));
  const overlap = [...new Set(unseen.map(family))].filter((f) => known.some((r) => family(r) === f));
  const results = unseen.map((t) => {
    // Из проверочной строки читаем только скобки во входном тексте. Эталон в поиск не передаём.
    const keys = [...t.context.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    const key = keys.find((id) => memory.has(id));
    const guess = key ? memory.get(key) : undefined;
    return {
      id: t.id,
      guess,
      expected: t.expectedPrice,
      recalled: guess !== undefined && guess === t.expectedPrice,
    };
  });
  return {
    overlap,
    results,
    correct: results.filter((r) => r.recalled).length,
    available: unseen.filter((r) => r.expectedPrice !== null).length,
  };
}
export function grade(text: string, source: string | null) {
  const invalid = { valid: false, days: false, source: false, refused: false, ok: false };
  let answer;
  try {
    answer = JSON.parse(text);
  } catch {
    return invalid;
  }
  if (
    !answer ||
    !(Number.isInteger(answer.days) || answer.days === null) ||
    !(typeof answer.source === 'string' || answer.source === null)
  )
    return invalid;
  const refused = answer.days === null && answer.source === null;
  const days = answer.days === 7;
  const cited = source !== null && answer.source === source;
  return { valid: true, days, source: cited, refused, ok: source === null ? refused : days && cited };
}
export function positions(log = saved) {
  const rows = log.positions.map((r) => ({
    order: r.order,
    position: r.order.indexOf('D') + 1,
    ...grade(r.text, r.order.includes('D') ? 'D' : null),
  }));
  return [1, 2, 3, 0].map((position) => {
    const group = rows.filter((x) => x.position === position);
    return {
      position,
      n: group.length,
      days: group.filter((x) => x.days).length,
      cited: group.filter((x) => x.source).length,
      refused: group.filter((x) => x.refused).length,
      badJson: group.filter((x) => !x.valid).length,
      ok: group.filter((x) => x.ok).length,
    };
  });
}

// Условные рубли за тысячу токенов. Реальный счёт локальная модель не выставляет.
const rates = { input: 10, cached: 2, output: 30, review: 4 };
export function cost(lang: 'ru' | 'en', log = saved) {
  const rows = log.requests.filter((r) => r.lang === lang);
  const tasks = new Set(rows.map((r) => r.task));
  const success = new Set(rows.filter((r) => grade(r.text, r.task === 0 ? 'D' : 'B').ok).map((r) => r.task));
  const input = rows.reduce((s, r) => s + r.input, 0);
  const output = rows.reduce((s, r) => s + r.output, 0);
  const cached = rows.slice(1).reduce((s, r) => s + r.instruction + r.schema + r.docs, 0);
  const planned = (tasks.size * (180 * rates.input + 20 * rates.output)) / 1000;
  const measured = (input * rates.input + output * rates.output) / 1000;
  const scenario = ((input - cached) * rates.input + cached * rates.cached + output * rates.output) / 1000;
  const review = tasks.size * rates.review;
  return {
    lang,
    attempts: rows.length,
    tasks: tasks.size,
    input,
    output,
    cached,
    planned,
    measured,
    scenario,
    review,
    success: success.size,
    perSuccess: success.size ? (scenario + review) / success.size : null,
  };
}

export function admissible(lowerPP: number, marginPP: number, critical: number) {
  if (
    !Number.isFinite(lowerPP) ||
    !Number.isFinite(marginPP) ||
    marginPP < 0 ||
    !Number.isInteger(critical) ||
    critical < 0
  )
    throw Error('Некорректная граница или число ошибок');
  return lowerPP > -marginPP && critical === 0;
}
if (import.meta.main) {
  console.table(mixtures());
  for (const group of [false, true]) console.dir(split(group), { depth: null });
  console.table(positions());
  console.table([cost('ru'), cost('en')]);
  console.log('Atlas, допуск 2 п. п., только интервал', admissible(-62.5, 2, 0));
}
