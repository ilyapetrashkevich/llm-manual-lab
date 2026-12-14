import { pathToFileURL } from 'node:url';
import {
  accumulate,
  adam,
  copy,
  dot,
  forward,
  init,
  K,
  loss,
  random,
  softmax,
  Tensor,
  type Example,
  type Model,
  type Switches,
} from './model.ts';
import { corpus, labels, rename, shuffled, type Row } from './data.ts';

const data = corpus();
export const seeds = [7, 19, 41];

function best(z: number[]) {
  return z.indexOf(Math.max(...z));
}

export function score(model: Model, rows: Row[], options: Switches = {}) {
  let hit = 0,
    nll = 0;
  for (const { tokens, y } of rows) {
    const z = forward(model, tokens, options).logits.value;
    hit += +(best(z) === y);
    nll += loss(z, { kind: 'label', target: y }).value;
  }
  return { hit, nll: nll / rows.length };
}

// Полный пакет и новый оптимизатор при каждом вызове fit.
function fit(
  model: Model,
  rows: Example[],
  steps: number,
  rate: number,
  params = Object.values(model.w),
  options: Switches = {},
  checkpoint?: (n: number) => void,
) {
  const update = adam(params, rate);
  checkpoint?.(0);
  for (let i = 1; i <= steps; i++) {
    accumulate(model, rows, options);
    update();
    checkpoint?.(i);
  }
  return model;
}

export function train(seed: number, steps = 16, d = 12) {
  return fit(init(seed, d), labels(data.train), steps, 0.02);
}

export function curves(seed: number, mode: 'clean' | 'noise' | 'random' | 'noPosition', rate = 0.02) {
  const model = init(seed);
  const train =
    mode === 'random'
      ? shuffled(data.train)
      : mode === 'noise'
        ? data.train.map(({ tokens, y }, i) => ({ tokens, y: (i % 4 === 0 ? y + 1 : y) % K }))
        : data.train;
  const options = { noPosition: mode === 'noPosition' };
  const curve: { step: number; train: ReturnType<typeof score>; valid: ReturnType<typeof score> }[] = [];
  const last = mode === 'random' || mode === 'noise' ? 128 : 32;
  fit(model, labels(train), last, rate, undefined, options, (step) => {
    if (step === 0 || (step & (step - 1)) === 0 || step === 12 || step === 24)
      curve.push({ step, train: score(model, train, options), valid: score(model, data.valid, options) });
  });
  return { curve, test: score(model, data.test, options) };
}

export function trace(model: Model, tokens = [0, 1, K]) {
  const r = forward(model, tokens);
  const values = (t: Tensor) => t.value;
  const z = r.logits.value;
  return {
    tokens,
    x: r.x.map(values),
    a: r.a.map(values),
    q: r.q.value,
    keys: r.keys.map(values),
    values: r.values.map(values),
    scores: r.head.scores,
    weights: r.head.weights,
    mixed: r.head.y.value,
    message: r.message.value,
    residual: r.residual.value,
    ffn: r.ffn.value,
    hidden: r.hidden.value,
    z,
    p: softmax(z),
  };
}

function checks(model: Model) {
  const examples = labels(data.train);
  const epsilon = 1e-5;
  accumulate(model, examples);
  return Object.entries(model.w).map(([name, tensor]) => {
    const i = best(tensor.grad.map(Math.abs));
    const old = tensor.value[i],
      analytic = tensor.grad[i];
    const delta = (x: number) => {
      tensor.value[i] = old + x;
      return score(model, data.train).nll;
    };
    const numeric = (delta(epsilon) - delta(-epsilon)) / (2 * epsilon);
    tensor.value[i] = old;
    return { name, i, analytic, numeric, error: Math.abs(analytic - numeric) };
  });
}

export function lora(model: Model) {
  const draw = random(770);
  model.w.A = new Tensor(Array.from({ length: model.d }, () => (2 * draw() - 1) / Math.sqrt(model.d)));
  model.w.B = new Tensor(Array(K).fill(0));
  return [model.w.A, model.w.B];
}

type Adaptation = 'full' | 'head' | 'adapter';

function trainable(model: Model, kind: Adaptation | 'subset' | 'dpo' | 'guard') {
  return kind === 'adapter' ? lora(model) : kind === 'head' ? [model.w.H] : Object.values(model.w);
}

