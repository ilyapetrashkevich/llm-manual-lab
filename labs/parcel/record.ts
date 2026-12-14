// Дополнительный опыт. Нужна уже установленная локальная модель.
import { writeFileSync } from 'node:fs';
import { prompts } from './questions.ts';
import { validate, options, promptsHash, type Snapshot } from './run.ts';

async function local(path: string, body?: object) {
  const response = await fetch('http://127.0.0.1:11434/api/' + path, {
    method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error', signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw Error(path + ' ' + response.status);
  return response.json();
}

export async function record(json = false) {
  const model = 'qwen2.5:7b';
  const version = (await local('version')).version;
  const tag = (await local('tags')).models.find((m: { name: string }) => m.name === model);
  if (!tag?.digest || tag.details?.format !== 'gguf') throw Error('Нет локальных весов ' + model);
  const info = await local('show', { model });
  if (info.remote_model || info.remote_host) throw Error('Нужна локальная сборка');
  const data: Snapshot = {
    version, date: new Date().toISOString(), model, digest: tag.digest, options,
    promptsHash: promptsHash(), rows: [], format: json ? 'json' : undefined,
  };
  for (const { id, system, user } of prompts()) {
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
    const r = await local('chat', { model, messages, stream: false, options, format: data.format });
    if (!r.done || r.model !== model || !r.prompt_eval_count ||
        r.prompt_eval_count + options.num_predict >= options.num_ctx)
      throw Error('Проверьте ответ и длину запроса ' + id);
    data.rows.push({ id, text: r.message.content, input: r.prompt_eval_count, output: r.eval_count });
  }
  validate(data);
  return data;
}
if (import.meta.main) {
  if (process.argv[2] && process.argv[2] !== '--json') throw Error('Укажите только --json');
  const data = await record(process.argv.includes('--json'));
  const name = 'local-' + Date.now() + '.json';
  writeFileSync(new URL(name, import.meta.url), JSON.stringify(data, null, 2) + '\n', { flag:'wx' });
  console.log('npm run parcel -- detail ' + name);
}
