/** Только локальная Ollama. Повтор сохраняется отдельно от снимка книги. */
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { cases, models, options, prompt, variants } from './experiment.ts';

const host = 'http://127.0.0.1:11434/api/';
async function local(path: string, body?: object) {
  const response = await fetch(host + path, {
    method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error', signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw Error(path + ' ' + response.status);
  return response.json();
}

export async function record() {
  const version = (await local('version')).version;
  const tags = (await local('tags')).models;
  const runs = [];
  for (const model of models) {
    const tag = tags.find((m: { name: string }) => m.name === model);
    if (!tag?.digest || tag.details?.format !== 'gguf') throw Error('Нет локальной модели ' + model);
    const info = await local('show', { model });
    if (info.remote_model || info.remote_host) throw Error('Нужны локальные веса');
    const observations = [];
    for (const parcel of cases) {
      for (const variant of variants) {
        const input = prompt(parcel, variant);
        const x = await local('generate', { model, prompt: input, stream: false, raw: true, options });
        if (x.model !== model || !x.done || typeof x.response !== 'string' || !x.prompt_eval_count ||
            !x.eval_count || x.prompt_eval_count + options.num_predict >= options.num_ctx)
          throw Error('Проверьте ответ Ollama и длину запроса');
        observations.push({
          id: parcel.id, variant, sha256: createHash('sha256').update(input).digest('hex'),
          text: x.response, stop: x.done_reason, input: x.prompt_eval_count, output: x.eval_count,
          cached: x.prompt_eval_cached_count ?? null, totalNs: x.total_duration, loadNs: x.load_duration,
        });
      }
    }
    runs.push({ model, digest: tag.digest, bytes: tag.size, quantization: tag.details.quantization_level,
      parameters: info.model_info['general.parameter_count'], observations });
    console.error(model, observations.length);
  }
  return { version, date: new Date().toISOString(), options, runs };
}

if (import.meta.main) {
  const snapshot = await record();
  const path = new URL('./local-' + Date.now() + '.json', import.meta.url);
  writeFileSync(path, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' });
  console.log('node labs/families/run.ts', path.pathname.split('/').pop());
}
