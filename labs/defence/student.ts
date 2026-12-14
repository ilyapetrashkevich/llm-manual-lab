import type { Answer } from '../families/experiment.ts';
export type Weighing = { point: string; grams: number };
export type Task = {
  id: string; text: string; raw: string; input: number; output: number;
  limits: Record<string, number>; receipt: Weighing | null;
};
export type Outcome = {
  parsed: boolean; draft: Answer; checked: Answer;
  reason: 'format' | 'missing' | 'unknown' | 'unconfirmed' | 'conflict' | 'confirmed';
};
export type Bill = { kopecks: number; minutes: number };

// До выбора действия ключ, цена ошибки и ответ проверяющего недоступны.
export function decide(task: Task): Outcome {
  return { parsed: false, draft: '?', checked: '?', reason: 'format' };
}

// Эталонное действие открывают только после решения.
export function charge(answer: Answer, expected: Answer, input: number, output: number): Bill {
  return { kopecks: 0, minutes: 0 };
}
