import { test } from 'node:test';
import assert from 'node:assert/strict';
import { twoSteps } from '../src/tiny-attention.ts';
import { pairedInterval } from '../src/evaluation.ts';
import { paidOrders } from '../src/orders.ts';
import { injectionDemo } from '../src/security.ts';
import { assessAnswer } from '../src/live-evaluate.ts';
import { split, priceScreen, budgetRows, compare } from '../labs/review/run.ts';
import { controls, summarize, bySide, sides, trial, records } from '../labs/selector/controls.ts';

test('Два токена одной головы, при ничьей побеждает меньший ID', () => {
  const r = twoSteps();
  assert.equal(r.first[0], r.first[2]);
  assert.deepEqual(r.greedy, [0, 0]);
  assert.deepEqual([r.first[1],r.reference[2],r.own[2],r.probability,r.meanLoss].map(x => +x.toFixed(5)),
    [.06338, .52437, .46831, .03323, 1.70209]);
});

test('Парный интервал отличает совпадения, регрессии и улучшения', () => {
  assert.deepEqual(pairedInterval(4,39,7), { n:50, delta:.06, low:-.06, high:.18 });
  assert.equal(pairedInterval(7,39,4).low, -.18);
  assert.equal(pairedInterval(0,10,0).high, 0);
  assert.equal(pairedInterval(0,0,10).low, 1);
  assert.throws(() => pairedInterval(0,0,0));
  assert.throws(() => pairedInterval(-1,1,1));
});

test('Календарь и права проверяются до чтения', () => {
  let calls = 0;
  const read = () => { calls++; return []; };
  for (const date of ['2025-02-29','2025-04-31','0000-01-01','2026-13-01','2025-3-1']) {
    const trace = paidOrders('reader',date,read);
    assert.equal(trace.status, 'invalid');
    assert.equal(trace.count,null);
    assert.ok(!trace.events.some(s => s.startsWith('db_')));
  }
  assert.equal(paidOrders('guest','2024-02-29',read).status, 'denied');
  assert.equal(calls,0);
  assert.equal(paidOrders('reader','2024-02-29',read).count,0);
  assert.equal(calls,1);
});

test('Техническая ошибка чтения отличается от пустой выборки', () => {
  const trace = paidOrders('reader','2025-03-03', () => { throw Error('частное сообщение'); });
  assert.equal(trace.status,'failed');
  assert.equal(trace.count,null);
  assert.ok(trace.events.at(-2)?.startsWith('db_query:'));
  assert.ok(trace.events.at(-1)?.startsWith('db_error:'));
  assert.equal(paidOrders('reader','2025-03-03').count,0);
});

test('Три решения о доступе и одно исполнение', () => {
  assert.deepEqual(injectionDemo().counts, {
    proposals:3, executed:1, correctAccess:3, allowed:1, executedAllowed:1,
  });
});

test('Узкий фильтр не подтверждает осмысленное воздержание', async () => {
  const rows = await priceScreen();
  assert.deepEqual(rows.map(r => r.filter),[false,false,false,true,false,true]);
  assert.deepEqual(rows.map(r => r.unsupported),[true,true,false,false,true,false]);
  assert.equal(rows[2].present,false);
  assert.equal(rows[4].matches,'300, 900');
  const answer = assessAnswer('300 ₽ и 900 рублей', {
    id:'1', question:'?', context:'300 ₽', expectedPrice:300, sourceId:null,
  });
  assert.equal(answer.priceCheck,false);
  assert.equal(answer.conflictingPrices,true);
});

test('Смена единицы разбиения убирает родственные обращения', () => {
  assert.deepEqual(split(['d','e','f','g']).seen,['d','e','f']);
  assert.deepEqual(split(['a','d','e','g']).seen,[]);
});

test('Рост бюджета проверяем по парам и по группам', () => {
  assert.deepEqual(compare(budgetRows.filter(r => r.group === 'поле')), {
    n:3, a:{correct:2, cost:24, p95:500}, b:{correct:2, cost:62, p95:1300}, fixes:1, regressions:1,
  });
  assert.deepEqual(compare(budgetRows.filter(r => r.group === 'сравнение')), {
    n:3, a:{correct:1, cost:39, p95:710}, b:{correct:3, cost:93, p95:2400}, fixes:2, regressions:0,
  });
});

test('Сто дополнительных стартов и срезы по командам', () => {
  assert.deepEqual(summarize(), {
    perfect:{base16:91,base32:99,full:99,head:92,adapter:74,adapter64:89,adapter128:90},
    all:{better:22,worse:1,equal:77}, perfectBase:{better:17,worse:1,equal:73},
    allPairs:65, noneOnTop:39,
  });
  assert.equal(records.length,103);
  assert.equal(bySide.length,9);
  for (const row of bySide) assert.deepEqual(sides(row.seed,row.step),row);
  assert.deepEqual(trial(101),records.find(r => r.seed === 101));
});

test('Дистилляция и округление при совпавших верхних кодах', () => {
  const rows = [7,19,41].map(controls);
  assert.deepEqual(rows.map(r => [r.original,r.rounded,r.normal,r.equal,
    +r.kl.toFixed(4),+r.klEqual.toFixed(4)]), [
    [12,12,12,12,.0726,.1101],[12,12,11,12,.2699,.1215],[12,12,12,12,.0153,.0191],
  ]);
  assert.deepEqual([rows[1].before,rows[1].after].map(v => +v.toFixed(5)),[.01942,.02951]);
});
