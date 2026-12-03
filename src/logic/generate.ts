import { type Cell, DEFAULT_MAX, type Layout, type Op, type Puzzle, type Relation, SYMBOL, isUniquelySolvable } from './puzzle';

export type Rng = () => number;

/** Which operand (if any) must be below 10. */
export type SmallOperand = 'off' | 'first' | 'second' | 'any';

export interface GenOptions {
  /** Largest number used anywhere (operands and results). */
  max: number;
  /**
   * When false, `max` limits only the operands: sums and products may exceed it.
   * In division the dividend is the number that may exceed it (the mirror of
   * multiplication), while the divisor and the quotient stay within `max`.
   */
  limitResult: boolean;
  /** In equations, the blank may also be an operand, not only the result. */
  missingAnywhere: boolean;
  /** -1 = prefer small first operands, 0 = no preference, 1 = prefer large ones. */
  biasFirst: number;
  /** Same for the second operand. */
  biasSecond: number;
  smallOperand: SmallOperand;
}

export const DEFAULT_OPTIONS: GenOptions = {
  max: DEFAULT_MAX,
  limitResult: true,
  missingAnywhere: true,
  biasFirst: 0,
  biasSecond: 0,
  smallOperand: 'off',
};

/** Below this value an operand counts as "small". */
export const SMALL_LIMIT = 10;
/** Strength of the bias sliders: at ±1 the extremes are ~e^4 ≈ 55× more/less likely. */
const BIAS_K = 4;

const int = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
const chance = (rng: Rng, p: number) => rng() < p;

const n = (id: number): Cell => ({ kind: 'num', id });
const s = (text: string): Cell => ({ kind: 'sym', text });
const _: Cell = { kind: 'empty' };
const EQ = s('=');
const R = s('r.');

/** Retries `fn` (rejection sampling); returns null if it never succeeds. */
function attempt<T>(fn: () => T | null, tries = 20000): T | null {
  for (let i = 0; i < tries; i++) {
    const r = fn();
    if (r !== null) return r;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Operand pairs, bias and the "below 10" limit                        */
/* ------------------------------------------------------------------ */

/** One possible "first ∘ second" with a base weight that keeps 0 and 1 rare. */
interface Pair {
  a: number;
  b: number;
  base: number;
}

const pairCache = new Map<string, Pair[]>();

/** Largest value any cell of an `op` puzzle can hold. */
export function valueBound(op: Op, max: number, limitResult: boolean): number {
  if (limitResult) return max;
  switch (op) {
    case 'add':
      return 2 * max;
    case 'sub':
      return max;
    case 'mul':
    case 'div':
      return max * max;
    case 'rem':
      return max * max + max - 1;
  }
}

/**
 * All valid operand pairs for an operation, with every number in 0..max
 * (or, with `limitResult` off, every number but the result / dividend).
 */
function validPairs(op: Op, max: number, limitResult = true): Pair[] {
  const key = `${op}:${max}:${limitResult}`;
  const cached = pairCache.get(key);
  if (cached) return cached;
  const pairs: Pair[] = [];
  const add = (a: number, b: number, base: number) => pairs.push({ a, b, base });
  switch (op) {
    case 'add':
      for (let a = 0; a <= max; a++)
        for (let b = 0; b <= max && (!limitResult || a + b <= max); b++) add(a, b, (a === 0 || b === 0 ? 0.1 : 1) * (a + b < 5 ? 0.3 : 1));
      break;
    case 'sub':
      for (let a = 1; a <= max; a++) for (let b = 0; b <= a; b++) add(a, b, b === 0 || b === a ? 0.1 : 1);
      break;
    case 'mul': {
      const w = (x: number) => (x === 0 ? 0.1 : x === 1 ? 0.25 : 1);
      for (let a = 0; a <= max; a++)
        for (let b = 0; b <= max; b++) {
          if (limitResult && a * b > max) break;
          // 0 · b is fine, but only with small partners.
          if ((a === 0 && b > 10) || (b === 0 && a > 10)) continue;
          add(a, b, w(a) * w(b));
        }
      break;
    }
    case 'div':
      // first = dividend, second = divisor
      for (let b = 1; b <= max; b++)
        for (let q = 0; q <= max && (!limitResult || b * q <= max); q++) {
          if (q === 0 && b > 10) continue;
          add(b * q, b, (b === 1 ? 0.25 : 1) * (q === 0 ? 0.1 : q === 1 ? 0.4 : 1));
        }
      break;
    case 'rem':
      if (limitResult)
        for (let b = 2; b < max; b++) for (let a = b + 1; a <= max; a++) add(a, b, a % b === 0 ? 0.15 : 1);
      else
        for (let b = 2; b <= max; b++)
          for (let q = 1; q <= max; q++) for (let r = 0; r < b; r++) if (q > 1 || r > 0) add(b * q + r, b, r === 0 ? 0.15 : 1);
      break;
  }
  pairCache.set(key, pairs);
  return pairs;
}

function smallOk(limit: SmallOperand, a: number, b: number): boolean {
  switch (limit) {
    case 'off':
      return true;
    case 'first':
      return a < SMALL_LIMIT;
    case 'second':
      return b < SMALL_LIMIT;
    case 'any':
      return a < SMALL_LIMIT || b < SMALL_LIMIT;
  }
}

interface Range {
  lo: number;
  hi: number;
}

/**
 * Bias weight in (0, 1]: with bias > 0 values near `hi` get weight ~1 and
 * values near `lo` get e^-K·bias; with bias < 0 the other way round.
 */
function biasWeight(x: number, { lo, hi }: Range, bias: number): number {
  if (bias === 0 || hi <= lo) return 1;
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  const k = BIAS_K * bias;
  return Math.exp(k * t - Math.max(0, k));
}

function ranges(pairs: Pair[]): [Range, Range] {
  const r1 = { lo: Infinity, hi: -Infinity };
  const r2 = { lo: Infinity, hi: -Infinity };
  for (const { a, b } of pairs) {
    r1.lo = Math.min(r1.lo, a);
    r1.hi = Math.max(r1.hi, a);
    r2.lo = Math.min(r2.lo, b);
    r2.hi = Math.max(r2.hi, b);
  }
  return [r1, r2];
}

/** Picks an operand pair respecting the limit and the bias sliders. */
function samplePair(op: Op, opts: GenOptions, rng: Rng): Pair {
  const { pairs, cumulative } = pairSampler(op, opts);
  // Binary search for the first cumulative weight above r.
  const r = rng() * cumulative[cumulative.length - 1];
  let lo = 0;
  let hi = cumulative.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid] > r) hi = mid;
    else lo = mid + 1;
  }
  return pairs[lo];
}