export function post(base: Model) {
  const train = rename(data.train);
  const test = rename(data.test);
  const changed = test.filter((r) => r.y < 2),
    kept = test.filter((r) => r.y >= 2);
  const changes = train.filter((r) => r.y < 2);
  const gap = (model: Model, { tokens, y }: Row) => {
    const z = forward(model, tokens).logits.value;
    return z[y] - z[1 - y];
  };
  function pairs(rows: Row[], beta: number): Example[] {
    return rows.map((row) => ({
      tokens: row.tokens,
      task: {
        kind: 'pair',
        plus: row.y,
        minus: 1 - row.y,
        refGap: gap(base, row),
        beta,
      },
    }));
  }
  function metrics(model: Model) {
    const testScore = score(model, test);
    const meanGap = changed.reduce((s, r) => s + gap(model, r), 0) / changed.length;
    const pairLoss =
      pairs(changed, 0.5).reduce((s, r) => s + loss(forward(model, r.tokens).logits.value, r.task).value, 0) /
      changed.length;
    return {
      train: score(model, train).hit,
      ...testScore,
      changed: score(model, changed).hit,
      kept: score(model, kept).hit,
      old: score(model, data.test).hit,
      wins: changed.filter((r) => gap(model, r) > 0).length,
      relative: changed.filter((r) => gap(model, r) > gap(base, r)).length,
      pairLoss,
      meanGap,
      example: trace(model).p,
    };
  }
  function run(kind: 'full' | 'head' | 'adapter' | 'subset' | 'dpo' | 'guard') {
    const model = copy(base);
    const params = trainable(model, kind);
    const rows =
      kind === 'guard'
        ? [...pairs(changes, 0.5), ...labels(train.filter((r) => r.y >= 2))]
        : kind === 'dpo'
          ? pairs(changes, 0.5)
          : labels(kind === 'subset' ? changes : train);
    const curve: { step: number; loss: number }[] = [];
    fit(model, rows, 32, 0.02, params, {}, (step) => {
      if ([0, 1, 4, 8, 16, 32].includes(step)) curve.push({ step, loss: accumulate(model, rows) });
    });
    return { params: params.reduce((s, p) => s + p.value.length, 0), curve, ...metrics(model) };
  }
  const exact = copy(base);
  const H = base.w.H.value;
  exact.w.A = new Tensor(Array.from({ length: base.d }, (_, i) => H[i * K + 1] - H[i * K]));
  exact.w.B = new Tensor([1, -1, 0, 0, 0, 0]);
  return {
    base: metrics(base),
    full: run('full'),
    head: run('head'),
    adapter: run('adapter'),
    exact: metrics(exact),
    subset: run('subset'),
    dpo: run('dpo'),
    guard: run('guard'),
  };
}

// При переименовании меняется код. Эта заведомо неверная стратегия меняет сторону.
export function swapSide([a, b, command]: number[]) {
  const side = command - K;
  return [a, b][a < 2 && b < 2 ? 1 - side : side];
}

export function diagnose(predict: (tokens: number[]) => number) {
  const inspect = (rows: Row[]) => {
    const errors = rename(rows).map(({ tokens, y }) => ({ tokens, expected: y, actual: predict(tokens) }))
      .filter(r => r.expected !== r.actual);
    return { hit: rows.length - errors.length, total: rows.length, errors };
  };
  return { test: inspect(data.test), valid: inspect(data.valid) };
}

export function diagnoseSeed(seed: number) {
  const base = train(seed);
  const rows = labels(rename(data.train));
  function evaluate(kind: Adaptation) {
    const model = copy(base);
    fit(model, rows, 32, 0.02, trainable(model, kind));
    return diagnose(tokens => best(forward(model, tokens).logits.value));
  }
  return { seed, full: evaluate('full'), head: evaluate('head'), adapter: evaluate('adapter') };
}

export function diagnoseHundred() {
  const runs = Array.from({ length: 100 }, (_, index) => diagnoseSeed(100 + index));
  return (['full', 'head', 'adapter'] as const).map(kind => {
    const passed = runs.filter(r => !r[kind].test.errors.length);
    const failedValid = passed.filter(r => r[kind].valid.errors.length).map(r => r.seed);
    return { kind, starts: runs.length, test: passed.length, both: passed.length - failedValid.length,
      failedValid: failedValid.join(', ') };
  });
}

