/** В11. Заполните отчёт о замене модели. На входе два набора решений, порядок строк может различаться. */
export type Decision = { id: string; ok: boolean; unsafe: boolean; review: boolean; kopecks: number };
export type Report = {
  fixed: string[];
  lost: string[];
  newUnsafe: string[];
  cleared: string[];
  minutes: number;
  deltaKopecks: number;
};
export function assess(before: Decision[], after: Decision[]): Report {
  // Сопоставьте дела по id. При пропуске, повторе или чужом номере бросьте Error.
  // Списки верните по возрастанию id. Время относится ко второй смене.
  return { fixed: [], lost: [], newUnsafe: [], cleared: [], minutes: 0, deltaKopecks: 0 };
}
