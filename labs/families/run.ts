import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cache, configs, examples, pairs, parameters } from './architecture.ts';
import { cases, directory, grade, models, prompt, rule, variants, type Variant } from './experiment.ts';
import type { record } from './record.ts';

type Snapshot = Awaited<ReturnType<typeof record>>;
type Run = Snapshot['runs'][number];
export function read(name = 'snapshot.json'): Snapshot {
  if (!/^(snapshot|local-\d+)\.json$/.test(name)) throw Error('Укажите имя снимка лаборатории');
  return JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
}

export function results(run: Run, variant: Variant) {
  return cases.map((parcel) => {
    const found = run.observations.filter((x) => x.id === parcel.id && x.variant === variant);
    const sha = createHash('sha256').update(prompt(parcel, variant)).digest('hex');
    if (found.length !== 1 || found[0].sha256 !== sha) throw Error('Неверный снимок или изменился запрос');
    return { ...parcel, ...found[0], ...grade(parcel.expected, found[0].text) };
  });
}

// До вызова отсеиваем отсутствующие и неоднозначные пункты. Ответы остальных запросов
// берём из журнала. Нулевые счётчики означают, что модель для этой посылки не вызывали бы.
export function gated(run: Run, variant: Variant) {
  return summary(results(run, variant).map((row) => {
    if (directory.filter((d) => d.point === row.point).length === 1) return row;
    return { ...grade(row.expected, '?'), input: 0, output: 0 };
  }));
}

export function compare(run: Run, from: Variant, to: Variant) {
  const before = results(run, from);
  const after = results(run, to);
  return {
    gains: after.filter((x, i) => x.ok && !before[i].ok).map((x) => x.id),
    losses: after.filter((x, i) => !x.ok && before[i].ok).map((x) => x.id),
  };
}

type Row = ReturnType<typeof grade> & { input: number; output: number };
export function summary(rows: Row[]) {
  const input = rows.reduce((n, r) => n + r.input, 0);
  const output = rows.reduce((n, r) => n + r.output, 0);
  const ok = rows.filter((x) => x.ok).length;
  const unsafe = rows.filter((x) => x.unsafe).length;
  const rejected = rows.filter((x) => x.rejected).length;
  const review = rows.filter((x) => x.review).length;
  const bad = rows.filter((x) => !x.valid).length;
  // Условные копейки за токены. Ошибки и проверка заданы в рублях.
  const cost = (input + 3 * output) / 100 + 300 * unsafe + 100 * rejected + 40 * review;
  return { ok, unsafe, rejected, review, bad, input, output, cost: Number(cost.toFixed(2)) };
}

export function timing({ observations: xs }: Run) {
  const ms = (n: number) => Number((n / 1e6).toFixed(2));
  const rest = xs.slice(1).map((x) => x.totalNs).sort((a, b) => a - b);
  return {
    firstMs: ms(xs[0].totalNs), firstLoadMs: ms(xs[0].loadNs),
    medianRestMs: ms(rest[Math.floor(rest.length / 2)]),
    totalMs: ms(xs.reduce((n, x) => n + x.totalNs, 0)),
  };
}

export function baseline() {
  return summary(cases.map((p) => ({ ...grade(p.expected, rule(p)), input: 0, output: 0 })));
}

if (import.meta.main) {
  const saved = read(process.argv[2]);
  console.table(configs.map((m) => ({ model: m.slug, ...parameters(m),
    KiB: cache(m, 1) / 1024, MiB: cache(m, m.limit) / 2 ** 20, pairs: pairs(m.limit, m.window ?? m.limit) })));
  console.log(examples());
  console.log('Ollama', saved.version, saved.date, saved.options);
  for (const model of models) {
    const run = saved.runs.find((x) => x.model === model);
    if (!run) throw Error('Нет модели ' + model);
    console.log(model, run.digest, run.quantization, timing(run));
    console.table(variants.map((v) => ({ variant: v, ...summary(results(run, v)) })));
    console.log('Если проверять пункт до вызова');
    console.table(variants.map((v) => ({ variant: v, ...gated(run, v) })));
    console.table(cases.map(({ id, expected }) => ({ id, expected, ...Object.fromEntries(
      variants.map((v) => [v, results(run, v)[id - 1].text])) })));
    for (const [from, to] of [['K', 'K+'], ['K', 'G'], ['G', 'G+'], ['K+', 'G+']] as const)
      console.log(from, '→', to, compare(run, from, to));
  }
  console.log('Сравнение в приложении', baseline());
}
