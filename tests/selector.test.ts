import { test } from 'node:test';
import assert from 'node:assert/strict';
import saved from '../labs/selector/results.json' with { type: 'json' };
import { corpus, labels, rename, shuffled } from '../labs/selector/data.ts';
import {
  accumulate,
  adam,
  copy,
  forward,
  init,
  K,
  loss,
  softmax,
  type Objective,
} from '../labs/selector/model.ts';
import { lora, report, rounded, train } from '../labs/selector/run.ts';

const data = corpus();
const observations = report();
function close(x: number, y: number, e = 1e-7) {
  assert.ok(Math.abs(x - y) < e, `${x} != ${y}`);
}

test('Разбиение исключает перестановки и смену команды между частями', () => {
  const seen = new Map<string, string>();
  for (const [part, rows] of Object.entries(data)) {
    const count = part === 'train' ? 48 : 12;
    assert.equal(rows.length, count);
    for (let i = 0; i < K; i++) assert.equal(rows.filter((r) => r.y === i).length, count / K);
    for (const {
      tokens: [a, b, s],
      y,
    } of rows) {
      const key = [a, b].sort().join();
      assert.equal(seen.get(key) ?? part, part);
      seen.set(key, part);
      assert.equal(y, s === K ? a : b);
    }
  }
  assert.equal(seen.size, 21);
  assert.deepEqual(
    shuffled(data.train)
      .map((r) => r.y)
      .sort(),
    data.train.map((r) => r.y).sort(),
  );
});

test('Срез префикса закрывает доступ к будущему на обеих ранних позициях', () => {
  const m = init(7);
  for (const end of [0, 1]) {
    const a = forward(m, [0, 1, 6], {}, end);
    const b = forward(m, end === 0 ? [0, 3, 7] : [0, 1, 7], {}, end);
    assert.equal(a.head.weights.length, end + 1);
    assert.deepEqual(a.logits.value, b.logits.value);
  }
  assert.throws(() => forward(m, [1, 2], {}, 2));
});

test('Численная производная на входе всех девяти матриц и проверка общей ветви', () => {
  assert.equal(observations.checks.length, 9);
  for (const item of observations.checks) assert.ok(item.error < 1e-8);
  const m = init(7, 3);
  const examples = labels(data.train.slice(0, 4));
  // Два вхождения одного токена в первой строке. Проверяем каждый вес.
  for (const t of Object.values(m.w)) {
    accumulate(m, examples);
    const grad = [...t.grad];
    for (const [i, expected] of grad.entries()) {
      const old = t.value[i];
      t.value[i] = old + 1e-5;
      const plus = accumulate(m, examples);
      t.value[i] = old - 1e-5;
      const minus = accumulate(m, examples);
      t.value[i] = old;
      close(expected, (plus - minus) / 2e-5);
    }
  }
});

test('Сдвиг логитов и численные градиенты SFT, дистилляции и DPO', () => {
  const goals: Objective[] = [
    { kind: 'label', target: 0 },
    { kind: 'teacher', temperature: 3, distribution: [0.1, 0.6, 0.3] },
    { kind: 'pair', plus: 1, minus: 0, refGap: 0.25, beta: 0.5 },
  ];
  for (const goal of goals) {
    const z = [0, 1, -2];
    const { value, grad } = loss(z, goal);
    close(
      value,
      loss(
        z.map((v) => v + 1000),
        goal,
      ).value,
    );
    close(
      grad.reduce((a, b) => a + b),
      0,
    );
    for (const i of z.keys()) {
      const f = (h: number) =>
        loss(
          z.map((v, j) => (i === j ? v + h : v)),
          goal,
        ).value;
      close(grad[i], (f(1e-5) - f(-1e-5)) / 2e-5);
    }
  }
  assert.equal(loss([-1000, 1000], goals[0]).value, 2000);
  assert.deepEqual(softmax([1000, 1000]), [0.5, 0.5]);
});

