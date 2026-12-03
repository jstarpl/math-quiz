import { observer } from 'mobx-react-lite';
import type { Op } from '../logic/puzzle';
import type { LayoutChoice, QuizStore, Settings } from '../store/QuizStore';

const OPS: { op: Op; label: string; example: string }[] = [
  { op: 'add', label: 'Dodawanie', example: '17 + 8 = 25' },
  { op: 'sub', label: 'Odejmowanie', example: '23 − 9 = 14' },
  { op: 'mul', label: 'Mnożenie', example: '4 · 6 = 24' },
  { op: 'div', label: 'Dzielenie', example: '24 : 6 = 4' },
  { op: 'rem', label: 'Dzielenie z resztą', example: '17 : 5 = 3 r. 2' },
];

const LAYOUTS: { value: LayoutChoice; label: string }[] = [
  { value: 'equation', label: 'Działania' },
  { value: 'crossword', label: 'Krzyżówki' },
  { value: 'mixed', label: 'Na zmianę' },
];

const COUNTS = [5, 10, 15, 20];

function settingsSummary(s: Settings): string {
  const parts = [s.limitResult ? `liczby 0–${s.max}` : `liczby 0–${s.max}, wynik bez limitu`];
  const bias = (v: number, name: string) => {
    if (v < 0) parts.push(`${name} raczej mniejsza`);
    if (v > 0) parts.push(`${name} raczej większa`);
  };
  bias(s.biasFirst, 'pierwsza');
  bias(s.biasSecond, 'druga');
  if (s.smallOperand === 'first') parts.push('pierwsza < 10');
  if (s.smallOperand === 'second') parts.push('druga < 10');
  if (s.smallOperand === 'any') parts.push('jedna < 10');
  if (s.missingAnywhere) parts.push('okienko w środku');
  return parts.join(' · ');
}

export const SetupScreen = observer(function SetupScreen({ store }: { store: QuizStore }) {
  const { settings } = store;
  return (
    <div className="card setup">
      <h2>Co ćwiczymy?</h2>
      <div className="choices">
        {OPS.map(({ op, label, example }) => (
          <button
            key={op}
            className={`choice ${settings.ops.includes(op) ? 'on' : ''}`}
            aria-pressed={settings.ops.includes(op)}
            onClick={() => store.toggleOp(op)}
          >
            <strong>{label}</strong>
            <span className="example">{example}</span>
          </button>
        ))}
      </div>

      <h2>Jak wyglądają zadania?</h2>
      <div className="segmented">
        {LAYOUTS.map(({ value, label }) => (
          <button key={value} className={settings.layout === value ? 'on' : ''} onClick={() => store.setLayout(value)}>
            {label}
          </button>
        ))}
      </div>

      <h2>Ile zadań?</h2>
      <div className="segmented">
        {COUNTS.map((c) => (
          <button key={c} className={settings.count === c ? 'on' : ''} onClick={() => store.setCount(c)}>
            {c}
          </button>
        ))}
      </div>

      <button className="settings-link" onClick={() => store.openSettings()}>
        <span className="gear" aria-hidden>
          ⚙️
        </span>
        <span className="settings-text">
          <strong>Ustawienia liczb</strong>
          <span>{settingsSummary(settings)}</span>
        </span>
        <span className="chevron" aria-hidden>
          ›
        </span>
      </button>

      <button className="primary big" disabled={!store.canStart} onClick={() => store.start()}>
        Zaczynamy! 🚀
      </button>
      {!store.canStart && <p className="hint">Wybierz co najmniej jedno działanie.</p>}
    </div>
  );
});
