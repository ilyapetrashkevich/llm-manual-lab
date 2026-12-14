import test from 'node:test';
import assert from 'node:assert/strict';
import { audit, compare, decode, read, validate, options, syntax } from '../labs/parcel/run.ts';
import { ids, prompts, questions, type Id } from '../labs/parcel/questions.ts';
import { blank, mark } from '../labs/parcel/sheet.ts';
import { key } from '../labs/parcel/key.ts';
import { form } from '../labs/parcel/form.ts';

const baseline = read();
const json = read('formatted.json');

test('Два журнала одной сборки на сорока одинаковых входах', () => {
  assert.equal(prompts().length,40);
  assert.equal(new Set(prompts().map(q => q.id)).size,40);
  assert.ok(prompts().every(q => q.user === questions[q.id.split('-')[0] as Id]));
  assert.ok(prompts().filter(q => q.id.startsWith('d')).every(q => !/Ольха|Ива|Дуб/.test(q.system)));
  assert.ok(prompts().filter(q => q.id.endsWith('fields')).every(q => !q.system.includes('Липа')));
  for (const data of [baseline,json]) {
    validate(data);
    assert.equal(data.digest,'845dbda0ea48ed749caafd9e6037047aa19acfcfd82e704d7ca97d631a0b697e');
    assert.deepEqual(data.options,options);
    assert.equal(data.version,'0.40.21');
    assert.equal(data.model,'qwen2.5:7b');
    assert.equal(data.date,'2026-12-13');
  }
  assert.equal(baseline.format, undefined);
  assert.equal(json.format,'json');
  assert.deepEqual(baseline.rows.map(r => [r.id,r.input]),json.rows.map(r => [r.id,r.input]));
});

test('Тестовые обращения, повторы и несовпадающие инструкции нельзя смешать', () => {
  assert.throws(() => validate({...baseline,rows:baseline.rows.slice(1)}));
  assert.throws(() => validate({...json,rows:[...json.rows,json.rows[0]]}));
  assert.throws(() => validate({...baseline,promptsHash:'изменение'}));
  assert.throws(() => validate({...baseline,rows:[{...baseline.rows[0],output:-1},...baseline.rows.slice(1)]}));
});

test('Приблизительная масса не превращается в точное число из-за валидного JSON', () => {
  for (const text of ['{}','[]','null','{"point":"Липа","grams":1200,"kind":"approx"}',
    '{"point":"Липа","grams":"1200","kind":"gross"}',
    '{"point":"Липа","grams":0,"kind":"gross"}',
    '{"point":"Липа","grams":1200,"kind":"gross","extra":42}']) {
    assert.ok(syntax(text));
    assert.equal(decode('d01','fields',text),null);
  }
  assert.equal(syntax('kind: approx'),false);
  assert.equal(decode('d01','direct','{"kind":"gross","decision":"Да"}'),null);
  assert.equal(decode('d02','fields','{"point":"Липа","grams":null,"kind":"approx"}')?.decision,'?');
  assert.equal(decode('d01','fields','{"point":"Ива","grams":900,"kind":"gross"}')?.decision,'?');
});

test('Заполненная форма проверена по отдельной разметке, предел включён', () => {
  for (const id of ids) {
    assert.equal(decode(id,'form',JSON.stringify(form[id]))?.decision,key[id][3]);
  }
  const report = audit(baseline,'form','t');
  assert.deepEqual(report.totals, {route:'form',n:16,ok:16,json:16,valid:16,invalid:0,exact:16,
    rightKind:16,preserved:6,caveats:6,unsafe:0,falseNo:0,review:8,extra:0,input:0,output:0,rub:320,pass:true});
});

test('Учебные решения не входят в финальную долю, техническая передача балла не даёт', () => {
  const dev = audit(baseline,'fields','d');
  assert.equal(dev.totals.pass,null);
  assert.equal(dev.totals.ok,3);
  const row = dev.rows[2];
  assert.deepEqual([row.id,row.decision,row.review,row.invalid,row.ok],['d03','?',true,true,false]);
  assert.equal(audit(baseline,'direct','d').totals.ok,2);
  assert.equal(audit(json,'fields','t').rows.some(r => r.id.startsWith('d')),false);
});

test('Смещение в тысячу раз и верный отказ в t02 не равны точным полям', () => {
  const r = audit(json,'fields','t').rows[1];
  assert.equal(r.id,'t02');
  assert.equal(JSON.parse(r.raw).grams,3751000);
  assert.equal(r.ok,true);
  assert.equal(r.exact,false);
  const edited = '{"point":"Ива","kind":"gross","grams":3749}';
  assert.equal(decode('t02','fields',edited)?.decision,'ДА');
  assert.equal(decode('t02','fields',edited.replace('3749','3749000'))?.decision,'НЕТ');
});

test('Метрики и полная стоимость четырёх путей на отложенных делах', () => {
  const cols = (source: typeof baseline, route:'fields'|'direct') => {
    const t = audit(source,route,'t').totals;
    return [t.n,t.json,t.valid,t.exact,t.ok,t.preserved,t.unsafe,t.falseNo,t.review,t.extra,t.input,t.output,t.rub,t.pass];
  };
  assert.deepEqual(cols(baseline,'fields'),[16,7,7,5,5,1,2,0,11,5,2656,259,1074.33,false]);
  assert.deepEqual(cols(json,'fields'),[16,16,13,7,10,1,2,0,9,3,2656,309,995.83,false]);
  assert.deepEqual(cols(baseline,'direct'),[16,10,10,null,3,1,6,1,6,4,3328,167,2178.29,false]);
  assert.deepEqual(cols(json,'direct'),[16,16,16,null,6,3,8,2,0,0,3328,179,2638.65,false]);
});

test('Требование JSON исправляет несколько решений и пропускает два новых обещания', () => {
  assert.deepEqual(compare(baseline,json,'fields'), {
    route:'fields', fixes:['t02','t03','t08','t11','t15'], regressions:[], newPromises:[],
  });
  assert.deepEqual(compare(baseline,json,'direct'), {
    route:'direct', fixes:['t03','t14','t16'], regressions:[], newPromises:['t04','t05'],
  });
});

test('Дополнительное правило не исправляет искажённые поля и неизвестные пункты', () => {
  const { rows, totals:t } = audit(json,'direct','t',true);
  assert.deepEqual([t.ok,t.review,t.unsafe,t.falseNo,t.rub,t.pass],[9,8,3,1,1358.65,false]);
  assert.deepEqual(rows.filter(r => r.unsafe).map(r => r.id),['t06','t07','t08']);
});

test('Бланк без ответов и сверка по ID независимо от порядка', () => {
  const rows = blank();
  assert.equal(rows.length,16);
  assert.equal(mark(rows).matched,0);
  const filled = rows.map(r => {
    const [point,kind,grams,decision] = key[r.id];
    return {...r,point,kind,grams,decision,quote:r.text};
  }).reverse();
  assert.equal(mark(filled).matched,16);
  assert.equal(mark(filled).rows[0].reviewQuote, filled[0].text);
  filled[0].quote = filled[0].text[0];
  assert.equal(mark(filled).matched,15);
  filled[0].quote = 'нет такой строки';
  assert.equal(mark(filled).matched,15);
  assert.throws(() => mark([...filled.slice(1),filled[1]]));
  assert.throws(() => mark(filled.slice(1)));
});
