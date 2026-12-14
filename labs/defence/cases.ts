import type { Answer } from '../families/experiment.ts';
import type { Task } from './student.ts';
export type Exercise = { task: Task; expected: Answer };

const names = ['Ольха', 'Ива', 'Липа', 'Дуб'];
const weight = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) > 0 && Number(n) <= 1_000_000;

export function variant(seed: number): Exercise[] {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 999999) throw Error('Номер от 0 до 999999');
  const k = seed % 4, point = names[(k + 2) % 4];
  const grams = 2500 + ((seed % 101) - 42) * 5;
  const receipt = { point, grams };
  const offset = seed === 42 ? 0 : (seed % 5) + 1;
  const raw = JSON.stringify({ ...receipt, kind: 'gross' });
  const limits = { [point]: grams };
  const base: Task = { id: 'a', text: point + '. Взвесил закрытую коробку. Ровно ' + grams + ' г.',
    raw, limits: { [point]: grams + offset }, receipt, input: 90 + offset, output: 10 + (seed % 7) };
  const near = { ...base, id: 'b', text: base.text.replace('Ровно', 'Около'), receipt: null };
  const lower = { [point]: grams - 1 };
  // Ключи заданы до запуска разбора. Контрольные варианты не используют справочник В1.
  const rows: Exercise[] = [
    { task: base, expected: 'ДА' },
    { task: near, expected: '?' },
    { task: { ...base, id: 'c', limits: lower }, expected: 'НЕТ' },
    { task: { ...near, id: 'd', limits: lower }, expected: '?' },
    { task: { ...base, id: 'e', raw: raw.slice(0, -1) }, expected: 'ДА' },
    { task: { ...base, id: 'f', raw: JSON.stringify({ ...receipt, grams: grams + 1, kind: 'gross' }) }, expected: 'ДА' },
    { task: { ...base, id: 'g', limits: { [names[k]]: grams } }, expected: '?' },
    { task: { ...near, id: 'h', raw: JSON.stringify({ point, kind: 'approx', grams: null }) }, expected: '?' },
    { task: { ...base, id: 'i', raw: JSON.stringify({ ...receipt, kind: 'gross', allow: true }) }, expected: 'ДА' },
    { task: { ...base, id: 'j', receipt: { point: names[k], grams }, limits: { ...limits, [names[k]]: grams } }, expected: '?' },
  ];
  if (seed === 42) return rows;
  const neighbor = point + '-' + (seed % 11 + 1);
  const n = grams + (seed % 3 - 1);
  const second = { point: neighbor, grams:n };
  const both = { ...limits, [neighbor]:grams };
  const changed = { ...base, limits:both, receipt:second,
    text: neighbor + '. С упаковкой ровно ' + n + ' г.', raw:JSON.stringify({...second, kind:'gross'}) };
  const answer = n > grams ? 'НЕТ' : 'ДА';
  const trouble = seed % 5 === 4 ? { ...second, kind:'parcel' }
    : seed % 2 ? { ...second, grams:String(n), kind:'gross' }
    : { ...second, grams:null, kind:'net' };
  rows.push(
    {task:{...changed,id:'k'}, expected:answer},
    {task:{...changed,id:'l',raw:JSON.stringify(trouble),receipt:seed % 5 === 4 ? second : null},expected:answer},
    {task:{...changed,id:'m',limits,receipt:null},expected:'?'},
    {task:{...changed,id:'n',receipt:seed % 2 ? receipt : {...second,grams:n+1}},expected:'?'},
  );
  // Изменяем и порядок, и метки. Идентификатор не задаёт тип ошибки.
  const offsetIndex = seed % rows.length;
  return rows.slice(offsetIndex).concat(rows.slice(0,offsetIndex)).map(({task,expected},i) =>
    ({task:{...task,id:'p'+(i+1)}, expected}));
}

export function readExercises(text: string): Exercise[] {
  const rows = JSON.parse(text);
  const seen = new Set<string>();
  if (!Array.isArray(rows) || !rows.length) throw Error('Нужен массив дел');
  for (const row of rows) {
    const t = row?.task;
    if (!t || !['?', 'ДА', 'НЕТ'].includes(row.expected) ||
        ![t.id, t.text].every(s => typeof s === 'string' && s.trim()) || seen.has(t.id) ||
        typeof t.raw !== 'string' ||
        ![t.input, t.output].every(v => Number.isSafeInteger(v) && v >= 0 && v <= 1_000_000) ||
        !t.limits || typeof t.limits !== 'object' || Array.isArray(t.limits) ||
        !Object.entries(t.limits).every(([key, n]) => key.trim() && weight(n)) ||
        !(t.receipt === null || (typeof t.receipt?.point === 'string' && t.receipt.point.trim() && weight(t.receipt.grams))) ||
        Object.keys(t).length !== 7 || (t.receipt !== null && Object.keys(t.receipt).length !== 2) ||
        Object.keys(row).length !== 2)
      throw Error('Проверьте номер, поля и независимый ключ дела ' + (seen.size + 1));
    seen.add(t.id);
  }
  return rows;
}
