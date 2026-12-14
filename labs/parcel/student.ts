// В9. Ведомость после независимой разметки. Порядок групп и строк произвольный.
export const groups = ['form','fields','direct','fields+','direct+','fields+guard','direct+guard'] as const;
export type Group = typeof groups[number];
export type Row = {
  group: Group; id: string; input: number; output: number;
  unsafe: boolean; falseNo: boolean; review: boolean;
};
export type Summary = Record<Group, { kopecks: number; minutes: number }>;

export function summarize(rows: Row[]): Summary {
  // Проверьте состав каждой группы до расчёта. При ошибке бросьте Error.
  // Замените заготовку собственной функцией.
  return {} as Summary;
}
