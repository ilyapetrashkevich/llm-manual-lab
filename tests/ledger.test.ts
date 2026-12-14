import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ledger, reference, gradeLedger, checkGroups} from '../labs/parcel/ledger.ts';

test('Смена из семи журналов, независимый пересчёт цены и минут', () => {
  const rows=ledger();
  assert.equal(rows.length,112);
  assert.deepEqual(reference(rows)['direct+guard'],{kopecks:135865,minutes:40});
  const cases=gradeLedger(reference);
  assert.equal(cases.length,23);
  assert.ok(cases.every(c=>c.passed));
  assert.deepEqual(reference(rows),reference(rows.reverse()));
});
test('Одна длина пропускает чужие номера и повторы в каждой группе', () => {
  const good=reference(ledger());
  const cases=gradeLedger(rows=>{
    if (rows.length !== 112) throw Error('размер');
    return good;
  });
  assert.equal(cases.filter(c=>!c.passed).length,15);
  assert.throws(()=>reference(ledger().map(r=>({...r,id:'t01'}))));
});

test('Нулевая граница не становится новым номером контрольного дела', () => {
  const loose = gradeLedger(rows => reference(rows.map(row =>
    row.id === 't00' ? {...row, id:'t02'} : row)));
  assert.equal(loose.filter(c=>!c.passed && c.label.includes('t00')).length,7);
});

test('Удаление или переименование группы не сокращает число испытаний', () => {
  assert.throws(()=>checkGroups([]),/состав групп/);
  assert.throws(()=>checkGroups(['form','fields','direct','fields+','direct+','fields+guard','fields+guard']));
});
