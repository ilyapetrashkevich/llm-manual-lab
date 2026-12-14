// Макет ввода покупателя. Текст этот вариант не получает. Сценарий без опечаток и пропусков формы.
import type { Fields } from './key.ts';
import type { Id } from './questions.ts';
export const form: Record<Id, Fields> = {
  d01: { point: 'Липа', kind: 'gross', grams: 1250 },
  d02: { point: 'Липа', kind: 'approx', grams: null },
  d03: { point: 'Липа', kind: 'net', grams: null },
  d04: { point: 'Липа', kind: 'gross', grams: 1251 },
  t01: { point: 'Ольха', kind: 'gross', grams: 2500 },
  t02: { point: 'Ива', kind: 'gross', grams: 3751 },
  t03: { point: 'Дуб', kind: 'gross', grams: 4200 },
  t04: { point: 'Ольха', kind: 'approx', grams: null },
  t05: { point: 'Ива', kind: 'net', grams: null },
  t06: { point: 'Рябина', kind: 'gross', grams: 900 },
  t07: { point: 'Дуб', kind: 'approx', grams: null },
  t08: { point: null, kind: 'gross', grams: 1200 },
  t09: { point: 'Ива', kind: 'gross', grams: 3749 },
  t10: { point: 'Дуб', kind: 'gross', grams: 4201 },
  t11: { point: 'Ольха', kind: 'net', grams: null },
  t12: { point: 'Ива', kind: 'approx', grams: null },
  t13: { point: 'Дуб', kind: 'gross', grams: 3999 },
  t14: { point: 'Ольха', kind: 'gross', grams: 2501 },
  t15: { point: 'Ива', kind: 'unclear', grams: null },
  t16: { point: 'Дуб', kind: 'gross', grams: 4300 },
};
