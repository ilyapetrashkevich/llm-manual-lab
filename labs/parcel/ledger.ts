import { isDeepStrictEqual } from 'node:util';
import { audit, read } from './run.ts';
import { groups as submittedGroups, summarize, type Row, type Summary } from './student.ts';

// Состав задания определяет проверяющий. Иначе пустой список уберёт все испытания.
const groups = ['form','fields','direct','fields+','direct+','fields+guard','direct+guard'] as const;
export function checkGroups(input:unknown) {
  if (!isDeepStrictEqual(input,groups)) throw Error('Изменён состав групп ведомости');
}

export function ledger(): Row[] {
  checkGroups(submittedGroups);
  const original = read(), formatted = read('formatted.json');
  return groups.flatMap(group => {
    const route = group === 'form' ? 'form' : group.startsWith('direct') ? 'direct' : 'fields';
    return audit(group.includes('+') ? formatted : original, route, 't', group.endsWith('guard'))
      .rows.map(({id,input,output,unsafe,falseNo,review}) => ({group,id,input,output,unsafe,falseNo,review}));
  });
}

export function reference(rows: Row[]): Summary {
  if (rows.length !== groups.length * 16) throw Error('Размер ведомости');
  const report = {} as Summary;
  for (const group of groups) {
    const found = rows.filter(r => r.group === group);
    const missing = new Set(Array.from({length:16},(_,i) => 't' + String(i + 1).padStart(2,'0')));
    for (const r of found) if (!missing.delete(r.id)) throw Error(group + ': ' + r.id);
    if (missing.size) throw Error('Неполная группа ' + group);
    report[group] = { kopecks: 0, minutes: 0 };
  }
  for (const r of rows) {
    report[r.group].kopecks += r.input + 3*r.output + 30000*Number(r.unsafe)
      + 10000*Number(r.falseNo) + 4000*Number(r.review);
    report[r.group].minutes += 5*Number(r.review);
  }
  return report;
}

export function gradeLedger(solve: typeof summarize) {
  const rows = ledger();
  function valid(label: string, input: Row[]) {
    const expected = reference(input);
    try {
      const result = solve(structuredClone(input));
      return {label, passed:isDeepStrictEqual(result,expected),result};
    } catch (e) { return {label,passed:false,error:String(e)}; }
  }
  const extra = rows.map((r,i) => ({...r, input:r.input+i, review:i%3 === 0,unsafe:false,falseNo:false}));
  const tests: {label:string;passed:boolean;result?: Summary}[] = [
    valid('смена', rows), valid('другая смена',extra.reverse()),
  ];
  for (const group of groups) for (const mode of ['пропуск','повтор','чужой']) {
    // Каждый вид порчи проверяется отдельно от остальных на копии полной смены.
    const ids = mode === 'чужой' ? ['t00','t17','t99','d02'] : ['t01'];
    const failed = ids.filter(id => {
      const copy = structuredClone(rows);
      const i = copy.findIndex(r => r.group === group && r.id === 't02');
      if (mode === 'пропуск') copy.splice(i,1);
      else copy[i].id = id;
      try { solve(copy); } catch (e) { return !(e instanceof Error); }
      return true;
    });
    tests.push({label: [group, mode, ...failed].join(' '), passed: !failed.length});
  }
  return tests;
}

if (import.meta.main) {
  const mode = process.argv[2];
  if (mode === 'rows') console.log(JSON.stringify(ledger(),null,2));
  else if (!mode || mode === '--reference') {
    const results = gradeLedger(mode ? reference : summarize);
    console.log(mode ? 'Сверка автора' : 'Работа читателя', results[0].result);
    const errors = results.filter(t => !t.passed);
    if (errors.length) { console.table(errors); process.exitCode=1; }
    console.log('Пройдено',results.length-errors.length,'из',results.length);
  } else throw Error('npm run ledger [-- rows | --reference]');
}
