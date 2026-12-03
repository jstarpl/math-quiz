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
  /**
   * Largest number allowed in this puzzle (answers are in 0..max). When the
   * result is not limited this is the largest possible result, not the setting.
   */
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
 * Candidate values for the cell at `pos` of a relation, given all its other
 * cells. Degenerate cases with many solutions (e.g. 0 · ? = 0) return two
 * candidates so the caller sees the ambiguity. Candidates are not yet checked.
 */
function solveFor(rel: Relation, pos: number, v: (id: number) => number): number[] {
  const [a, b, c, d] = rel.ids.map((id, i) => (i === pos ? NaN : v(id)));
  const exact = (x: number, y: number) => (y !== 0 && x % y === 0 ? [x / y] : []);
  switch (rel.op) {
    case 'add':
      return [[c - b], [c - a], [a + b]][pos];
    case 'sub':
      return [[b + c], [a - c], [a - b]][pos];
    case 'mul':
      if (pos === 2) return [a * b];
      // ? · y = c
      return (pos === 0 ? b : a) === 0 ? (c === 0 ? [0, 1] : []) : exact(c, pos === 0 ? b : a);
    case 'div':
      if (pos === 0) return [b * c];
      if (pos === 2) return exact(a, b);
      return c === 0 ? (a === 0 ? [1, 2] : []) : exact(a, c);
    case 'rem':
      if (pos === 0) return [b * c + d];
      if (pos === 2) return exact(a - d, b);
      if (pos === 3) return [a - b * c];
      return c === 0 ? (a === d ? [d + 1, d + 2] : []) : exact(a - d, c);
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
      // Enumerate all but the last unknown; solve for the last one directly.
      const last = unknown[unknown.length - 1];
      const lastPos = rel.ids.indexOf(last);
      const solveLast = () => {
        for (const x of solveFor(rel, lastPos, v)) {
          if (!Number.isInteger(x) || x < 0 || x > p.max) continue;
          trial[last] = x;
          if (holds(rel, v)) solutions.push(unknown.map((id) => trial[id]));
        }
      };
      if (unknown.length === 1) solveLast();
      else
        for (let x = 0; x <= p.max && solutions.length < 2; x++) {
          trial[unknown[0]] = x;
          solveLast();
        }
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