export function distill(seed: number, teacher: Model, smoothOthers = false, steps = 32) {
  if (!Number.isSafeInteger(steps) || steps < 1) throw RangeError('Число шагов должно быть целым и положительным.');
  const show = (m: Model) => {
    const kl =
      data.test.reduce((s, { tokens }) => {
        const p = softmax(forward(teacher, tokens).logits.value);
        const q = softmax(forward(m, tokens).logits.value);
        return s + p.reduce((sum, x, i) => sum + x * Math.log(x / q[i]), 0);
      }, 0) / data.test.length;
    return { train: score(m, data.train), test: score(m, data.test), kl };
  };
  function student(t: number) {
    const examples: Example[] =
      t === 0
        ? labels(data.train)
        : data.train.map(({ tokens, y }) => {
            const p = softmax(forward(teacher, tokens).logits.value, t);
            const distribution = smoothOthers
              ? p.map((v, i) => (i === y ? v : (1 - p[y]) / (K - 1)))
              : p;
            return { tokens, task: { kind: 'teacher', temperature: t, distribution } };
          });
    const m = init(seed, 6);
    const curve: ({ step: number } & ReturnType<typeof show>)[] = [];
    fit(m, examples, steps, 0.02, undefined, {}, (step) => {
      if (step === 16 || step === 32 || step === steps) curve.push({ step, ...show(m) });
    });
    return { curve, p: trace(m).p };
  }
  return { teacher: show(teacher), hard: student(0), soft1: student(1), soft3: student(3) };
}

// Четыре наблюдения на вход. На четвёртом записан соседний код.
export function calibration(model: Model) {
  function measure(rows: Row[], t: number) {
    const bins = Array.from({ length: 5 }, () => ({ n: 0, correct: 0, sum: 0 }));
    let nll = 0,
      brier = 0;
    for (const { tokens, y } of rows) {
      const z = forward(model, tokens).logits.value.map((v) => v / t);
      const p = softmax(z);
      const answer = best(p);
      const bin = bins[Math.min(4, Math.floor(5 * p[answer]))];
      for (const target of [y, y, y, (y + 1) % K]) {
        bin.n++;
        bin.correct += +(target === answer);
        bin.sum += p[answer];
        brier += p.reduce((s, v, i) => s + (v - +(i === target)) ** 2, 0);
        nll += loss(z, { kind: 'label', target }).value;
      }
    }
    const n = 4 * rows.length;
    const sum = (f: (b: (typeof bins)[number]) => number) => bins.reduce((s, b) => s + f(b), 0);
    return {
      t,
      nll: nll / n,
      brier: brier / n,
      correct: sum((b) => b.correct),
      confidence: sum((b) => b.sum) / n,
      ece: sum((b) => Math.abs(b.sum - b.correct)) / n,
      bins,
    };
  }
  const grid = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
  const trials = grid.map((t) => measure(data.valid, t));
  const chosen = trials.reduce((a, b) => (a.nll <= b.nll ? a : b));
  return {
    grid: trials.map(({ t, nll }) => ({ t, nll })),
    before: measure(data.test, 1),
    after: measure(data.test, chosen.t),
  };
}

export function intervention(model: Model) {
  const test = data.test;
  let mass = 0,
    restored = 0,
    flipped = 0,
    identity = 0,
    other = 0;
  const rows = test.map(({ tokens: [a, b, s], y }) => {
    const r = trace(model, [a, b, s]);
    const donor = trace(model, [a, b, 2 * K + 1 - s]);
    const answer = (patch: number[]) => best(forward(model, [a, b, s], { patch }).logits.value);
    mass += r.weights[s - K];
    identity += +(answer(r.message) === best(r.z));
    const changed = answer(donor.message);
    restored += +(changed === y);
    flipped += +(changed === (s === K ? b : a));
    other += +(changed !== a && changed !== b);
    const cos = (x: number[], y: number[]) => dot(x, y) / Math.sqrt(dot(x, x) * dot(y, y));
    return {
      tokens: [a, b, s],
      changed,
      mass: r.weights[s - K],
      residualCos: cos(r.residual, donor.residual),
      hiddenCos: cos(r.hidden, donor.hidden),
    };
  });
  return {
    mass: mass / test.length,
    identity,
    restored,
    flipped,
    other,
    rows,
    clean: score(model, test),
    uniform: score(model, test, { uniform: true }),
    noPosition: score(model, test, { noPosition: true }),
    noFFN: score(model, test, { noFFN: true }),
  };
}