/**
 * Filtered pairs with cumulative weights, cached per settings: without the
 * result limit there can be ~500k pairs (division with remainder, max 100).
 */
const samplerCache = new Map<string, { pairs: Pair[]; cumulative: Float64Array }>();

function pairSampler(op: Op, opts: GenOptions) {
  const key = [op, opts.max, opts.limitResult, opts.smallOperand, opts.biasFirst, opts.biasSecond].join(':');
  const cached = samplerCache.get(key);
  if (cached) return cached;
  const all = validPairs(op, opts.max, opts.limitResult);
  const filtered = all.filter((p) => smallOk(opts.smallOperand, p.a, p.b));
  const pairs = filtered.length ? filtered : all;
  const [r1, r2] = ranges(pairs);
  const cumulative = new Float64Array(pairs.length);
  let sum = 0;
  pairs.forEach((p, i) => {
    sum += p.base * biasWeight(p.a, r1, opts.biasFirst) * biasWeight(p.b, r2, opts.biasSecond);
    cumulative[i] = sum;
  });
  // Slider drags create many keys; keep the cache small.
  if (samplerCache.size > 50) samplerCache.clear();
  const sampler = { pairs, cumulative };
  samplerCache.set(key, sampler);
  return sampler;
}

/* ------------------------------------------------------------------ */
/* Regular equations                                                   */
/* ------------------------------------------------------------------ */

function equationPuzzle(op: Op, opts: GenOptions, rng: Rng): Puzzle {
  const { a, b } = samplePair(op, opts, rng);
  let values: number[];
  let blankSets: number[][]; // the first set is the "classic" one (the result)
  switch (op) {
    case 'add':
      values = [a, b, a + b];
      blankSets = [[2], [0], [1]];
      break;
    case 'sub':
      values = [a, b, a - b];
      blankSets = [[2], [0], [1]];
      break;
    case 'mul':
      values = [a, b, a * b];
      blankSets = [[2], [0], [1]];
      break;
    case 'div':
      values = [a, b, a / b];
      blankSets = [[2], [0], [1]];
      break;
    case 'rem':
      values = [a, b, Math.floor(a / b), a % b];
      blankSets = [[2, 3], [0], [1]];
      break;
  }

  const ids = values.map((_v, i) => i);
  const sym = s(SYMBOL[op]);
  const grid: Cell[][] = op === 'rem' ? [[n(0), sym, n(1), EQ, n(2), R, n(3)]] : [[n(0), sym, n(1), EQ, n(2)]];
  const relations: Relation[] = [{ op, ids }];
  const others = opts.missingAnywhere && chance(rng, 0.45) ? blankSets.slice(1) : [];
  const order = [pick(rng, others.length ? others : [blankSets[0]]), blankSets[0]];
  for (const set of order) {
    const blanks = values.map((_v, i) => set.includes(i));
    const p: Puzzle = { op, layout: 'equation', grid, values, blanks, relations, max: valueBound(op, opts.max, opts.limitResult) };
    if (isUniquelySolvable(p)) return p;
  }
  throw new Error('unreachable: the result blank is always solvable');
}

