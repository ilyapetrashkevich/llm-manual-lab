import { K, random, type Example } from './model.ts';

export type Row = { tokens: number[]; y: number };
export type Split = 'train' | 'valid' | 'test';

export function partition(a: number, b: number): Split {
  if (a === b) return 'train';
  if (Math.floor(a / 2) === Math.floor(b / 2)) return 'test';
  const pair = (x: number) => Math.floor(((x + K - 1) % K) / 2);
  return pair(a) === pair(b) ? 'valid' : 'train';
}

export function corpus() {
  const data: Record<Split, Row[]> = { train: [], valid: [], test: [] };
  for (let a = 0; a < K; a++)
    for (let b = 0; b < K; b++)
      for (const s of [0, 1]) data[partition(a, b)].push({ tokens: [a, b, K + s], y: s ? b : a });
  return data;
}

export function labels(rows: Row[]): Example[] {
  return rows.map(({ tokens, y }) => ({ tokens, task: { kind: 'label', target: y } }));
}

export function rename(rows: Row[]) {
  return rows.map(({ tokens, y }) => ({ tokens, y: y < 2 ? 1 - y : y }));
}

export function shuffled(rows: Row[]) {
  const draw = random(2026);
  const numbers = rows.map((r) => r.y);
  for (let i = numbers.length - 1; i > 0; i--) {
    const j = Math.floor(draw() * (i + 1));
    [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
  }
  return rows.map(({ tokens }, i) => ({ tokens, y: numbers[i] }));
}
