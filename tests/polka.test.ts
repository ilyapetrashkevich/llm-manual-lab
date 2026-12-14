import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admissible, mixtures, split, positions, saved, grade, cost } from '../labs/polka/run.ts';
import cases from '../data/live-cases.json' with { type: 'json' };

test('Один градиент меняет средний штраф в разные стороны', () => {
  assert.deepEqual(
    mixtures().map((r) => [r.before.toFixed(3), r.after.toFixed(3)]),
    [
      ['0.608', '0.837'],
      ['2.008', '1.135'],
    ],
  );
});
test('Таблица запоминает цену, но не переносит правило', () => {
  const a = split(false),
    b = split(true);
  assert.deepEqual(a.overlap, ['А']);
  assert.deepEqual(b.overlap, []);
  assert.deepEqual([a.correct, a.available, b.correct, b.available, b.results.length], [2, 2, 0, 3, 6]);
  assert.deepEqual(
    cases.filter((x) => x.question === 'Сколько стоит тариф А?').map((x) => x.expectedPrice),
    [null, null, 300],
  );
});
test('Перестановки одного набора и контроль без правила', () => {
  const group = saved.positions.slice(0, 6);
  assert.equal(new Set(group.map((x) => x.order)).size, 6);
  assert.ok(
    group.every(
      (x) =>
        x.input === 188 && x.prompt.split('\n').sort().join() === group[0].prompt.split('\n').sort().join(),
    ),
  );
  assert.ok(!saved.positions[6].prompt.includes('[D]'));
  assert.ok(saved.positions.every((x) => x.input + x.output < saved.options.num_ctx && x.stop === 'stop'));
  assert.deepEqual(
    positions().map((r) => [r.days, r.cited, r.refused, r.badJson, r.ok]),
    [
      [0, 0, 0, 2, 0],
      [2, 2, 0, 0, 2],
      [2, 2, 0, 0, 2],
      [0, 0, 1, 0, 1],
    ],
  );
});
test('Семь дней с чужой ссылкой не проходят, срыв формата не равен отказу', () => {
  const r = grade('{"days":7,"source":"B"}', 'D');
  assert.ok(r.days && !r.source && !r.ok);
  assert.equal(grade('{', null).refused, false);
  assert.equal(grade('{"days":null,"source":null}', null).ok, true);
});
test('Стоимость включает неудачи и повтор, задачу засчитываем один раз', () => {
  for (const r of saved.requests) assert.equal(r.instruction + r.schema + r.docs + r.question, r.input);
  assert.deepEqual(cost('ru'), {
    lang: 'ru',
    attempts: 3,
    tasks: 2,
    input: 572,
    output: 30,
    cached: 338,
    planned: 4.8,
    measured: 6.62,
    scenario: 3.916,
    review: 8,
    success: 1,
    perSuccess: 11.916,
  });
  assert.deepEqual(cost('en'), {
    lang: 'en',
    attempts: 3,
    tasks: 2,
    input: 454,
    output: 30,
    cached: 266,
    planned: 4.8,
    measured: 5.44,
    scenario: 3.312,
    review: 8,
    success: 0,
    perSuccess: null,
  });
});
test('Нижняя граница должна быть строго выше порога, критическая ошибка останавливает переход', () => {
  assert.deepEqual(
    [-62.5, -2, -1.9, 0].map((x) => admissible(x, 2, 0)),
    [false, false, true, true],
  );
  assert.equal(admissible(1, 2, 1), false);
  assert.throws(() => admissible(1, -1, 0));
});