/* ------------------------------------------------------------------ */
/* Crosswords                                                          */
/* ------------------------------------------------------------------ */
/*
 * + − · : (ids):                         Division with remainder (ids):
 *
 *   0  ∘  1  =  2                         0  :  1  =  2  r.  3
 *   ∘     ∘                               :     :
 *   3  ∘  4  =  5                         4  :  5  =  6  r.  7
 *   =     =                               =     =
 *   6     7                               8    10
 *                                         r.   r.
 *                                         9    11
 *
 * The bias sliders and the "below 10" limit apply to the two horizontal
 * equations (first operand = left column, second = right column).
 */

const SQUARE_ROWS: [number, number][] = [
  [0, 1],
  [3, 4],
];
const REM_ROWS: [number, number][] = [
  [0, 1],
  [4, 5],
];

/**
 * Random candidate values for each crossword; null = rejected. With `free`
 * (results not limited) sums, products and the top-left dividend may exceed `m`.
 */
const candidates: Record<Op, (rng: Rng, max: number, free: boolean) => number[] | null> = {
  add(rng, m, free) {
    const [a, b, d, e] = [0, 0, 0, 0].map(() => int(rng, 1, m - 1));
    if (!free && [a + b, d + e, a + d, b + e].some((x) => x > m)) return null;
    return [a, b, a + b, d, e, d + e, a + d, b + e];
  },
  sub(rng, m) {
    // a − b = c, d − e = f across; a − d = g, b − e = h down.
    const a = int(rng, Math.ceil(m * 0.4), m);
    const b = int(rng, 2, a - 1);
    const d = int(rng, 2, a - 1);
    const lo = Math.min(b, d) - 1;
    if (lo < 1) return null;
    const e = int(rng, 1, lo);
    const v = [a, b, a - b, d, e, d - e, a - d, b - e];
    return v.every((x) => x > 0) ? v : null;
  },
  mul(rng, m, free) {
    const a = int(rng, 1, free ? m : Math.floor(m / 2));
    const b = int(rng, 1, free ? m : Math.floor(m / a));
    const d = int(rng, 1, free ? m : Math.floor(m / a));
    const e = int(rng, 1, free ? m : Math.floor(Math.min(m / b, m / d)));
    if ([a, b, d, e].filter((x) => x === 1).length > 1) return null;
    return [a, b, a * b, d, e, d * e, a * d, b * e];
  },
  div(rng, m, free) {
    if (free) {
      // a : b = c, d : e = f across; a : d = g, b : e = h down. Only a may exceed m.
      const e = int(rng, 2, Math.max(2, Math.floor(m / 2)));
      const f = int(rng, 1, Math.floor(m / e));
      const h = int(rng, 1, Math.floor(m / e));
      const g = int(rng, 2, m);
      const b = h * e;
      const d = f * e;
      const a = g * d;
      if (a % b !== 0 || a / b > m) return null;
      const c = a / b;
      if ([c, f, g, h].filter((x) => x === 1).length > 1) return null;
      return [a, b, c, d, e, f, g, h];
    }
    // Build bottom-up so every division is exact.
    const e = int(rng, 2, Math.max(2, Math.floor(m / 4)));
    if (m / (2 * e) < 1) return null;
    const f = int(rng, 1, Math.floor(m / (2 * e)));
    if (m / (f * e) < 2) return null;
    const g = int(rng, 2, Math.floor(m / (f * e)));
    const h = int(rng, 1, Math.floor(m / e));
    const b = h * e;
    const d = f * e;
    const a = g * d;
    if (a > m || a % b !== 0) return null;
    const c = a / b;
    if ([c, f, g, h].filter((x) => x === 1).length > 1) return null;
    return [a, b, c, d, e, f, g, h];
  },
  rem(rng, m, free) {
    const b = int(rng, 3, Math.max(3, Math.floor(free ? m : m / 3)));
    const d = int(rng, 3, Math.max(3, Math.floor(free ? m : m / 3)));
    // With `free` only a may exceed m, as long as both quotients a : b and a : d stay within it.
    const a = free ? int(rng, Math.max(b, d) + 1, Math.min(b, d) * (m + 1) - 1) : int(rng, Math.ceil(m / 3), m);
    const e = int(rng, 2, Math.min(b, d) - 1);
    if (a <= b || a <= d) return null;
    const v = [a, b, Math.floor(a / b), a % b, d, e, Math.floor(d / e), d % e, Math.floor(a / d), a % d, Math.floor(b / e), b % e];
    const zeroRemainders = [v[3], v[7], v[9], v[11]].filter((r) => r === 0).length;
    return zeroRemainders <= 1 ? v : null;
  },
};

