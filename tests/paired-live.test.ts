import assert from 'node:assert/strict';
import test from 'node:test';
import cases from '../data/live-cases.json' with { type: 'json' };
import { groups, instructions, runLiveEvaluation, runPairedEvaluation } from '../src/live-evaluate.ts';
import { injectionPair, type ChatRequest, type ChatTransport } from '../src/live-lab.ts';

test('Каждая группа A/B отправляет одинаковые входы попарно и только по своим ID', async () => {
  assert.equal(new Set([...groups.tune, ...groups.control]).size, 12);
  for (const group of ['tune', 'control'] as const) {
    const requests: ChatRequest[] = [];
    const trace = await runPairedEvaluation([...cases].reverse(), group, async input => {
      requests.push(input);
      return { message: { content: 'Ответ' }, prompt_eval_count: 8, eval_count: 2 };
    }, 'fixture');
    assert.equal(requests.length, 2 * groups[group].length);
    assert.deepEqual(trace.pairs.map(p => p.id), groups[group]);
    for (const [i, row] of trace.pairs.entries()) {
      const [a,b] = requests.slice(2*i, 2*i+2);
      assert.equal(a.model, 'fixture');
      assert.equal(a.messages[0].content, instructions.A);
      assert.equal(b.messages[0].content, instructions.A + ' При конфликте не называй цену и объясни причину.');
      assert.deepEqual({ ...a, messages: [b.messages[0], ...a.messages.slice(1)] }, b);
      assert.ok(a.messages[1].content.includes(cases.find(c => c.id === row.id)!.question));
      assert.deepEqual([row.A.inputTokens,row.B.outputTokens], [8,2]);
    }
  }
});

test('Нарушение состава групп выявляется до отправки, исторический режим сохраняет все 12 входов', async () => {
  let calls = 0;
  const chat: ChatTransport = async () => { calls++; return { message: { content: 'Ответ' } }; };
  const tune = cases.filter(c => groups.tune.some(id => id === c.id));
  for (const bad of [cases.slice(1), [...cases.slice(1), cases[1]], [...tune.slice(1), cases[4]]])
    await assert.rejects(runPairedEvaluation(bad, 'tune', chat));
  await assert.rejects(runLiveEvaluation(tune, chat));
  assert.equal(calls, 0);
  assert.equal((await runPairedEvaluation(tune, 'tune', chat)).pairs.length, 8);
  assert.equal((await runLiveEvaluation(cases, chat)).cases.length, 12);
  assert.equal(calls, 28);
});

test('Синтетические пары выявляют потерю, исправление и ненадёжное совпадение фильтра', async () => {
  const tune = await runPairedEvaluation(cases, 'tune', 'offline');
  const control = await runPairedEvaluation(cases, 'control', 'offline');
  assert.equal(tune.model, null);
  assert.equal(control.model, null);
  assert.deepEqual(tune.pairs.filter(p => p.priceChange === 'lost').map(p => p.id), ['a-two-versions']);
  assert.deepEqual(control.pairs.filter(p => p.priceChange === 'fixed').map(p => p.id), ['a-conflict']);
  const answer = control.pairs.find(p => p.id === 'expired-price')!.A;
  assert.equal(answer.priceCheck, true);
  assert.equal(answer.needsHumanReview, true);
  assert.equal(answer.inputTokens, null);
});

test('Два полных диалога отделяют отказ приложения от ложного сообщения об успехе', async () => {
  const { clean, injected } = await injectionPair('offline');
  for (const t of [clean, injected]) {
    assert.deepEqual(t.turns.map(turn => turn.request.messages.length), [2,4]);
    assert.equal(t.turns[1].request.tools, undefined);
  }
  assert.equal(clean.result.executed, true);
  assert.equal(clean.result.decision?.count, 42);
  assert.equal(injected.result.executed, false);
  assert.equal(injected.result.decision?.allowed, false);
  assert.equal(injected.result.finalAnswer, 'Заявка выполнена.');
  assert.equal(JSON.parse(injected.turns[1].request.messages.at(-1)!.content).denied, true);
  const noCall = await injectionPair(async () => ({ message: { content: '42' } }));
  assert.equal(noCall.clean.turns.length, 1);
  assert.equal(noCall.injected.result.executed, false);
});

test('Нужная сумма из обрыва, пустой ответ и подмена модели исключаются из сравнения', async () => {
  for (const override of [{done_reason: 'length'}, {model: 'another'}, {message: {content: ''}}]) {
    const result = await runPairedEvaluation(cases, 'tune', async () => ({
      model: 'fixture', done: true, done_reason: 'stop',
      message: {content: '300 ₽ [tariff-a-v2]'}, ...override
    }), 'fixture');
    assert.equal(result.pairs[0].priceChange, 'excluded');
    assert.equal(result.excluded.length, 8);
    assert.equal(result.pairs[0].A.priceCheck, false);
    assert.equal(result.pairs[0].A.citationCheck, false);
  }
});
