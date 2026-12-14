import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import * as reference from './reference.ts';
import * as student from './student.ts';
import { readExercises, variant, type Exercise } from './cases.ts';

export type Solver = Pick<typeof student, 'decide' | 'charge'>;
function evaluate(solver: Solver, {task, expected}: Exercise) {
  const result = solver.decide(structuredClone(task));
  const bill = (x: typeof expected) => solver.charge(x, expected, task.input, task.output);
  return { ...result, draftCost: bill(result.draft), checkedCost: bill(result.checked) };
}
export function grade(solver: Solver, cases = [42, 19, 0, 107].flatMap(variant)) {
  return cases.map(row => {
    const target = evaluate(reference, row);
    const {id, limits} = row.task;
    try {
      const result = evaluate(solver, row);
      const key = (Object.keys(target) as (keyof typeof target)[])
        .find(k => !isDeepStrictEqual(target[k], result[k]));
      const passed = isDeepStrictEqual(result, target);
      return {id, limits, result, passed, difference: key ?? (passed ? undefined : 'структура'),
        expectedValue: key ? target[key] : undefined};
    } catch (e) { return {id, limits, passed: false, difference: String(e)}; }
  });
}
if (import.meta.main) {
  const teacher = process.argv.includes('--reference');
  const [cmd = 'show', arg, ...extra] = process.argv.slice(2).filter(v => v !== '--reference');
  if (extra.length || !['show','run','file','check'].includes(cmd) ||
      (cmd === 'file' && !arg) || (cmd === 'check' && arg) ||
      (cmd !== 'file' && arg !== undefined && !/^\d{1,6}$/.test(arg)))
    throw Error('npm run project -- show 42 | run 42 | file путь | check [--reference]');
  const tasks = cmd === 'file' ? readExercises(readFileSync(arg, 'utf8')) : variant(Number(arg ?? 42));
  if (cmd === 'show') console.log(JSON.stringify(tasks.map(({task}) => task), null, 2));
  else {
    console.log(teacher ? 'Эталон книги' : 'Работа читателя · decide и charge');
    const rows = grade(teacher ? reference : student, cmd === 'check' ? undefined : tasks);
    const errors = rows.filter(r => !r.passed);
    if (cmd !== 'check') console.log(JSON.stringify(rows, null, 2));
    else if (errors.length) console.log('Первое расхождение', errors[0]);
    console.log('Совпало с проверкой', rows.length - errors.length, 'из', rows.length);
    if (errors.length) process.exitCode = 1;
  }
}
