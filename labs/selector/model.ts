// Векторы-строки. Матрицы храним построчно. Операции складывают вклады
// в градиенты, поэтому один и тот же узел можно читать в нескольких ветвях.
export class Tensor {
  value: number[];
  grad: number[];
  constructor(values: number[]) {
    this.value = values;
    this.grad = values.map(() => 0);
  }
}

export function softmax(z: number[], t = 1) {
  if (!(t > 0)) throw RangeError('temperature');
  const max = Math.max(...z);
  const exp = z.map((x) => Math.exp((x - max) / t));
  const sum = exp.reduce((a, x) => a + x);
  return exp.map((x) => x / sum);
}

export function dot(a: number[], b: number[]) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

class Tape {
  steps: (() => void)[] = [];

  back() {
    for (let i = this.steps.length - 1; i >= 0; --i) this.steps[i]();
  }

  row(matrix: Tensor, i: number, d: number) {
    const y = new Tensor(matrix.value.slice(i * d, (i + 1) * d));
    this.steps.push(() => {
      for (let j = 0; j < d; j++) matrix.grad[i * d + j] += y.grad[j];
    });
    return y;
  }

  add(a: Tensor, b: Tensor) {
    const y = new Tensor(a.value.map((x, i) => x + b.value[i]));
    this.steps.push(() => {
      for (let i = 0; i < y.grad.length; i++) {
        a.grad[i] += y.grad[i];
        b.grad[i] += y.grad[i];
      }
    });
    return y;
  }

  linear(x: Tensor, w: Tensor) {
    const cols = w.value.length / x.value.length;
    const y = new Tensor(Array(cols).fill(0));
    for (let i = 0; i < x.value.length; i++)
      for (let j = 0; j < cols; j++) y.value[j] += x.value[i] * w.value[i * cols + j];
    this.steps.push(() => {
      for (let i = 0; i < x.value.length; i++)
        for (let j = 0; j < cols; j++) {
          x.grad[i] += w.value[i * cols + j] * y.grad[j];
          w.grad[i * cols + j] += x.value[i] * y.grad[j];
        }
    });
    return y;
  }

  rms(x: Tensor) {
    const n = x.value.length;
    const r = Math.sqrt(dot(x.value, x.value) / n + 1e-5);
    const y = new Tensor(x.value.map((v) => v / r));
    this.steps.push(() => {
      const projection = dot(y.grad, y.value) / n;
      for (let i = 0; i < n; i++) x.grad[i] += (y.grad[i] - y.value[i] * projection) / r;
    });
    return y;
  }

  tanh(x: Tensor) {
    const y = new Tensor(x.value.map(Math.tanh));
    this.steps.push(() => {
      for (let i = 0; i < y.value.length; i++) x.grad[i] += (1 - y.value[i] ** 2) * y.grad[i];
    });
    return y;
  }

  attention(q: Tensor, keys: Tensor[], values: Tensor[], uniform: boolean) {
    const d = q.value.length;
    const scores = keys.map((k) => dot(q.value, k.value) / Math.sqrt(d));
    const weights = uniform ? keys.map(() => 1 / keys.length) : softmax(scores);
    const y = new Tensor(Array(d).fill(0));
    for (let j = 0; j < keys.length; j++)
      for (let i = 0; i < d; i++) y.value[i] += weights[j] * values[j].value[i];
    this.steps.push(() => {
      const avg = dot(y.grad, y.value);
      for (let j = 0; j < keys.length; j++) {
        const ds = uniform ? 0 : weights[j] * (dot(y.grad, values[j].value) - avg);
        for (let i = 0; i < d; i++) {
          values[j].grad[i] += weights[j] * y.grad[i];
          keys[j].grad[i] += (ds * q.value[i]) / Math.sqrt(d);
          q.grad[i] += (ds * keys[j].value[i]) / Math.sqrt(d);
        }
      }
    });
    return { scores, weights, y };
  }
}

export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export const K = 6;
export type Layer = 'E' | 'P' | 'Q' | 'K' | 'V' | 'O' | 'U' | 'D' | 'H';
export type Weights = Record<Layer, Tensor> & { A?: Tensor; B?: Tensor };
export type Model = { d: number; w: Weights };
export type Switches = {
  noPosition?: boolean;
  uniform?: boolean;
  noFFN?: boolean;
  patch?: number[];
};

