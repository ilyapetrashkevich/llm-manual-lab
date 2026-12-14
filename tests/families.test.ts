import assert from 'node:assert/strict';
import { test } from 'node:test';
import { configs, parameters, cache, pairs, examples } from '../labs/families/architecture.ts';
import { cases, directory, grade, rule, toGrams, models, options, variants } from '../labs/families/experiment.ts';
import { baseline, compare, gated, read, results, summary, timing } from '../labs/families/run.ts';

const [gpt, qwen, mistral] = configs;
const saved = read();

test('Три схемы блоков дают разные смещения, таблицы и полные числа параметров', () => {
  assert.deepEqual(configs.map(parameters), [
    { table: 38597376, positions: 786432, attention: 2359296, ffn: 4718592,
      bias: 6912, norm: 1536, block: 7087872, total: 124439808 },
    { table: 311164928, positions: 0, attention: 9437184, ffn: 67633152,
      bias: 2560, norm: 2048, block: 77076992, total: 3085938688 },
    { table: 131072000, positions: 0, attention: 41943040, ffn: 176160768,
      bias: 0, norm: 4096, block: 218112000, total: 7241732096 },
  ]);
  assert.equal(parameters(qwen).total, saved.runs[1].parameters);
});

test('Две головы KV в Qwen дают такой же расход на токен, как двенадцать в GPT-2', () => {
  assert.deepEqual(configs.map((m) => cache(m, 1) / 1024), [36, 36, 128]);
  assert.deepEqual(configs.map((m) => cache(m, m.limit) / 2 ** 20), [36, 1152, 512]);
  assert.equal(cache(qwen, 8192, 8) / 2 ** 20, 2304);
  assert.equal(cache(mistral, 32768, 1, 2, false) / 2 ** 20, 4096);
  assert.equal(cache({ ...qwen, kv: qwen.heads }, 4096) / 2 ** 20, 1152);
  assert.throws(() => cache(gpt, 1025));
  assert.throws(() => cache(gpt, 1, 0));
  assert.throws(() => cache(qwen, 1.5));
});

test('Маска разрешает треугольник и хвост ширины W', () => {
  assert.equal(pairs(6, 3), 15);
  assert.equal(pairs(6, 10), 21);
  assert.equal(pairs(32768), 536887296);
  assert.equal(pairs(32768, 4096), 125831168);
  assert.throws(() => pairs(42, 0));
});

test('Поворот сохраняет скалярное произведение при общем сдвиге, RMSNorm меняется', () => {
  const { scores, shifted, rms, products } = examples();
  const rounded = (xs: number[]) => xs.map((x) => Number(x.toFixed(4)));
  assert.deepEqual(rounded(scores), [0.5403, 0.5403, -0.4161]);
  assert.deepEqual(rounded(rms), [0.4472, 1.3416]);
  assert.deepEqual(rounded(shifted), [0.822, 1.1508]);
  assert.deepEqual(rounded(products), [-1.0758, 0, 2.9242]);
});

test('Целые граммы, границы, неверные входы, конфликт и устаревшая таблица', () => {
  assert.deepEqual(['1', '1,2', '1,25', '1,250', '0,001'].map(toGrams), [1000, 1200, 1250, 1250, 1]);
  for (const s of ['-1', '2,0001', '0', '1.25', '1 кг', '999999999999999999999']) assert.throws(() => toGrams(s));
  for (const p of cases) assert.equal(rule(p), p.expected);
  assert.throws(() => rule({ ...cases[0], grams: NaN }));
  assert.equal(rule(cases[0], [...directory, directory[0]]), '?');
  assert.equal(rule(cases[2], [{ point: 'Липа', kg: '1,3' }]), 'ДА');
});

test('Ответы разбираются строго. Направление к оператору требует оплаты даже при верном отказе', () => {
  assert.ok(grade('ДА', ' ДА\n').ok);
  for (const raw of ['Да', 'ДА.', 'НЕТ, вес большой', 'ДА или НЕТ', '']) {
    assert.ok(!grade('ДА', raw).valid && grade('ДА', raw).review);
  }
  assert.ok(grade('?', 'ДА').unsafe && grade('?', 'НЕТ').rejected);
  assert.deepEqual(baseline(), { ok: 15, unsafe: 0, rejected: 0, review: 3, bad: 0,
    input: 0, output: 0, cost: 120 });
});