/**
 * Collects a pool of random crosswords that respect the "below 10" limit
 * (a hard rule), then picks one weighted by the bias sliders (a preference).
 * Picking from a pool means even extreme sliders never fail.
 */
function crosswordValues(op: Op, opts: GenOptions, rng: Rng, limit: SmallOperand): number[] | null {
  const rows = op === 'rem' ? REM_ROWS : SQUARE_ROWS;
  const pool: number[][] = [];
  for (let i = 0; i < 20000 && pool.length < 300; i++) {
    const v = candidates[op](rng, opts.max, !opts.limitResult);
    if (v && rows.every(([a, b]) => smallOk(limit, v[a], v[b]))) pool.push(v);
  }
  if (!pool.length) return null;
  const [r1, r2] = ranges(validPairs(op, opts.max, opts.limitResult));
  const weights = pool.map((v) =>
    rows.reduce((w, [a, b]) => w * biasWeight(v[a], r1, opts.biasFirst) * biasWeight(v[b], r2, opts.biasSecond), 1),
  );
  let r = rng() * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

function squareGrid(op: Op): Cell[][] {
  const o = s(SYMBOL[op]);
  return [
    [n(0), o, n(1), EQ, n(2)],
    [o, _, o, _, _],
    [n(3), o, n(4), EQ, n(5)],
    [EQ, _, EQ, _, _],
    [n(6), _, n(7), _, _],
  ];
}

function squareRelations(op: Op): Relation[] {
  return [
    { op, ids: [0, 1, 2] },
    { op, ids: [3, 4, 5] },
    { op, ids: [0, 3, 6] },
    { op, ids: [1, 4, 7] },
  ];
}

function remGrid(): Cell[][] {
  const o = s(':');
  return [
    [n(0), o, n(1), EQ, n(2), R, n(3)],
    [o, _, o, _, _, _, _],
    [n(4), o, n(5), EQ, n(6), R, n(7)],
    [EQ, _, EQ, _, _, _, _],
    [n(8), _, n(10), _, _, _, _],
    [R, _, R, _, _, _, _],
    [n(9), _, n(11), _, _, _, _],
  ];
}

const REM_RELATIONS: Relation[] = [
  { op: 'rem', ids: [0, 1, 2, 3] },
  { op: 'rem', ids: [4, 5, 6, 7] },
  { op: 'rem', ids: [0, 4, 8, 9] },
  { op: 'rem', ids: [1, 5, 10, 11] },
];

function hideCells(rng: Rng, base: Omit<Puzzle, 'blanks'>, minBlanks: number, maxBlanks: number, preferred: number[]): Puzzle | null {
  return attempt(() => {
    const count = int(rng, minBlanks, maxBlanks);
    const blanks = base.values.map(() => false);
    // Start with one "result" cell so the puzzle never looks like it hides only inputs.
    blanks[pick(rng, preferred)] = true;
    while (blanks.filter(Boolean).length < count) blanks[int(rng, 0, blanks.length - 1)] = true;
    const p = { ...base, blanks };
    return isUniquelySolvable(p) ? p : null;
  }, 2000);
}

function crosswordPuzzle(op: Op, opts: GenOptions, rng: Rng): Puzzle | null {
  // If the "below 10" limit makes this crossword impossible, use an equation instead
  // (equations can always honour it).
  const values = crosswordValues(op, opts, rng, opts.smallOperand);
  if (!values) return null;
  const max = valueBound(op, opts.max, opts.limitResult);
  const base =
    op === 'rem'
      ? { op, layout: 'crossword' as const, grid: remGrid(), values, relations: REM_RELATIONS, max }
      : { op, layout: 'crossword' as const, grid: squareGrid(op), values, relations: squareRelations(op), max };
  return op === 'rem'
    ? hideCells(rng, base, 4, 6, [2, 3, 6, 7, 8, 9, 10, 11])
    : hideCells(rng, base, 3, 5, [2, 5, 6, 7]);
}

/* ------------------------------------------------------------------ */

export function generatePuzzle(op: Op, layout: Layout, options: Partial<GenOptions> = {}, rng: Rng = Math.random): Puzzle {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  if (layout === 'crossword') {
    const p = crosswordPuzzle(op, opts, rng);
    if (p) return p;
    // Extremely small ranges may not allow a crossword at all: fall back to an equation.
  }
  return equationPuzzle(op, opts, rng);
}
