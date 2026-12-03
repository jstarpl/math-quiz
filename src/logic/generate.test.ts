import { describe, expect, it } from 'vitest';
import { type GenOptions, type SmallOperand, SMALL_LIMIT, generatePuzzle } from './generate';
import { type Layout, type Op, type Puzzle, holds, isUniquelySolvable } from './puzzle';

const ops: Op[] = ['add', 'sub', 'mul', 'div', 'rem'];
const layouts: Layout[] = ['equation', 'crossword'];

function expectValid(p: Puzzle, max: number) {
  expect(p.max).toBe(max);
  expect(p.values.every((v) => Number.isInteger(v) && v >= 0 && v <= max)).toBe(true);
  expect(p.relations.every((r) => holds(r, (id) => p.values[id]))).toBe(true);
  expect(p.blanks.some(Boolean)).toBe(true);
  expect(isUniquelySolvable(p)).toBe(true);
  const ids = p.grid.flat().flatMap((c) => (c.kind === 'num' ? [c.id] : []));
  expect(new Set(ids).size).toBe(p.values.length);
}

describe('generatePuzzle', () => {
  for (const op of ops) {
    for (const layout of layouts) {
      it(`${op} / ${layout}: valid, in range and uniquely solvable`, () => {
        for (let i = 0; i < 200; i++) expectValid(generatePuzzle(op, layout), 30);
      });
    }
  }

  it('respects other maximum numbers, also with extreme options', () => {
    const smalls: SmallOperand[] = ['off', 'first', 'second', 'any'];
    for (const max of [10, 17, 50, 100]) {
      for (const op of ops) {
        for (const layout of layouts) {
          for (const smallOperand of smalls) {
            for (const bias of [-1, 1]) {
              const opts: Partial<GenOptions> = { max, smallOperand, biasFirst: bias, biasSecond: -bias };
              for (let i = 0; i < 3; i++) expectValid(generatePuzzle(op, layout, opts), max);
            }
          }
        }
      }
    }
  });

  it('keeps the chosen operand below 10 in equations', () => {
    for (const op of ops) {
      for (let i = 0; i < 100; i++) {
        const first = generatePuzzle(op, 'equation', { max: 100, smallOperand: 'first' });
        expect(first.values[0]).toBeLessThan(SMALL_LIMIT);
        const second = generatePuzzle(op, 'equation', { max: 100, smallOperand: 'second' });
        expect(second.values[1]).toBeLessThan(SMALL_LIMIT);
        const any = generatePuzzle(op, 'equation', { max: 100, smallOperand: 'any' });
        expect(Math.min(any.values[0], any.values[1])).toBeLessThan(SMALL_LIMIT);
      }
    }
  });

  it('keeps the chosen operand below 10 in crosswords (horizontal equations), even with extreme bias', () => {
    const ok = (limit: SmallOperand, a: number, b: number) =>
      limit === 'first' ? a < SMALL_LIMIT : limit === 'second' ? b < SMALL_LIMIT : Math.min(a, b) < SMALL_LIMIT;
    let crosswords = 0;
    let total = 0;
    for (const op of ops) {
      for (const max of [30, 100]) {
        for (const limit of ['first', 'second', 'any'] as SmallOperand[]) {
          for (const bias of [-1, 1]) {
            for (let i = 0; i < 5; i++) {
              const p = generatePuzzle(op, 'crossword', { max, smallOperand: limit, biasFirst: bias, biasSecond: bias });
              total++;
              if (p.layout === 'equation') {
                expect(ok(limit, p.values[0], p.values[1])).toBe(true);
                continue;
              }
              crosswords++;
              const rows = op === 'rem' ? [[0, 1], [4, 5]] : [[0, 1], [3, 4]];
              for (const [a, b] of rows) expect(ok(limit, p.values[a], p.values[b])).toBe(true);
            }
          }
        }
      }
    }
    // Falling back to an equation should be the exception.
    expect(crosswords / total).toBeGreaterThan(0.8);
  });

  it('without the result limit, keeps only the operands (divisor and quotient in division) within max', () => {
    // Cells that must stay within max: every cell except results / the top-left dividend.
    const limited: Record<Op, { equation: number[]; crossword: number[] }> = {
      add: { equation: [0, 1], crossword: [0, 1, 3, 4] },
      sub: { equation: [0, 1, 2], crossword: [0, 1, 2, 3, 4, 5, 6, 7] },
      mul: { equation: [0, 1], crossword: [0, 1, 3, 4] },
      div: { equation: [1, 2], crossword: [1, 2, 3, 4, 5, 6, 7] },
      rem: { equation: [1, 2, 3], crossword: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
    };
    const over: Partial<Record<Op, boolean>> = {};
    let crosswords = 0;
    let total = 0;
    for (const max of [10, 30, 100]) {
      for (const op of ops) {
        for (const layout of layouts) {
          for (const bias of [-1, 0, 1]) {
            for (let i = 0; i < 10; i++) {
              const p = generatePuzzle(op, layout, { max, limitResult: false, biasFirst: bias, biasSecond: bias });
              if (layout === 'crossword') total++;
              if (p.layout === 'crossword') crosswords++;
              expect(p.values.every((v) => Number.isInteger(v) && v >= 0 && v <= p.max)).toBe(true);
              expect(p.relations.every((r) => holds(r, (id) => p.values[id]))).toBe(true);
              expect(isUniquelySolvable(p)).toBe(true);
              for (const id of limited[op][p.layout]) expect(p.values[id]).toBeLessThanOrEqual(max);
              if (p.values.some((v) => v > max)) over[op] = true;
            }
          }
        }
      }
    }
    expect(over).toEqual({ add: true, mul: true, div: true, rem: true });
    expect(crosswords / total).toBeGreaterThan(0.8);
  });

  it('bias sliders shift the operands', () => {
    const avg = (bias: number, which: 0 | 1) => {
      let sum = 0;
      for (let i = 0; i < 400; i++) {
        const p = generatePuzzle('add', 'equation', { max: 50, biasFirst: which === 0 ? bias : 0, biasSecond: which === 1 ? bias : 0 });
        sum += p.values[which];
      }
      return sum / 400;
    };
    expect(avg(1, 0)).toBeGreaterThan(avg(-1, 0) + 10);
    expect(avg(1, 1)).toBeGreaterThan(avg(-1, 1) + 10);
  });
});
