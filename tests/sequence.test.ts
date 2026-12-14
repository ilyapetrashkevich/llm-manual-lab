import test from 'node:test';
import assert from 'node:assert/strict';
import { accumulate, init } from '../labs/selector/model.ts';
import { examples, experiment, masks, step } from '../labs/sequence/run.ts';

test('Сдвиг и маска дают те же средние потери, что вероятности с верными префиксами', () => {
  const { input, targets, before, answer, full } = experiment();
  assert.deepEqual(input, [0,1,2]);
  assert.deepEqual(targets, [1,2,3]);
  assert.deepEqual(examples(masks.full).map(x => x.tokens), [[0],[0,1],[0,1,2]]);
  assert.deepEqual(examples(masks.answer), examples(masks.full).slice(1));
  for (const mask of [[1,1],[0,0,0],[0,2,1]]) assert.throws(() => examples(mask));
  const values = [before.first.p, before.teacher.p, before.joint, answer.after.first.p,
    answer.after.teacher.p, answer.after.own.p, answer.after.joint, answer.meanLoss.before,
    answer.meanLoss.after, full.meanLoss.before, full.meanLoss.after];
  assert.deepEqual(values.map(x => +x.toFixed(5)),
    [.05026, .69015, .03469, .42024, .31060, .19080, .13053, 1.68070, 1.01808, 2.48848, 1.65950]);
  assert.ok(Math.abs(answer.meanLoss.after + Math.log(answer.after.joint) / 2) < 1e-12);
  assert.ok(Math.abs(full.meanLoss.after + Math.log(full.after.joint * full.after.prompt.p) / 3) < 1e-12);
});

test('Одно обновление на ответе улучшает среднее, ухудшает второй прогноз и оставляет неверное продолжение', () => {
  const { before, answer: { after, meanLoss } } = experiment();
  assert.ok(meanLoss.after < meanLoss.before && before.teacher.p > after.teacher.p);
  assert.deepEqual([after.teacher.tokens, after.own.tokens], [[0,1,2],[0,1,4]]);
  assert.deepEqual([after.first.winner, after.teacher.winner, after.own.winner], [4,3,5]);
});

test('Каждая позиция вносит свой вклад в H[0,3], знак и масштаб проверяет центральная разность', () => {
  const model = init(18817, 6);
  const gradient = step(model, masks.answer, .2);
  const { initial, updated, gradient: g } = gradient.H03;
  const separate = gradient.separate.map(r => r.derivative);
  assert.deepEqual([initial,...separate,g,updated].map(x => +x.toFixed(5)),
    [-.65047,-1.62502,.21384,-.70559,-.50935]);
  assert.equal(initial, model.w.H.value[3]);
  assert.equal(updated, initial - .2 * g);
  assert.equal(g, (separate[0] + separate[1]) / 2);
  for (const mask of Object.values(masks)) {
    const rows = examples(mask);
    const expected = step(model, mask, .2).H03.gradient;
    const perturb = (delta: number) => {
      model.w.H.value[3] = initial + delta;
      const value = accumulate(model, rows);
      model.w.H.value[3] = initial;
      return value;
    };
    assert.ok(Math.abs(expected - (perturb(1e-5) - perturb(-1e-5)) / 2e-5) < 1e-8);
  }
});
