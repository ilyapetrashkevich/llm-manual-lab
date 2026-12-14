/**
 * Единственное место разбора сумм из ответа модели. live-lab проверяет конфликт цен,
 * live-evaluate показывает первую и проверяет весь список.
 */

/** Фильтр целых сумм с ₽, «руб.» или словом «рубль» в нескольких формах: «Цена 300 ₽» даёт [300], «1 200 ₽» даёт [1200]. */
export function extractPrices(text: string): number[] {
  return [...text.matchAll(/(?<![\d.,])(\d+(?:[ \u00a0\u202f]\d{3})*)\s*(?:₽|руб(?:ль|ля|лей|\.)?(?!\p{L}))/giu)]
    .map((match) => Number(match[1].replace(/[\s\u00a0]/gu, '')))
    .filter((n) => Number.isFinite(n));
}

/** Первая сумма или null, если фильтр ничего не нашёл. */
export function firstPrice(text: string): number | null {
  return extractPrices(text)[0] ?? null;
}
