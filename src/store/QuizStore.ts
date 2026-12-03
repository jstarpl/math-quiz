import { makeAutoObservable } from 'mobx';
import { type GenOptions, type SmallOperand, generatePuzzle } from '../logic/generate';
import { DEFAULT_MAX, type Layout, MAX_MAX, MIN_MAX, type Op, type Puzzle } from '../logic/puzzle';

export type LayoutChoice = Layout | 'mixed';
export type TaskStatus = 'answering' | 'retry' | 'correct' | 'corrected' | 'wrong';
export type CellStatus = 'ok' | 'bad' | 'revealed' | null;

const MAX_ATTEMPTS = 2;

export class Task {
  inputs: Record<number, string> = {};
  attempts = 0;
  status: TaskStatus = 'answering';
  /** Blank cells marked wrong at the last check. */
  wrongIds = new Set<number>();
  /** The blank cell that receives typed / tapped digits. */
  selectedId: number | null = null;
  /** The next digit replaces the cell content instead of appending to it. */
  private replaceOnType = true;

  constructor(public readonly puzzle: Puzzle) {
    makeAutoObservable(this, { puzzle: false });
    this.selectedId = this.blankIds[0] ?? null;
  }

  /** Blank cell ids in reading order (row by row, left to right). */
  get blankIds(): number[] {
    return this.puzzle.grid
      .flat()
      .flatMap((c) => (c.kind === 'num' && this.puzzle.blanks[c.id] ? [c.id] : []));
  }

  select(id: number) {
    if (this.finished || !this.puzzle.blanks[id]) return;
    this.selectedId = id;
    this.replaceOnType = true;
  }

  /** Moves selection to the next empty (or wrong) blank after the current one. */
  selectNext(onlyUnfinished = true) {
    const order = this.blankIds;
    const start = this.selectedId === null ? -1 : order.indexOf(this.selectedId);
    for (let k = 1; k <= order.length; k++) {
      const id = order[(start + k + order.length) % order.length];
      if (!onlyUnfinished || !this.inputs[id] || this.wrongIds.has(id)) {
        if (id !== this.selectedId) this.select(id);
        return;
      }
    }
  }

  selectPrev() {
    const order = this.blankIds;
    const i = this.selectedId === null ? 0 : order.indexOf(this.selectedId);
    this.select(order[(i - 1 + order.length) % order.length]);
  }

  typeDigit(digit: string) {
    const id = this.selectedId;
    if (id === null || this.finished) return;
    const old = this.inputs[id] ?? '';
    const value = this.replaceOnType || old.length >= this.maxDigits ? digit : old + digit;
    this.setInput(id, value);
    this.replaceOnType = false;
    // A number is complete when another digit would exceed the maximum
    // (e.g. with max 30: "0", "4".."9" and any two digits).
    const complete = value.length >= this.maxDigits || value === '0' || Number(value) * 10 > this.puzzle.max;
    if (complete) this.selectNext();
  }

  backspace() {
    const id = this.selectedId;
    if (id === null || this.finished) return;
    this.setInput(id, (this.inputs[id] ?? '').slice(0, -1));
    this.replaceOnType = false;
  }

  get maxDigits(): number {
    return String(this.puzzle.max).length;
  }

  get allFilled(): boolean {
    return this.blankIds.every((id) => (this.inputs[id] ?? '') !== '');
  }

  get finished(): boolean {
    return this.status === 'correct' || this.status === 'corrected' || this.status === 'wrong';
  }

  setInput(id: number, value: string) {
    if (this.finished) return;
    this.inputs[id] = value.replace(/\D/g, '').slice(0, this.maxDigits);
    this.wrongIds.delete(id);
  }

  isRight(id: number): boolean {
    return Number(this.inputs[id]) === this.puzzle.values[id] && this.inputs[id] !== '';
  }

  check() {
    if (this.finished || !this.allFilled) return;
    this.attempts++;
    this.wrongIds = new Set(this.blankIds.filter((id) => !this.isRight(id)));
    if (this.wrongIds.size === 0) this.status = this.attempts === 1 ? 'correct' : 'corrected';
    else this.status = this.attempts >= MAX_ATTEMPTS ? 'wrong' : 'retry';
    if (this.status === 'retry') this.select(this.blankIds.find((id) => this.wrongIds.has(id))!);
    if (this.finished) this.selectedId = null;
  }

  cellStatus(id: number): CellStatus {
    if (!this.puzzle.blanks[id]) return null;
    if (this.status === 'wrong') return this.isRight(id) ? 'ok' : 'revealed';
    if (this.finished) return 'ok';
    return this.wrongIds.has(id) ? 'bad' : null;
  }
}

export interface Settings {
  ops: Op[];
  layout: LayoutChoice;
  count: number;
  missingAnywhere: boolean;
  /** Largest number used anywhere in the tasks. */
  max: number;
  /** When false, `max` limits only the operands (sums, products and dividends may exceed it). */
  limitResult: boolean;
  /** -1..1: prefer smaller / larger first operand. */
  biasFirst: number;
  /** -1..1: prefer smaller / larger second operand. */
  biasSecond: number;
  /** Keep one of the operands below 10. */
  smallOperand: SmallOperand;
}

