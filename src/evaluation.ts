/** Deterministic calculations for the manual's evaluation atlas. */
import { pathToFileURL } from 'node:url';

export interface Interval { low: number; high: number }
export interface RetrievalScore { recallAtK: number; mrrAtK: number }

export function wilsonInterval(successes: number, trials: number, z = 1.96): Interval {
  if (!Number.isInteger(trials) || trials <= 0 || !Number.isInteger(successes) ||
      successes < 0 || successes > trials || !Number.isFinite(z) || z <= 0) {
    throw new RangeError('Expected 0 <= successes <= positive trials and z > 0');
  }
  const p = successes / trials;
  const divisor = 1 + z * z / trials;
  const center = (p + z * z / (2 * trials)) / divisor;
  const half = z * Math.sqrt(p * (1 - p) / trials + z * z / (4 * trials * trials)) / divisor;
  return { low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/** One annotated relevant fragment per query; null means absent from candidates. */
export function retrievalScore(ranks: readonly (number | null)[], k: number): RetrievalScore {
  if (ranks.length === 0 || !Number.isInteger(k) || k <= 0 ||
      ranks.some((rank) => rank !== null && (!Number.isInteger(rank) || rank <= 0))) {
    throw new RangeError('Expected nonempty ranks and positive integer k');
  }
  const visible = ranks.map((rank) => rank !== null && rank <= k ? rank : null);
  return {
    recallAtK: visible.filter((rank) => rank !== null).length / ranks.length,
    mrrAtK: visible.reduce((sum: number, rank) => sum + (rank === null ? 0 : 1 / rank), 0) / ranks.length,
  };
}

// Точное распределение суммы при повторной выборке целых пар из этой таблицы.
// Это процентильный бутстреп. Покрытие на конечной выборке приближённое.
export function pairedInterval(regressions: number, same: number, fixes: number) {
  const n = regressions + same + fixes;
  if (![regressions, same, fixes].every(x => Number.isSafeInteger(x) && x >= 0) || !n || n > 1000)
    throw RangeError('Учебный расчёт рассчитан на 1–1000 пар');
  const p = [regressions / n, same / n, fixes / n];
  let mass = [1];
  for (let step = 0; step < n; step++) {
    const next = Array(mass.length + 2).fill(0);
    mass.forEach((v, i) => p.forEach((weight, j) => { next[i + j] += weight * v; }));
    mass = next;
  }
  function quantile(q: number) {
    let sum = 0;
    for (let i = 0; i < mass.length; i++) {
      sum += mass[i];
      if (sum >= q) return (i - n) / n;
    }
    throw Error('Потеря вероятностной массы');
  }
  return { n, delta: (fixes - regressions) / n, low: quantile(.025), high: quantile(.975) };
}

export function evaluationDemo() {
  return {
    paired: pairedInterval(4, 39, 7),
    allSame: {
      observed: pairedInterval(0, 50, 0),
      assumedRegressionRate: .03,
      chanceOfMissingAll: (1 - .03) ** 50,
      note: 'При повторном выборе 50 совпавших пар разница всегда равна нулю. ' +
        'Для независимых заказов с риском регрессии 3% шанс пропустить все регрессии около 21,8%. ' +
        'Частота 3% задана для примера.',
    },
    diagnosticTwelve: wilsonInterval(10, 12),
    sampleHundred: wilsonInterval(80, 100),
    ordinarySearch: retrievalScore([1, 2, null], 3),
    hybridAndRerank: retrievalScore([1, 1, 2], 3),
    independentThreeRuns: {
      atLeastOne: Number((1 - (1 - .8) ** 3).toFixed(3)),
      allThree: Number((.8 ** 3).toFixed(3)),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(evaluationDemo(), null, 2));
}