export function init(seed: number, d = 12): Model {
  const draw = random(seed);
  const matrix = (n: number, m: number) =>
    new Tensor(Array.from({ length: n * m }, () => (2 * draw() - 1) * Math.sqrt(3 / n)));
  const w = {
    E: matrix(K + 2, d),
    P: matrix(3, d),
    Q: matrix(d, d),
    K: matrix(d, d),
    V: matrix(d, d),
    O: matrix(d, d),
    U: matrix(d, 2 * d),
    D: matrix(2 * d, d),
    H: matrix(d, K),
  };
  return { d, w };
}

export function copy(model: Model): Model {
  const pairs = Object.entries(model.w).map(([k, v]) => [k, new Tensor([...v.value])]);
  return { d: model.d, w: Object.fromEntries(pairs) as Weights };
}

// Достаточно вычислить блок в выбранной позиции: у нас один слой,
// а его ключи и значения берутся со входа. Справа ничего не читаем.
export function forward(model: Model, tokens: number[], switches: Switches = {}, end = tokens.length - 1) {
  if (end < 0 || end > 2 || !Number.isInteger(end) || end >= tokens.length) throw RangeError('end');
  const { d, w } = model;
  const tape = new Tape();
  const x = tokens.slice(0, end + 1).map((token, i) => {
    if (!Number.isInteger(token) || token < 0 || token > K + 1) throw RangeError('token');
    const e = tape.row(w.E, token, d);
    return switches.noPosition ? e : tape.add(e, tape.row(w.P, i, d));
  });
  const a = x.map((v) => tape.rms(v));
  const q = tape.linear(a[end], w.Q);
  const keys = a.map((v) => tape.linear(v, w.K));
  const values = a.map((v) => tape.linear(v, w.V));
  const head = tape.attention(q, keys, values, !!switches.uniform);
  const message = switches.patch ? new Tensor(switches.patch) : tape.linear(head.y, w.O);
  const residual = tape.add(x[end], message);
  const ffn = tape.linear(tape.tanh(tape.linear(tape.rms(residual), w.U)), w.D);
  const hidden = switches.noFFN ? residual : tape.add(residual, ffn);
  const out = tape.linear(hidden, w.H);
  const logits = w.A && w.B ? tape.add(out, tape.linear(tape.linear(hidden, w.A), w.B)) : out;
  return { x, a, q, keys, values, head, message, residual, ffn, hidden, logits, tape };
}

export type Objective =
  | { kind: 'label'; target: number }
  | { kind: 'teacher'; distribution: number[]; temperature: number }
  | { kind: 'pair'; plus: number; minus: number; refGap: number; beta: number };

export function loss(z: number[], task: Objective) {
  if (task.kind === 'pair') {
    const { plus, minus, refGap, beta } = task;
    const margin = beta * (z[plus] - z[minus] - refGap);
    const value = Math.max(0, -margin) + Math.log1p(Math.exp(-Math.abs(margin)));
    const grad = z.map(() => 0);
    grad[plus] = -beta / (1 + Math.exp(margin));
    grad[minus] = -grad[plus];
    return { value, grad };
  }
  const t = task.kind === 'teacher' ? task.temperature : 1;
  const target = task.kind === 'teacher' ? task.distribution : z.map((_, i) => +(i === task.target));
  const probs = softmax(z, t);
  const max = Math.max(...z);
  const shifts = z.map((v) => (v - max) / t);
  const logSum = Math.log(shifts.reduce((acc, v) => acc + Math.exp(v), 0));
  return {
    value: t ** 2 * (logSum - dot(shifts, target)),
    grad: probs.map((p, i) => t * (p - target[i])),
  };
}

export type Example = { tokens: number[]; task: Objective };

export function accumulate(model: Model, rows: Example[], switches: Switches = {}) {
  for (const p of Object.values(model.w)) p.grad.fill(0);
  let total = 0;
  for (const { tokens, task } of rows) {
    const { logits, tape } = forward(model, tokens, switches);
    const result = loss(logits.value, task);
    total += result.value;
    logits.grad = result.grad.map((g) => g / rows.length);
    tape.back();
  }
  return total / rows.length;
}

export function adam(params: Tensor[], rate: number) {
  const memory = params.map((p) => ({ p, m: p.value.map(() => 0), v: p.value.map(() => 0) }));
  let step = 0;
  return () => {
    step++;
    for (const { p, m, v } of memory) {
      for (let i = 0; i < p.value.length; i++) {
        const g = p.grad[i];
        m[i] = 0.9 * m[i] + 0.1 * g;
        v[i] = 0.999 * v[i] + 0.001 * g * g;
        const first = m[i] / (1 - 0.9 ** step);
        const second = v[i] / (1 - 0.999 ** step);
        p.value[i] -= (rate * first) / (Math.sqrt(second) + 1e-8);
      }
    }
  };
}
