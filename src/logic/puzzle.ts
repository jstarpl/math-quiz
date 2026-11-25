/** Default largest number allowed anywhere in a puzzle. */
export const DEFAULT_MAX = 30;
export const MIN_MAX = 10;
export const MAX_MAX = 100;

export type Op = 'add' | 'sub' | 'mul' | 'div' | 'rem';
export type Layout = 'equation' | 'crossword';

export interface NumCell {
  kind: 'num';
  id: number;
}
export interface SymCell {
  kind: 'sym';
  text: string;
}
export interface EmptyCell {
  kind: 'empty';
}
export type Cell = NumCell | SymCell | EmptyCell;

/**
 * A relation between number cells (by id):
 *  - add: [a, b, c]     a + b = c
 *  - sub: [a, b, c]     a − b = c
 *  - mul: [a, b, c]     a · b = c
 *  - div: [a, b, c]     a : b = c
 *  - rem: [a, b, q, r]  a : b = q r. r
 */
export interface Relation {
  op: Op;
  ids: number[];
}

export interface Puzzle {
  op: Op;
  layout: Layout;
  grid: Cell[][];
  values: number[];
  blanks: boolean[];
  relations: Relation[];
  /** Largest number allowed in this puzzle (answers are in 0..max). */
  max: number;
}

export const SYMBOL: Record<Op, string> = { add: '+', sub: '−', mul: '·', div: ':', rem: ':' };

export function holds(rel: Relation, v: (id: number) => number): boolean {
  const [a, b, c, d] = rel.ids.map(v);
  switch (rel.op) {
    case 'add':
      return a + b === c;
    case 'sub':
      return a - b === c;
    case 'mul':
      return a * b === c;
    case 'div':
      return b > 0 && b * c === a;
    case 'rem':
      return b > 0 && d < b && b * c + d === a;
  }
}

/**
 * Checks that every blank can be deduced step by step, each step being a
 * relation whose unknowns (at most two) have exactly one solution in 0..max.
 * This guarantees the puzzle has a single, reasonable solution.
 */
export function isUniquelySolvable(p: Pick<Puzzle, 'values' | 'blanks' | 'relations' | 'max'>): boolean {
  const known = p.blanks.map((b) => !b);
  const cur = p.values.map((v, i) => (known[i] ? v : -1));
  let progress = true;
  while (progress) {
    progress = false;
    for (const rel of p.relations) {
      const unknown = rel.ids.filter((id) => !known[id]);
      if (unknown.length === 0 || unknown.length > 2) continue;
      const solutions: number[][] = [];
      const trial = [...cur];
      const v = (id: number) => trial[id];
      const enumerate = (k: number) => {
        if (solutions.length > 1) return;
        if (k === unknown.length) {
          if (holds(rel, v)) solutions.push(unknown.map((id) => trial[id]));
          return;
        }
        for (let x = 0; x <= p.max; x++) {
          trial[unknown[k]] = x;
          enumerate(k + 1);
        }
      };
      enumerate(0);
      if (solutions.length === 1) {
        unknown.forEach((id, i) => {
          known[id] = true;
          cur[id] = solutions[0][i];
        });
        progress = true;
      }
    }
  }
  return known.every(Boolean);
}
