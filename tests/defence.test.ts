import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {readExercises, variant} from '../labs/defence/cases.ts';
import {grade} from '../labs/defence/run.ts';
import * as ref from '../labs/defence/reference.ts';

test('В17–В20. Вариант 42, решение без доступа к ключу, оборванный объект и две цены ошибки', () => {
  const inputs = variant(42);
  const result = grade(ref, inputs).map(x=>x.result!);
  assert.deepEqual(result.map(x=>x.draft), ['ДА','ДА','НЕТ','НЕТ','?','НЕТ','?','?','?','ДА']);
  assert.deepEqual(result.map(x=>x.checked), ['ДА','?','НЕТ','?','?','?','?','?','?','?']);
  assert.deepEqual(result.map(x=>x.reason), ['confirmed','unconfirmed','confirmed','unconfirmed','format',
    'conflict','unknown','missing','format','conflict']);
  assert.deepEqual(result.slice(0,4).map(x=>x.draftCost.kopecks), [120,30120,120,10120]);
  assert.deepEqual(result[1].checkedCost,{kopecks:4120,minutes:5});
  assert.equal(result[4].parsed,false);
  assert.equal(result[7].parsed,true);
  assert.equal(grade(ref).length,52);
  assert.ok(grade({ ...ref, decide(task) {assert.ok(!('expected' in task));return ref.decide(task)} }).every(t=>t.passed));
  const bad=grade({...ref,decide(t){const d=ref.decide(t);return {...d,checked:d.draft}}});
  assert.equal(bad.filter(t=>!t.passed).length,19);
  assert.equal(bad[1].difference,'checked');
  assert.ok(grade({...ref,charge(){return {kopecks:120,minutes:0}}}).some(t=>!t.passed));
});
test('Независимый пакет дел. Новый пункт, потеря тары и проверка структуры', () => {
  const data=readExercises(readFileSync(new URL('../labs/defence/example.json',import.meta.url),'utf8'));
  assert.deepEqual(grade(ref,data).map(t=>t.result?.draftCost.kopecks),[118,30118]);
  const one=data[0];
  for(const mutation of [{expected:'ДА'}, {limits:{x:0}}, {receipt:{grams:-1}}, {output:1.5}])
    assert.throws(()=>readExercises(JSON.stringify([{...one,task:{...one.task,...mutation}}])));
  assert.throws(()=>readExercises(JSON.stringify([one,one])));
  assert.throws(()=>variant(-1));
  for (const raw of ['null','{}','[]','{"point":"Ольха","kind":"gross","grams":"2500"}',
    '{"point":"Ольха","kind":"net","grams":2500}'])
    assert.equal(ref.decide({...one.task,raw}).reason,'format');
});

test('Сравнение только на равенство и фиксированная цена токенов не дают зачёт', () => {
  const equalOnly = grade({...ref, decide(t) {
    const result = ref.decide(t);
    if (result.checked === 'ДА' && t.receipt && t.receipt.grams !== t.limits[t.receipt.point])
      return {...result, checked: 'НЕТ'};
    return result;
  }});
  assert.ok(equalOnly.some(r => !r.passed && r.difference === 'checked'));
  const flat = grade({...ref, charge(a, b) {return ref.charge(a, b, 90, 10)}});
  assert.ok(flat.some(r => !r.passed && r.difference === 'draftCost'));
  assert.throws(()=>readExercises('[{"task":{"expected":"ДА"},"expected":"ДА"}]'));
});

test('Незнакомые пункты, пропуск измерения вместе с дефектом формата и другой порядок', () => {
  for(const seed of [0,19,107,999999]) {
    const rows = variant(seed);
    assert.equal(rows.length,14);
    assert.equal(new Set(rows.map(r=>r.task.id)).size,14);
    const extra = rows.filter(r=>r.task.text.includes('-')).map(r=>ref.decide(r.task));
    assert.deepEqual(extra.map(r=>r.reason).sort(),
      ['confirmed','conflict',seed%5===4||seed%2?'format':'missing','unknown'].sort());
    assert.equal(extra.find(r=>r.reason==='confirmed')!.checked,seed%3===2?'НЕТ':'ДА');
  }
});

test('Неизвестный вид массы нельзя молча превратить в брутто', () => {
  const lax = grade({...ref,decide(task) {
    return ref.decide({...task,raw:task.raw.replace('"parcel"','"gross"')});
  }});
  assert.ok(lax.some(t => !t.passed && t.difference === 'parsed'));
});

test('Р3. Вариант 31582 на бумаге включает все 14 дел, цену и очередь по обоим путям', () => {
  const rows = variant(31582);
  assert.deepEqual(rows.map(r => r.task.id), Array.from({length:14}, (_,i) => 'p' + (i + 1)));
  const costs = (route: 'draft'|'checked') => rows.reduce((sum, {task, expected}) => {
    assert.deepEqual([task.input, task.output], [93, 15]);
    const result = ref.decide(task);
    const {kopecks, minutes} = ref.charge(result[route], expected, task.input, task.output);
    return {kopecks: sum.kopecks + kopecks, minutes: sum.minutes + minutes};
  }, {kopecks:0, minutes:0});
  assert.deepEqual(costs('draft'), {kopecks:125932, minutes:30});
  assert.deepEqual(costs('checked'), {kopecks:45932, minutes:55});
});
