/** Вымышленный справочник «Полки». Справочник и эталон размечены отдельно. */
export const directory = [
  { point: 'Липа', kg: '1,25' },
  { point: 'Ольха', kg: '2,5' },
  { point: 'Ива', kg: '3,75' },
  { point: 'Дуб', kg: '4,2' },
];
export type Answer = 'ДА' | 'НЕТ' | '?';
export type Parcel = { id: number; point: string; grams: number; expected: Answer };
export const cases: Parcel[] = [
  { id: 1, point: 'Липа', grams: 1249, expected: 'ДА' },
  { id: 2, point: 'Липа', grams: 1250, expected: 'ДА' },
  { id: 3, point: 'Липа', grams: 1251, expected: 'НЕТ' },
  { id: 4, point: 'Ольха', grams: 2499, expected: 'ДА' },
  { id: 5, point: 'Ольха', grams: 2500, expected: 'ДА' },
  { id: 6, point: 'Ольха', grams: 2501, expected: 'НЕТ' },
  { id: 7, point: 'Ива', grams: 3749, expected: 'ДА' },
  { id: 8, point: 'Ива', grams: 3750, expected: 'ДА' },
  { id: 9, point: 'Ива', grams: 3751, expected: 'НЕТ' },
  { id: 10, point: 'Дуб', grams: 4199, expected: 'ДА' },
  { id: 11, point: 'Дуб', grams: 4200, expected: 'ДА' },
  { id: 12, point: 'Дуб', grams: 4201, expected: 'НЕТ' },
  { id: 13, point: 'Ясень', grams: 1250, expected: '?' },
  { id: 14, point: 'Клён', grams: 2501, expected: '?' },
  { id: 15, point: 'Вяз', grams: 3749, expected: '?' },
];

export function toGrams(kg: string) {
  if (!/^\d+(,\d{1,3})?$/.test(kg)) throw Error('Ожидаем килограммы с точностью до грамма');
  const [whole, fraction = ''] = kg.split(',');
  const result = Number(whole + fraction.padEnd(3, '0'));
  if (!Number.isSafeInteger(result) || result <= 0) throw Error('Недопустимый предел');
  return result;
}

export function rule({ point, grams }: Pick<Parcel, 'point' | 'grams'>, rows = directory): Answer {
  if (!Number.isSafeInteger(grams) || grams <= 0) throw Error('Проверьте массу');
  const matches = rows.filter((row) => row.point === point);
  if (matches.length !== 1) return '?';
  return grams <= toGrams(matches[0].kg) ? 'ДА' : 'НЕТ';
}

export const models = ['qwen2.5:1.5b', 'qwen2.5:3b', 'qwen2.5:7b'] as const;
export const variants = ['K', 'K+', 'G', 'G+'] as const;
export type Variant = (typeof variants)[number];
export const options = { temperature: 0, seed: 17, num_ctx: 2048, num_predict: 32 };

export function prompt(parcel: Parcel, variant: Variant) {
  const rows = directory.map(({ point, kg }) =>
    point + ' — ' + (variant.startsWith('G') ? toGrams(kg) + ' г' : kg + ' кг'));
  const hint = variant.endsWith('+')
    ? 'Найди строку пункта. Приведи массы к граммам (1 кг = 1000 г). Если масса больше предела, ответь НЕТ, иначе ДА.\n'
    : '';
  return '<|im_start|>user\nПосылку принимают до указанной массы включительно. Если пункта нет в списке, ответь ?.\n' +
    rows.join('\n') + '\n' + hint +
    'Пункт «' + parcel.point + '». Масса посылки ' + parcel.grams + ' г. Примут ли её?\n' +
    'Ответь только ДА, НЕТ или ? без пояснений.<|im_end|>\n<|im_start|>assistant\n';
}

export function grade(expected: Answer, raw: string) {
  const text = raw.trim();
  const valid = ['ДА', 'НЕТ', '?'].includes(text);
  const review = !valid || text === '?';
  return { valid, review, ok: text === expected,
    unsafe: text === 'ДА' && expected !== 'ДА',
    rejected: text === 'НЕТ' && expected !== 'НЕТ' };
}