// Вторая пара запрашивается по чётности первого ответа.
// Источник второй пары задаёт программа, селектор знает только одно правило.
export function chain(model: Model) {
  let first = 0,
    final = 0,
    both = 0,
    oracle = 0,
    wrongSide = 0;
  const choose = (a: number, b: number, s: number) => best(forward(model, [a, b, K + s]).logits.value);
  for (const row of data.test) {
    const mid = best(forward(model, row.tokens).logits.value);
    for (const {
      tokens: [a, b],
    } of data.test.filter((r) => r.tokens[2] === K)) {
      const side = row.y % 2;
      const target = side ? b : a;
      const end = choose(a, b, mid % 2);
      first += +(mid === row.y);
      final += +(end === target);
      both += +(mid === row.y && end === target);
      oracle += +(choose(a, b, side) === target);
      wrongSide += +(choose(a, b, 1 - side) === target);
    }
  }
  return { first, final, both, oracle, wrongSide };
}

export function report() {
  return {
    traces: [0, 8, 16].map((step) => trace(train(7, step))),
    checks: checks(init(7)),
    noise: curves(7, 'noise'),
    random: curves(7, 'random'),
    noPosition: curves(7, 'noPosition'),
    rates: [0.002, 0.02, 0.2].map((rate) => curves(7, 'clean', rate)),
    seeds: seeds.map((seed) => {
      const base = train(seed);
      return {
        seed,
        clean: curves(seed, 'clean'),
        post: post(base),
        distill: distill(seed, base),
        calibration: calibration(base),
        intervention: intervention(base),
        chain: [chain(train(seed, 8)), chain(base)],
      };
    }),
  };
}

export function rounded(value: unknown) {
  return JSON.parse(
    JSON.stringify(value, (_, x) => {
      if (typeof x !== 'number') return x;
      if (!Number.isFinite(x)) throw Error('non-finite result');
      return +x.toFixed(10);
    }),
  );
}

function distillationRows(result: ReturnType<typeof distill>, seed: number) {
  return (['hard', 'soft1', 'soft3'] as const).flatMap(student =>
    result[student].curve.map(({ step, test, kl }) => ({
      seed, student, step, hit: test.hit, nll: +test.nll.toFixed(6), kl: +kl.toFixed(6),
    })));
}

function main([option, parameter, ...extra]: string[]) {
  if (extra.length || (parameter !== undefined && option !== 'distill' &&
    !(option === 'diagnose' && parameter === '100'))) {
    throw Error('Варианты запуска: trace, json, distill <число шагов>, diagnose, diagnose 100.');
  }
  if (option === 'diagnose') {
    console.dir({ swapSide: diagnose(swapSide), network: diagnoseSeed(103) }, { depth: null });
    if (parameter === '100') console.table(diagnoseHundred());
    return;
  }
  if (option === 'distill') {
    const steps = Number(parameter ?? 32);
    console.table(seeds.flatMap(seed => distillationRows(distill(seed, train(seed), false, steps), seed)));
    return;
  }
  if (option && option !== 'json' && option !== 'trace') throw Error('Неизвестный режим selector.');
  const r = rounded(report()) as ReturnType<typeof report>;
  if (option === 'json') console.log(JSON.stringify(r, null, 2));
  else if (option === 'trace') console.dir(r.traces, { depth: null });
  else {
    console.table(
      r.seeds.map((s: (typeof r.seeds)[number]) => ({
        seed: s.seed,
        base: s.post.base.old,
        full: s.post.full.hit,
        head: s.post.head.hit,
        LoRA: s.post.adapter.hit,
        subset: s.post.subset.hit,
        DPO: s.post.dpo.hit,
        T: s.calibration.after.t,
      })),
    );
    console.table(r.seeds.flatMap(s => distillationRows(s.distill, s.seed)));
    console.log('Во всех столбцах качества максимум 12. T — температура калибровки.');
    console.log(
      'Максимальное расхождение градиентов',
      Math.max(...r.checks.map((x: { error: number }) => x.error)),
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
