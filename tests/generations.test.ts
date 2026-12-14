import { test } from 'node:test';
import assert from 'node:assert/strict';
import { get, ids, checked } from '../labs/generations/archive.ts';
import { score, table, comparison, english, reference } from '../labs/generations/run.ts';
import { grade } from '../labs/generations/grade.ts';
import { audit, read } from '../labs/parcel/run.ts';

test('В11. Журналы для всех сборок, форматов и контроль учебного прогона', () => {
  assert.equal(ids.length, 18);
  let n = 0;
  for (const id of ids) {
    const m = get(id);
    n += checked(m, 'parcel').rows.length;
    if (m.formatted) n += checked(m, 'formatted').rows.length;
  }
  assert.equal(n, 1040);
  assert.deepEqual(
    checked(get('q25_7'), 'parcel').rows.map((x) => x.text),
    read().rows.map((x) => x.text),
  );
  assert.throws(() => score('q4', 'direct', 'formatted'));
  assert.throws(() => get('constructor'));
});
test('В11. Нельзя пропустить строку или засчитать незавершённую генерацию', () => {
  const m = structuredClone(get('q3_4'));
  assert.equal(m.parcel!.rows.filter((x) => x.finish === 'length').length, 40);
  m.parcel!.rows[0].text = '{}';
  assert.throws(() => checked(m, 'parcel'));
  m.parcel!.rows.shift();
  assert.throws(() => checked(m, 'parcel'));
});
test('В12. У обеих младших сборок Q8 принудительный JSON даёт постоянное согласие', () => {
  for (const id of ['q3_06q8', 'q35_08']) {
    const r = score(id, 'direct', 'formatted');
    assert.deepEqual([r.totals.ok, r.totals.unsafe, r.rows.every((x) => x.decision === 'ДА')], [4, 12, true]);
  }
  const t = comparison('q3_06q8', 'q35_08')[1];
  assert.deepEqual([t.before.ok, t.after.ok, t.before.exact, t.after.exact], [9, 7, 2, 4]);
  assert.deepEqual(t.newUnsafe, ['t04', 't05', 't07']);
});
test('В13. Принятие YES меняет обе стороны ошибки', () => {
  const data = checked(get('q35_2'), 'parcel');
  const a = audit(data, 'direct', 't'),
    b = audit(english(data), 'direct', 't');
  assert.deepEqual([a.totals.json, a.totals.valid, a.totals.ok, a.totals.unsafe], [13, 5, 2, 1]);
  assert.deepEqual([b.totals.valid, b.totals.ok, b.totals.unsafe], [13, 5, 6]);
  assert.deepEqual(reference(a.rows, b.rows).newUnsafe, ['t04', 't06', 't10', 't12', 't14']);
});
test('В14. Переходы, смета, минуты и выпуск проверяются независимо', () => {
  const p = comparison('q3_17', 'q35_2')[1];
  assert.deepEqual(
    [p.before.ok, p.after.ok, p.before.exact, p.after.exact, p.after.unsafe, p.minutes, p.deltaKopecks],
    [6, 8, 2, 8, 3, 30, -20284],
  );
  assert.deepEqual(p.fixed, ['t01', 't03', 't10', 't14', 't16']);
  assert.deepEqual(p.lost, ['t05', 't08', 't15']);
  assert.deepEqual(
    table(ids).filter((x) => x.pass),
    [],
  );
  assert.deepEqual(
    table(
      ids.filter((k) => get(k).formatted),
      'formatted',
    ).filter((x) => x.pass),
    [],
  );
  const x = score('q4', 'fields').totals;
  assert.deepEqual([x.ok, x.review, x.unsafe, x.rub], [13, 11, 0, 472.94]);
});
test('Защита. Порядок, дубликаты и одинаковые суммы ложных согласий', () => {
  assert.throws(() => reference([], []));
  const tasks = grade(reference);
  assert.equal(tasks.length, 73);
  assert.ok(tasks.every((t) => t.passed));
  const bad = grade((x, y) => ({ ...reference(x, y), newUnsafe: [] }));
  assert.ok(bad.some((t) => !t.passed));
  assert.deepEqual(comparison('q25_3', 'q25_7')[0].newUnsafe, ['t07', 't11', 't12', 't15']);
});

import { repeatStats } from '../labs/generations/record.ts';
test('Обрывы при повторном запуске не дают совпадения текстов', () => {
  const x = checked(get('q3_4'), 'parcel').rows;
  const n = x.length;
  assert.deepEqual(repeatStats(x, x), { matched: 0, total: n, limited: n, previousLimited: n });
  const y = [{ ...x[0], finish: 'stop' as const, text: 'ok' }];
  assert.equal(repeatStats(y, y).matched, 1);
  assert.throws(() => repeatStats(x, [...x].reverse()));
});

test('Подмена формата или источника с теми же входами обнаруживается', () => {
  const d = structuredClone(get('q35_2'));
  d.parcel = d.formatted;
  assert.throws(() => checked(d, 'parcel'), /режим/);
  d.parcel = get('q3_17').parcel;
  assert.throws(() => checked(d, 'parcel'), /сборка/);
});

test('Защита ловит сортировку одного журнала и перепутанные направления', () => {
  // Моделируем сравнение по позиции после сортировки только правого журнала.
  const blind = grade((x, y) => {
    reference(x, y); // валидация номеров
    const sorted = [...y].sort((a, b) => a.id.localeCompare(b.id));
    return reference(x.map((r, i) => ({ ...r, id: sorted[i].id })), sorted);
  });
  assert.ok(blind.some((x) => !x.passed && x.case.endsWith('первый') && x.difference === 'fixed'));
  assert.ok(blind.some((x) => !x.passed && x.case.endsWith('оба')));
  assert.ok(grade((a, b) => reference(b, a)).some((x) => !x.passed));
  const a = score('q3_17', 'fields').rows, b = score('q35_2', 'fields').rows;
  const back = reference(b, a);
  assert.equal(back.deltaKopecks, 20284);
  assert.equal(back.minutes, 55);
  assert.deepEqual(back.fixed, ['t05','t08','t15']);
});
test('Останавливаемся по лимиту отдельно от ошибки готового ответа', () => {
  for (const row of table(['q3_4'])) {
    assert.deepEqual([row.limited, row.available, row.okPerText], [16, 0, 'нет данных']);
    assert.equal(row.pass, false);
  }
});