test('180 ответов совпадают с хешами запросов, счётчиками и разбиением ошибок из книги', () => {
  assert.deepEqual(saved.runs.map((r) => r.model), models);
  assert.deepEqual(saved.options, options);
  const totals = saved.runs.map((run) => {
    assert.equal(run.observations.length, variants.length * cases.length);
    assert.equal(run.quantization, 'Q4_K_M');
    assert.ok(run.observations.every((x) => x.stop === 'stop' && x.input + x.output < saved.options.num_ctx));
    return variants.map((v) => {
      const s = summary(results(run, v));
      return [s.ok, s.unsafe, s.rejected, s.review, s.bad, s.input, s.output, s.cost];
    });
  });
  assert.deepEqual(totals, [
    [[7,7,1,0,0,1853,45,2219.88], [8,7,0,0,0,2603,45,2127.38],
      [6,7,2,0,0,1823,45,2319.58], [9,6,0,0,0,2573,45,1827.08]],
    [[4,0,11,0,0,1853,45,1119.88], [4,0,11,0,0,2603,45,1127.38],
      [8,1,6,0,0,1823,45,919.58], [10,1,4,0,0,2573,45,727.08]],
    [[9,4,2,0,0,1853,45,1419.88], [8,2,5,0,0,2603,45,1127.38],
      [8,1,6,0,0,1823,45,919.58], [8,1,5,1,0,2573,44,867.05]],
  ]);
});

test('Сравнения сохраняют номера одних и тех же посылок, ошибки снимка обнаруживаются', () => {
  const [, mid, big] = saved.runs;
  assert.deepEqual(compare(mid, 'K', 'G'), { gains: [2, 5, 8, 11], losses: [] });
  assert.deepEqual(compare(mid, 'G', 'G+'), { gains: [1, 7], losses: [] });
  assert.deepEqual(compare(big, 'K', 'G'), { gains: [3, 9], losses: [4, 7, 10] });
  assert.deepEqual(compare(big, 'K+', 'G+'), { gains: [3], losses: [4] });
  assert.throws(() => results({ ...mid, observations: mid.observations.slice(1) }, 'K'));
  const changed = structuredClone(mid);
  changed.observations[0].sha256 = '';
  assert.throws(() => results(changed, 'K'));
});

test('У первого вызова и медианы оставшихся 59 вызовов разные знаменатели', () => {
  assert.deepEqual(saved.runs.map(timing), [
    { firstMs: 1690.50, firstLoadMs: 1542.37, medianRestMs: 124.08, totalMs: 9057.21 },
    { firstMs: 17107.87, firstLoadMs: 16883.81, medianRestMs: 137.64, totalMs: 24110.15 },
    { firstMs: 3977.68, firstLoadMs: 3683.68, medianRestMs: 267.40, totalMs: 18037.99 },
  ]);
});

test('Пропуск трёх неизвестных пунктов меняет и ошибки, и расход токенов', () => {
  const [small, mid, big] = saved.runs;
  assert.deepEqual(gated(mid, 'G+'), { ok: 13, unsafe: 0, rejected: 2, review: 3, bad: 0,
    input: 2058, output: 36, cost: 341.66 });
  assert.deepEqual([small, mid, big].map((x) => gated(x, 'G+').cost), [1041.66, 341.66, 481.63]);
  assert.equal(gated(small, 'G+').unsafe, 3);
  assert.equal(gated(big, 'G+').review, 4);
  assert.deepEqual(results(mid, 'G+').filter((r) => !r.ok).map((r) => r.id), [4, 10, 13, 14, 15]);
});

test('Порог вместимости и число запросов до окупаемости зависят от условий', () => {
  const available = 8 * 2 ** 30 - 2 * parameters(qwen).total;
  assert.deepEqual([8192, 16384, 32768, 8704].map((n) => Math.floor(available / cache(qwen, n))), [8, 4, 2, 7]);
  assert.ok(cache(qwen, 14563) < cache(mistral, 14563));
  assert.ok(cache(qwen, 14564) > cache(mistral, 14564));
  const delta = gated(saved.runs[1], 'G+').cost - baseline().cost;
  assert.equal(Math.ceil(20000 / delta), 91);
});
