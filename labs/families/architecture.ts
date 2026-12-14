import sources from './configs.json' with { type: 'json' };

/** Только три описанные конфигурации. Схемы смещений и FFN сверены с кодом моделей. */
export const configs = sources.map(({ slug, config: c }) => {
  const gpt = c.model_type === 'gpt2';
  const layers = (gpt ? c.n_layer : c.num_hidden_layers)!;
  const d = (gpt ? c.n_embd : c.hidden_size)!;
  const heads = (gpt ? c.n_head : c.num_attention_heads)!;
  const head = d / heads;
  const kv = gpt ? heads : c.num_key_value_heads!;
  const inner = gpt ? 4 * d : c.intermediate_size!;
  const limit = (gpt ? c.n_positions : c.max_position_embeddings)!;
  const window = c.use_sliding_window === false ? null : c.sliding_window ?? null;
  const tied = gpt || c.tie_word_embeddings!;
  return { slug, layers, d, heads, head, kv, inner, limit, window, tied, vocab: c.vocab_size,
    kind: c.model_type };
});
export type Model = (typeof configs)[number];

export function parameters(m: Model) {
  const { layers, d, kv, head, inner, kind } = m;
  const gpt = kind === 'gpt2';
  const table = m.vocab * d;
  const positions = gpt ? m.limit * d : 0;
  const attention = 2 * d * (d + kv * head);
  const ffn = (gpt ? 2 : 3) * d * inner;
  const bias = gpt ? 4 * d + inner + d : kind === 'qwen2' ? d + 2 * kv * head : 0;
  const norm = (gpt ? 2 : 1) * d;
  const block = attention + ffn + bias + 2 * norm;
  const total = (m.tied ? 1 : 2) * table + positions + layers * block + norm;
  return { table, positions, attention, ffn, bias, norm, block, total };
}

/** Полезная нагрузка кеша. Для кругового буфера W обозначает число слотов, включая текущий. */
export function cache(m: Model, tokens: number, streams = 1, bytes = 2, circular = true) {
  if (![tokens, streams, bytes].every((n) => Number.isSafeInteger(n) && n > 0) || tokens > m.limit)
    throw Error('Проверьте контекст, число последовательностей и размер элемента');
  const slots = circular && m.window ? Math.min(tokens, m.window) : tokens;
  return 2 * m.layers * m.kv * m.head * bytes * slots * streams;
}

/** Число разрешённых пар позиций одной головы, включая диагональ. */
export function pairs(tokens: number, window = tokens) {
  if (![tokens, window].every((n) => Number.isSafeInteger(n) && n > 0)) throw Error('Проверьте длины');
  const w = Math.min(tokens, window);
  return w * (w + 1) / 2 + (tokens - w) * w;
}

export function examples() {
  const rms = (x: number, y: number) => [x, y].map((a) => a / Math.sqrt((x * x + y * y) / 2));
  const rotate = (t: number) => [Math.cos(t), Math.sin(t)];
  const dot = (x: number[], y: number[]) => x[0] * y[0] + x[1] * y[1];
  const swiglu = (gate: number, up: number) => up * gate / (1 + Math.exp(-gate));
  return { rms: rms(1, 3), shifted: rms(5, 7),
    scores: [[0, 1], [3, 4], [0, 2]].map(([i, j]) => dot(rotate(i), rotate(j))),
    products: [-1, 0, 1].map((gate) => swiglu(gate, 4)) };
}
