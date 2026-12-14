// Одни и те же веса читают три префикса. Внешняя программа выбирает,
// какие ошибки войдут в среднее и что подставить при продолжении.
import { accumulate, copy, forward, init, softmax, type Example, type Model } from '../selector/model.ts';

export const dictionary = ['Ольха', '2500 г', 'код А', 'принять', 'код Б', 'отказать'];
const sequence = [0, 1, 2, 3];
const input = sequence.slice(0, -1);
const targets = sequence.slice(1);
export const masks = { full: [1, 1, 1], answer: [0, 1, 1] };

export function examples(mask: number[]): Example[] {
  if (mask.length !== targets.length || !mask.includes(1) || mask.some(x => x !== 0 && x !== 1))
    throw RangeError('Нужны три нуля или единицы и хотя бы одна выбранная цель.');
  return targets.flatMap((target, i): Example[] => mask[i] ? [{
    tokens: input.slice(0, i + 1), task: { kind: 'label', target },
  }] : []);
}

function prediction(model: Model, tokens: number[], target: number) {
  const p = softmax(forward(model, tokens).logits.value);
  const winner = p.indexOf(Math.max(...p));
  return { tokens, target, p: p[target], winner, winnerP: p[winner] };
}

export function observe(model: Model) {
  const prefix = input.slice(0, 2);
  const prompt = prediction(model, [input[0]], targets[0]);
  const first = prediction(model, prefix, targets[1]);
  const teacher = prediction(model, input, targets[2]);
  const own = prediction(model, [...prefix, first.winner], targets[2]);
  const joint = first.p * teacher.p;
  return { prompt, first, teacher, own, joint };
}

// H хранится построчно. Индекс 3 — элемент H[0,3], относящийся к «принять».
const index = 3;
export function step(base: Model, mask: number[], rate: number) {
  if (!Number.isFinite(rate) || rate <= 0) throw RangeError('Нужен положительный конечный шаг.');
  const model = copy(base);
  const rows = examples(mask);
  const weight = model.w.H;
  const initial = weight.value[index];
  const separate = rows.map(row => {
    const loss = accumulate(model, [row]);
    return { tokens: row.tokens, loss, derivative: weight.grad[index] };
  });
  // accumulate обнуляет прежние градиенты. Только этот общий проход обновит веса.
  const before = accumulate(model, rows);
  const gradient = weight.grad[index];
  for (const tensor of Object.values(model.w)) {
    tensor.value.forEach((v, i) => { tensor.value[i] = v - rate * tensor.grad[i]; });
  }
  const after = accumulate(model, rows);
  return { mask, separate, meanLoss: { before, after },
    H03: { initial, gradient, updated: weight.value[index] }, after: observe(model) };
}

export function experiment(seed = 18817, rate = 0.2) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw RangeError('Нужен целый старт от 0 до 2³²−1.');
  const model = init(seed, 6);
  return { seed, rate, dictionary, input, targets, before: observe(model),
    full: step(model, masks.full, rate), answer: step(model, masks.answer, rate) };
}

if (import.meta.main) {
  const [seed = '18817', rate = '0.2'] = process.argv.slice(2);
  const result = experiment(Number(seed), Number(rate));
  const round = (_: string, x: unknown) => typeof x === 'number' ? +x.toFixed(8) : x;
  console.log(JSON.stringify(result, round, 2));
}
