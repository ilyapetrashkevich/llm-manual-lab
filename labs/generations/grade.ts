import { isDeepStrictEqual } from 'node:util';
import { score, reference, routes } from './run.ts';
import { assess, type Decision, type Report } from './student.ts';
import type { Suite } from './archive.ts';

type Solver = typeof assess;
type Route = (typeof routes)[number];
type Result = { case: string; passed: boolean; difference?: string };
const input = (id: string, r: Route, s: Suite): Decision[] =>
  score(id, r, s).rows.map(({ id, ok, unsafe, review, kopecks }) => ({ id, ok, unsafe, review, kopecks }));
const turn = (x: Decision[], n: number) => x.slice(n).concat(x.slice(0, n));

export function compare(solve: Solver, a: Decision[], b: Decision[]) {
  const expected = reference(a, b);
  try {
    const result = solve(structuredClone(a), structuredClone(b));
    const key = (Object.keys(expected) as (keyof Report)[]).find(
      (k) => !isDeepStrictEqual(expected[k], result?.[k]));
    if (key) return { result, passed: false, difference: key, expected: expected[key] };
    if (!isDeepStrictEqual(result, expected))
      return { result, passed: false, difference: 'состав отчёта' };
    return { result, passed: true };
  } catch (error) {
    return { passed: false, difference: String(error) };
  }
}

export function grade(solve: Solver): Result[] {
  const tests: Result[] = [];
  const pairs: [string, string, Suite][] = [
    ['q3_06q8', 'q35_08', 'parcel'], ['q3_17', 'q35_2', 'parcel'],
    ['q3i_4', 'q35_4', 'parcel'], ['q35_2', 'q35_4', 'parcel'],
    ['q25_3', 'q25_7', 'parcel'], ['q3_06q8', 'q35_08', 'formatted'],
    ['q3_17', 'q35_2', 'formatted'], ['q35_4', 'q4', 'parcel'],
  ];
  for (const [a, b, s] of pairs) {
    for (const route of routes) {
      const x = input(a, route, s), y = input(b, route, s);
      for (const [name, first, second] of [
        ['второй', x, [...y].reverse()],
        ['первый', turn(x, 1), y],
        ['оба', turn(x, 3), turn(y, 7)],
        ['обратно', turn(y, 5), turn(x, 2)],
      ] as const) {
        const { passed, difference } = compare(solve, first, second);
        tests.push({ case: [a, b, s, route, name].join(' '), passed, difference });
      }
    }
  }
  const x = input('q3_17', 'fields', 'parcel');
  for (const [label, build] of [
    ['пропуск', () => x.slice(1)],
    ['повтор', () => [...x.slice(0, -1), x[0]]],
    ['чужой номер', () => [...x.slice(1), { ...x[0], id: 't99' }]],
  ] as const) {
    for (const side of [0, 1, 2]) {
      let passed = false;
      const args: [Decision[], Decision[]] = [side === 1 ? x : build(), side === 0 ? x : build()];
      try {
        solve(structuredClone(args[0]), structuredClone(args[1]));
      } catch (e) {
        passed = e instanceof Error;
      }
      tests.push({ case: [label, ['до', 'после', 'оба'][side]].join(' '), passed,
        difference: passed ? undefined : 'нужен Error до расчёта' });
    }
  }
  return tests;
}
if (import.meta.main) {
  const args = process.argv.slice(2);
  const teacher = args.includes('--reference');
  const solve = teacher ? reference : assess;
  const [op, a, b, route, mode, ...rest] = args.filter((x) => x !== '--reference');
  console.log(teacher ? 'Эталон книги · reference' : 'Работа читателя · assess');
  if (op === '--pair' && a && b && (route === 'direct' || route === 'fields') &&
      (!mode || mode === 'json') && !rest.length) {
    const suite = mode ? 'formatted' : 'parcel';
    const check = compare(solve, turn(input(a, route, suite), 1), input(b, route, suite));
    console.log(JSON.stringify({ a, b, route, suite, ...check }, null, 2));
    if (!check.passed) process.exitCode = 1;
  } else if (op === undefined) {
    const tasks = grade(solve);
    const bad = tasks.filter((t) => !t.passed);
    if (bad.length) console.table(bad.slice(0, 10));
    console.log('Пройдено', tasks.length - bad.length, 'из', tasks.length);
    if (bad.length) process.exitCode = 1;
  } else throw Error('npm run defence -- [--pair q3_17 q35_2 fields [json]] [--reference]');
}