test('У LoRA нулевая начальная поправка, затем меняются только два множителя', () => {
  const m = init(19);
  const clone = copy(m);
  const [a, b] = lora(clone);
  const z = (model: typeof m) => forward(model, [0, 1, 6]).logits.value;
  assert.deepEqual(z(clone), z(m));
  const update = adam([a, b], 0.02);
  const rows = labels(rename(data.train));
  accumulate(clone, rows);
  assert.ok(a.grad.every((g) => g === 0) && b.grad.some((g) => g !== 0));
  update();
  accumulate(clone, rows);
  assert.ok(a.grad.some((g) => g !== 0));
  update();
  assert.notDeepEqual(z(clone), z(m));
  for (const [name, t] of Object.entries(m.w))
    assert.deepEqual(t.value, clone.w[name as keyof typeof m.w]!.value);
});

test('Отключение позиций делает перестановки неразличимыми на последнем шаге', () => {
  const m = train(7);
  const a = forward(m, [1, 3, 6], { noPosition: true }).logits.value;
  const b = forward(m, [3, 1, 6], { noPosition: true }).logits.value;
  a.forEach((x, i) => close(x, b[i]));
  assert.equal(observations.noPosition.curve.at(-1)!.train.hit, 30);
});

test('Чистая задача, запоминание, обратимая перестановка и три способа обучения', () => {
  assert.equal(observations.random.curve.at(-1)!.train.hit, 48);
  assert.equal(observations.random.test.hit, 2);
  const rows = observations.seeds.map((r) => r.post);
  for (const row of rows) {
    assert.equal(row.base.old, 12);
    assert.equal(row.exact.hit, 12);
    assert.equal(row.full.hit, 12);
    assert.equal(row.head.hit, 12);
    assert.equal(row.dpo.relative, 4);
  }
  assert.deepEqual(
    rows.map((r) => r.adapter.hit),
    [12, 11, 11],
  );
  assert.deepEqual(
    rows.map((r) => r.dpo.hit),
    [2, 7, 4],
  );
  assert.deepEqual(rows.map((r) => 4 - r.dpo.wins), [2, 0, 1]);
  assert.deepEqual(rows.map((r) => r.dpo.changed), [2, 2, 3]);
  assert.deepEqual([rows[1].guard.wins, rows[1].guard.changed], [4, 0]);
  assert.deepEqual(
    rows.map((r) => r.guard.hit),
    [9, 8, 7],
  );
  assert.deepEqual(
    observations.seeds.map((s) => s.distill.soft3.curve[0].test.hit),
    [8, 7, 8],
  );
});

test('Калибровка сохраняет победителя, перенос сообщения меняет сторону', () => {
  for (const { calibration, intervention, chain } of observations.seeds) {
    assert.equal(calibration.before.correct, 36);
    assert.equal(calibration.after.correct, 36);
    assert.ok(calibration.after.nll < calibration.before.nll);
    assert.equal(intervention.identity, 12);
    assert.equal(intervention.flipped, 12);
    assert.equal(chain[1].both, 72);
    assert.equal(chain[1].wrongSide, 0);
  }
  assert.equal(observations.seeds[0].chain[0].final, 40);
  const early = train(7, 8);
  const choose = (tokens: number[]) => {
    const z = forward(early, tokens).logits.value;
    return z.indexOf(Math.max(...z));
  };
  assert.equal(choose([1, 0, 6]), 0);
  assert.equal(choose([2, 3, 6]), 3);
  const m = train(7);
  const donor = forward(m, [0, 1, 7]).message.value;
  const injected = softmax(forward(m, [0, 1, 6], { patch: donor }).logits.value);
  close(injected[1], 0.98324966);
  close(injected[0], 0.00424256);
});

test('Сохранённая трасса и весь отчёт воспроизводятся в пределах погрешности', () => {
  function compare(x: unknown, y: unknown) {
    if (typeof x === 'number' && typeof y === 'number') return close(x, y, 1e-6);
    if (typeof x === 'object' && x && typeof y === 'object' && y) {
      assert.deepEqual(Object.keys(x), Object.keys(y));
      for (const [k, v] of Object.entries(x)) compare(v, (y as Record<string, unknown>)[k]);
      return;
    }
    assert.equal(x, y);
  }
  compare(rounded(observations), saved);
});
