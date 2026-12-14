import { readFileSync } from 'node:fs';
import { deepStrictEqual } from 'node:assert';
import { accumulate, adam, copy, K, type Model } from './model.ts';
import { corpus, labels, rename } from './data.ts';
import { distill, lora, post, score, seeds, train } from './run.ts';

const data = corpus();
const changedLabels = labels(rename(data.train));
const changedTest = rename(data.test);

export function trial(seed: number) {
  const base = train(seed);
  const { full, head, adapter, dpo, guard } = post(base);
  const model = copy(base);
  const update = adam(lora(model), 0.02);
  const hits: number[] = [];
  for (let step = 1; step <= 128; step++) {
    accumulate(model, changedLabels);
    update();
    if ([32, 64, 128].includes(step)) hits.push(score(model, changedTest).hit);
  }
  deepStrictEqual(hits[0], adapter.hit);
  return {
    seed, base16: score(base, data.test).hit, base32: score(train(seed, 32), data.test).hit,
    full: full.hit, head: head.hit, adapter: hits[0], adapter64: hits[1], adapter128: hits[2],
    dpoW: dpo.wins, dpoTop: dpo.changed, guardW: guard.wins, guardTop: guard.changed,
    guardKept: guard.kept,
  };
}

export function sides(seed: number, step: number) {
  const m = train(seed, step);
  const side = (s: number) => score(m, data.test.filter(row => row.tokens[2] === s)).hit;
  return { seed, step, train: score(m, data.train).hit, valid: score(m, data.valid).hit,
    left: side(K), right: side(K + 1) };
}

function readTable<T>(name: string): T[] {
  const [header, ...lines] = readFileSync(new URL(name, import.meta.url), 'utf8').trim().split(/\r?\n/);
  const names = header.split('\t');
  return lines.map(line => {
    const values = line.split('\t').map(Number);
    if (values.length !== names.length || !values.every(Number.isSafeInteger)) throw Error(name);
    return Object.fromEntries(names.map((k, i) => [k, values[i]])) as T;
  });
}

export const records = readTable<ReturnType<typeof trial>>('starts.tsv');
export const bySide = readTable<ReturnType<typeof sides>>('sides.tsv');

export function summarize() {
  const rows = records.filter(r => r.seed >= 100);
  deepStrictEqual(rows.map(r => r.seed), Array.from({ length: 100 }, (_, i) => 100 + i));
  const fields = ['base16','base32','full','head','adapter','adapter64','adapter128'] as const;
  const paired = (group: typeof rows) => ({
    better: group.filter(r => r.adapter64 > r.adapter).length,
    worse: group.filter(r => r.adapter64 < r.adapter).length,
    equal: group.filter(r => r.adapter64 === r.adapter).length,
  });
  const wins = rows.filter(r => r.guardW === 4);
  return {
    perfect: Object.fromEntries(fields.map(k => [k, rows.filter(r => r[k] === 12).length])),
    all: paired(rows), perfectBase: paired(rows.filter(r => r.base16 === 12)),
    allPairs: wins.length, noneOnTop: wins.filter(r => r.guardTop === 0).length,
  };
}

export function roundWeights(source: Model) {
  const model = copy(source);
  for (const t of Object.values(model.w)) {
    const s = Math.max(...t.value.map(Math.abs)) / 7;
    if (s) t.value.forEach((v, i) => { t.value[i] = s * Math.round(v / s); });
  }
  return model;
}

export function controls(seed: number) {
  const model = train(seed);
  const student = (smooth: boolean) => distill(seed, model, smooth).soft3.curve[1];
  const normal = student(false), equal = student(true);
  const original = score(model, data.test), rounded = score(roundWeights(model), data.test);
  return { seed, original: original.hit, rounded: rounded.hit, before: original.nll, after: rounded.nll,
    normal: normal.test.hit, kl: normal.kl, equal: equal.test.hit, klEqual: equal.kl };
}

if (import.meta.main) {
  if (process.argv.includes('--repeat')) {
    for (const row of records) deepStrictEqual(trial(row.seed), row);
    console.log('Все строки starts.tsv совпали при повторном обучении.');
  }
  for (const row of bySide) deepStrictEqual(sides(row.seed, row.step), row);
  console.table(bySide);
  console.dir(summarize());
  console.table(seeds.map(controls));
}
