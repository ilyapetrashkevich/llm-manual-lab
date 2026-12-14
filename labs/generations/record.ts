/** Добровольный повтор на уже установленной локальной сборке. Без скачивания и без ключей. */
import { writeFileSync } from 'node:fs';
import { strictEqual, ok } from 'node:assert';
import { get, checked, options, sha, type Row, type Suite } from './archive.ts';
import { inputs } from './inputs.ts';
async function api(endpoint: string, body?: object) {
  const response = await fetch('http://127.0.0.1:11434/api/' + endpoint, {
    method: body ? 'POST' : 'GET',
    body: JSON.stringify(body),
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(150000),
  });
  if (!response.ok) throw Error('Локальная Ollama, ' + endpoint + ', HTTP ' + response.status);
  return response.json();
}
export function repeatStats(rows: Row[], previous: Row[]) {
  strictEqual(rows.length, previous.length);
  let matched = 0;
  rows.forEach((r, i) => {
    const old = previous[i];
    strictEqual(r.id, old.id);
    if (r.finish === 'stop' && old.finish === 'stop' && r.text.trim() && r.text === old.text) matched++;
  });
  return {
    matched,
    total: rows.length,
    limited: rows.filter((r) => r.finish === 'length').length,
    previousLimited: previous.filter((r) => r.finish === 'length').length,
  };
}
export async function record(id: string, suite: Suite) {
  const spec = get(id),
    model = spec.tag;
  if (!model) throw Error('Для сервера доступна только исходная запись');
  const expected = checked(spec, suite);
  async function verify() {
    const tag = (await api('tags')).models.find(
      (x: { name: string }) => x.name.toLowerCase() === model!.toLowerCase(),
    );
    ok(tag && !tag.remote_model && !tag.remote_host, 'Нужна установленная локальная сборка ' + model);
    strictEqual(tag.digest, spec.digest, 'Под тем же тегом другие веса');
    strictEqual(tag.details.quantization_level, spec.quant);
    strictEqual(tag.details.runner, spec.runner);
  }
  await verify();
  const info = await api('show', { model });
  ok(!info.remote_model && !info.remote_host);
  strictEqual(sha(info.template ?? ''), spec.templateHash, 'Изменился шаблон диалога');
  const version = (await api('version')).version;
  if (version !== spec.version) console.warn('Версия Ollama изменилась', spec.version, version);
  const params = { model, stream: false, think: spec.think ?? undefined };
  const date = new Date().toISOString();
  await api('chat', {
    ...params,
    options: { ...options, num_predict: 4 },
    messages: [{ role: 'user', content: 'Сколько будет 1+1? Ответь цифрой.' }],
  });
  const rows: Row[] = [];
  for (const { id: rowId, system, user } of inputs[suite]) {
    const t = performance.now();
    const r = await api('chat', {
      ...params,
      options,
      format: String(suite) === 'formatted' ? 'json' : undefined,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });
    const ms = Math.round((performance.now() - t) * 10) / 10;
    ok(
      r.done &&
        r.model.toLowerCase() === model.toLowerCase() &&
        typeof r.message?.content === 'string' &&
        r.prompt_eval_count < options.num_ctx - options.num_predict,
    );
    rows.push({
      id: rowId,
      input: r.prompt_eval_count,
      output: r.eval_count,
      ms,
      finish: r.done_reason,
      text: r.done_reason === 'stop' ? r.message.content : '',
    });
  }
  await verify();
  const result = checked(
    {
      ...spec,
      version,
      date,
      [suite]: {
        sourceDigest: spec.digest,
        mode: String(suite) === 'formatted' ? 'json' : 'free',
        promptsHash: expected.promptsHash,
        rows,
      },
    },
    suite,
  );
  const file = 'local-' + id + '-' + suite + '-' + Date.now() + '.json';
  writeFileSync(
    file,
    JSON.stringify(
      {
        ...result,
        runner: spec.runner,
        think: spec.think,
        templateHash: spec.templateHash,
        quant: spec.quant,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx', mode: 0o600 },
  );
  console.log(file, 'Совпадения завершённых текстов и остановки по лимиту', repeatStats(rows, expected.rows));
  return result;
}
