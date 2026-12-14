import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnose, diagnoseSeed, distill, swapSide, train } from '../labs/selector/run.ts';
import { evaluationDemo, pairedInterval } from '../src/evaluation.ts';

test('Смена стороны даёт 12/12 на test, её ошибки на valid отличаются от ошибки LoRA', () => {
  const rule = diagnose(swapSide);
  assert.deepEqual([rule.test.hit, rule.valid.hit], [12, 8]);
  assert.deepEqual(rule.valid.errors.map(x => x.tokens), [[0,5,6],[1,2,6],[2,1,7],[5,0,7]]);
  const { adapter, head, full } = diagnoseSeed(103);
  assert.deepEqual([adapter.test.hit, adapter.valid.hit, head.valid.hit, full.valid.hit], [12,11,12,12]);
  assert.deepEqual(adapter.valid.errors, [{ tokens: [1,2,7], expected: 2, actual: 0 }]);
  assert.equal(swapSide([1,2,7]), 2);
});

test('Дистилляция сохраняет последнюю точку при любом положительном числе шагов', () => {
  const teacher = train(19);
  for (const n of [0, -1, 2.5, NaN]) assert.throws(() => distill(19, teacher, false, n));
  const rows = distill(19, teacher, false, 64).soft3.curve;
  assert.deepEqual(rows.map(({ step, test, kl }) => [step, test.hit, +test.nll.toFixed(6), +kl.toFixed(6)]),
    [[16,7,1.037217,.978390], [32,11,.293235,.269948], [64,11,.450801,.431755]]);
  for (const n of [3,16,29,32,37]) {
    const { hard, soft1, soft3 } = distill(19, teacher, false, n);
    for (const student of [hard,soft1,soft3])
      assert.deepEqual(student.curve.map(x => x.step), [...[16,32].filter(i => i < n), n]);
    assert.deepEqual(soft3.curve.filter(x => x.step === 16 || x.step === 32), rows.filter(x => x.step <= n));
  }
});

test('При совпадении всех пар бутстреп не видит событий вне выборки', () => {
  const { allSame } = evaluationDemo();
  assert.deepEqual(pairedInterval(0,12,0), { n:12, delta:0, low:0, high:0 });
  assert.deepEqual(allSame.observed, { n:50, delta:0, low:0, high:0 });
  assert.equal(+(100 * allSame.chanceOfMissingAll).toFixed(1), 21.8);
});

test('С3. У двух сортировок одни и те же 480 вопросов, границы заданы по накопленной вероятности', () => {
  const random = pairedInterval(19, 251 + 202, 8);
  const hard = pairedInterval(62, 208 + 199, 11);
  assert.deepEqual(random, { n: 480, delta: -11 / 480, low: -21 / 480, high: -1 / 480 });
  assert.deepEqual(hard, { n: 480, delta: -51 / 480, low: -67 / 480, high: -35 / 480 });
});
