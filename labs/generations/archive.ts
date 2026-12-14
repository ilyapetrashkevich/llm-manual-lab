/** Журналы относятся только к фиксированным входам этого тома. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deepStrictEqual, strictEqual, ok } from 'node:assert';
import { archiveHash } from './digest.ts';
import { inputs } from './inputs.ts';

export type Suite = keyof typeof inputs;
export type Row = {
  id: string;
  text: string;
  input: number;
  output: number;
  finish?: 'stop' | 'length';
  ms?: number;
};
export type Batch = { sourceDigest: string | null; mode: 'free' | 'json'; promptsHash: string; rows: Row[] };
export type Entry = {
  title: string;
  tag: string | null;
  date: string;
  version: string;
  digest: string | null;
  templateHash: string | null;
  runner: string | null;
  parameters: number | null;
  quant: string | null;
  think: false | null;
} & Partial<Record<Suite, Batch>>;
export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const raw = readFileSync(new URL('archive.json', import.meta.url), 'utf8');
strictEqual(sha(raw), archiveHash, 'Журнал изменился. Возьмите исходный архив этой редакции');
const catalog: Record<string, Entry> = JSON.parse(raw);
export const ids = Object.keys(catalog);
export const modern = ids.filter((k) => k.startsWith('q3') || k === 'q4');
export const options = { temperature: 0, seed: 17, num_ctx: 4096, num_predict: 256 };
export function get(id: string) {
  if (!Object.hasOwn(catalog, id)) throw Error('Нет записи ' + id + '. Выполните npm run models -- list');
  return catalog[id];
}
export function checked(entry: Entry, suite: Suite) {
  const batch = entry[suite];
  if (!batch) throw Error('Для этой сборки нет записи ' + suite);
  strictEqual(batch.sourceDigest, entry.digest, 'Другая сборка');
  strictEqual(batch.mode, String(suite) === 'formatted' ? 'json' : 'free', 'Другой режим');
  strictEqual(batch.promptsHash, sha(JSON.stringify(inputs[suite])), 'Изменились запросы');
  deepStrictEqual(
    batch.rows.map((x) => x.id),
    inputs[suite].map((x) => x.id),
    'Нарушены состав или порядок',
  );
  for (const r of batch.rows) {
    strictEqual(typeof r.text, 'string');
    ok([r.input, r.output].every((n) => Number.isSafeInteger(n) && n > 0) && r.output <= options.num_predict);
    if (entry.tag) {
      ok(Number.isFinite(r.ms) && r.ms! > 0);
      ok(
        r.finish === 'stop' || (r.finish === 'length' && r.output === options.num_predict && r.text === ''),
        'Проверьте остановку',
      );
    }
  }
  return {
    ...batch,
    model: entry.tag ?? entry.title,
    date: entry.date,
    version: entry.version,
    digest: entry.digest ?? 'unknown',
    options: entry.tag ? { ...options } : {},
    ...(String(suite) === 'formatted' ? { format: 'json' as const } : {}),
  };
}
export function list() {
  console.table(
    ids.map((id) => {
      const m = get(id);
      return {
        id,
        model: m.title,
        parameters: m.parameters,
        quant: m.quant,
        runner: m.runner,
        tag: m.tag ?? 'запись сервера',
        digest: m.digest?.slice(0, 12),
      };
    }),
  );
}
export function changes(a: { id: string; ok: boolean }[], b: { id: string; ok: boolean }[]) {
  deepStrictEqual(
    a.map((x) => x.id),
    b.map((x) => x.id),
  );
  return {
    fixed: b.filter((x, i) => x.ok && !a[i].ok).map((x) => x.id),
    lost: b.filter((x, i) => !x.ok && a[i].ok).map((x) => x.id),
  };
}