const SETTINGS_KEY = 'math-quiz-settings';
export const DEFAULT_SETTINGS: Settings = {
  ops: ['mul', 'div', 'rem'],
  layout: 'mixed',
  count: 10,
  missingAnywhere: true,
  max: DEFAULT_MAX,
  limitResult: true,
  biasFirst: 0,
  biasSecond: 0,
  smallOperand: 'off',
};

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const s = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } as Settings;
      s.max = clamp(Math.round(Number(s.max) || DEFAULT_MAX), MIN_MAX, MAX_MAX);
      s.limitResult = s.limitResult !== false;
      s.biasFirst = clamp(Number(s.biasFirst) || 0, -1, 1);
      s.biasSecond = clamp(Number(s.biasSecond) || 0, -1, 1);
      if (s.ops.length > 0) return s;
    }
  } catch {
    /* storage unavailable – use defaults */
  }
  return { ...DEFAULT_SETTINGS };
}

export class QuizStore {
  settings: Settings = loadSettings();
  phase: 'setup' | 'settings' | 'quiz' | 'summary' = 'setup';
  tasks: Task[] = [];
  index = 0;

  constructor() {
    makeAutoObservable(this);
  }

  /* ---------- settings ---------- */

  toggleOp(op: Op) {
    const ops = this.settings.ops;
    this.settings.ops = ops.includes(op) ? ops.filter((o) => o !== op) : [...ops, op];
    this.saveSettings();
  }

  setLayout(layout: LayoutChoice) {
    this.settings.layout = layout;
    this.saveSettings();
  }

  setCount(count: number) {
    this.settings.count = count;
    this.saveSettings();
  }

  setMissingAnywhere(value: boolean) {
    this.settings.missingAnywhere = value;
    this.saveSettings();
  }

  setMax(max: number) {
    this.settings.max = clamp(Math.round(max), MIN_MAX, MAX_MAX);
    this.saveSettings();
  }

  setLimitResult(value: boolean) {
    this.settings.limitResult = value;
    this.saveSettings();
  }

  setBias(which: 'first' | 'second', value: number) {
    const v = clamp(Math.round(value * 10) / 10, -1, 1);
    if (which === 'first') this.settings.biasFirst = v;
    else this.settings.biasSecond = v;
    this.saveSettings();
  }

  setSmallOperand(value: SmallOperand) {
    this.settings.smallOperand = value;
    this.saveSettings();
  }

  /** Restores the number settings (not the chosen operations). */
  resetNumberSettings() {
    const { max, limitResult, biasFirst, biasSecond, smallOperand, missingAnywhere } = DEFAULT_SETTINGS;
    Object.assign(this.settings, { max, limitResult, biasFirst, biasSecond, smallOperand, missingAnywhere });
    this.saveSettings();
  }

  get genOptions(): GenOptions {
    const { max, limitResult, missingAnywhere, biasFirst, biasSecond, smallOperand } = this.settings;
    return { max, limitResult, missingAnywhere, biasFirst, biasSecond, smallOperand };
  }

  openSettings() {
    this.phase = 'settings';
  }

  private saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
  }

  get canStart() {
    return this.settings.ops.length > 0;
  }

  /* ---------- quiz flow ---------- */

  start() {
    if (!this.canStart) return;
    const { ops, layout, count } = this.settings;
    const puzzles: Puzzle[] = [];
    for (let i = 0; i < count; i++) {
      // Spread operations evenly, then shuffle.
      const op = ops[i % ops.length];
      const lay: Layout = layout === 'mixed' ? (i % 2 === 0 ? 'equation' : 'crossword') : layout;
      puzzles.push(generatePuzzle(op, lay, this.genOptions));
    }
    this.begin(shuffle(puzzles));
  }

  /** Starts a new round with the puzzles that were not solved on the first try. */
  practiceMistakes() {
    const puzzles = this.tasks.filter((t) => t.status !== 'correct').map((t) => t.puzzle);
    if (puzzles.length) this.begin(shuffle(puzzles));
  }

  private begin(puzzles: Puzzle[]) {
    this.tasks = puzzles.map((p) => new Task(p));
    this.index = 0;
    this.phase = 'quiz';
  }

  get current(): Task | undefined {
    return this.tasks[this.index];
  }

  next() {
    if (!this.current?.finished) return;
    if (this.index + 1 < this.tasks.length) this.index++;
    else this.phase = 'summary';
  }

  backToSetup() {
    this.phase = 'setup';
  }

  /* ---------- stats ---------- */

  count(status: TaskStatus) {
    return this.tasks.filter((t) => t.status === status).length;
  }

  get points() {
    return this.count('correct') + 0.5 * this.count('corrected');
  }

  get streak() {
    let s = 0;
    const last = this.current?.finished ? this.index : this.index - 1;
    for (let i = last; i >= 0 && this.tasks[i].status === 'correct'; i--) s++;
    return s;
  }
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const store = new QuizStore();
