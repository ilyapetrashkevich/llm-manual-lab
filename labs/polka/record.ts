/** Необязательная запись двух опытов. Отправляем только вымышленные правила локальной модели. */
import { writeFileSync } from 'node:fs';
const host = 'http://127.0.0.1:11434/api/';
const model = 'qwen2.5:3b';
const options = { num_ctx: 4096, num_predict: 100, temperature: 0, seed: 17 };
const schema =
  '{"type":"object","properties":{"days":{"type":["integer","null"]},"source":{"type":["string","null"]}},"required":["days","source"]}';
const rules = {
  ru: [
    'Ответь по документам. Верни только JSON по схеме инструмента. days это число дней, source это буква документа без скобок. Если ответа нет, оба поля null.',
    '[D] Заказ хранится в пункте выдачи 7 дней. Продления нет.',
    '[A] Качественный товар принимают обратно в течение 14 дней с получения, если сохранены товарный вид, пломбы и упаковка.',
    '[B] Деньги за товар с браком возвращают в течение 7 дней после решения о возврате.',
    '[C] Проверка качества занимает до 20 дней.',
    'Сколько дней хранится заказ в пункте выдачи?',
    'Через сколько дней после решения вернут деньги за товар с браком?',
  ],
  en: [
    'Answer from the documents. Return only JSON matching the tool schema. days is the number of days, source is the document letter without brackets. If unknown, set both fields to null.',
    '[D] An order is held at the pickup point for 7 days. No extensions.',
    '[A] Goods of satisfactory quality can be returned within 14 days of receipt if their appearance, seals and packaging are intact.',
    '[B] Money for defective goods is returned within 7 days after the refund decision.',
    '[C] Quality inspection takes up to 20 days.',
    'How many days is an order held at the pickup point?',
    'How many days after the refund decision is money for defective goods returned?',
  ],
};
function parts(lang: 'ru' | 'en', order: string, q: number) {
  const r = rules[lang];
  return [
    '<|im_start|>user\n' + r[0] + '\n',
    schema + '\n',
    [...order].map((id) => r[' DABC'.indexOf(id)]).join('\n') + '\n',
    r[5 + q] + '<|im_end|>\n<|im_start|>assistant\n',
  ];
}
async function call(prompt: string, probe = false) {
  const res = await fetch(host + 'generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      model,
      stream: false,
      raw: true,
      options: probe ? { ...options, num_predict: 1 } : options,
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw Error(await res.text());
  const x = await res.json();
  if (!x.prompt_eval_count || x.prompt_eval_count + options.num_predict >= options.num_ctx)
    throw Error('Проверьте длину');
  return { input: x.prompt_eval_count, output: x.eval_count, text: x.response, stop: x.done_reason };
}
export async function record() {
  const tags = await (await fetch(host + 'tags')).json();
  const digest = tags.models.find((x: { name: string }) => x.name === model)?.digest;
  if (!digest) throw Error('Нет локальной модели');
  const positions = [];
  for (const order of ['DAB', 'DBA', 'ADB', 'BDA', 'ABD', 'BAD', 'CAB']) {
    const prompt = parts('ru', order, 0).join('');
    positions.push({ order, prompt, ...(await call(prompt)) });
  }
  const requests = [];
  for (const lang of ['ru', 'en'] as const) {
    const p = parts(lang, 'DAB', 0);
    const counts = [];
    for (let n = 1; n <= 3; n++) counts.push((await call(p.slice(0, n).join(''), true)).input);
    for (const [task, attempt] of [
      [0, 1],
      [1, 1],
      [1, 2],
    ]) {
      const prompt = parts(lang, 'DAB', task).join('');
      const usage = await call(prompt);
      requests.push({
        lang,
        task,
        attempt,
        prompt,
        instruction: counts[0],
        schema: counts[1] - counts[0],
        docs: counts[2] - counts[1],
        question: usage.input - counts[2],
        ...usage,
      });
    }
  }
  return { model, digest, options, date: new Date().toISOString(), positions, requests };
}
if (import.meta.main)
  writeFileSync(new URL('./run.json', import.meta.url), JSON.stringify(await record(), null, 2) + '\n');
