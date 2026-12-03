import { observer } from 'mobx-react-lite';
import { useMemo, useState } from 'react';
import { type SmallOperand, generatePuzzle } from '../logic/generate';
import { MAX_MAX, MIN_MAX, type Op, type Puzzle, SYMBOL } from '../logic/puzzle';
import type { QuizStore } from '../store/QuizStore';

const SMALL_OPTIONS: { value: SmallOperand; label: string }[] = [
  { value: 'off', label: 'Bez limitu' },
  { value: 'first', label: 'Pierwsza' },
  { value: 'second', label: 'Druga' },
  { value: 'any', label: 'Którakolwiek' },
];

const MAX_PRESETS = [10, 20, 30, 50, 100];

function biasLabel(v: number): string {
  if (v <= -0.6) return 'małe';
  if (v < 0) return 'raczej małe';
  if (v === 0) return 'bez preferencji';
  if (v < 0.6) return 'raczej duże';
  return 'duże';
}

function formatExample(p: Puzzle): string {
  const v = p.values;
  if (p.op === 'rem') return `${v[0]} : ${v[1]} = ${v[2]} r. ${v[3]}`;
  return `${v[0]} ${SYMBOL[p.op]} ${v[1]} = ${v[2]}`;
}

interface BiasSliderProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
}

function BiasSlider({ label, value, onChange }: BiasSliderProps) {
  return (
    <div className="slider-row">
      <div className="slider-head">
        <span>{label}</span>
        <strong>{biasLabel(value)}</strong>
      </div>
      <div className="slider-line">
        <span className="end">mniejsze</span>
        <input
          type="range"
          min={-1}
          max={1}
          step={0.1}
          value={value}
          aria-label={label}
          aria-valuetext={biasLabel(value)}
          onChange={(e) => onChange(Number(e.target.value))}
          onDoubleClick={() => onChange(0)}
        />
        <span className="end">większe</span>
      </div>
    </div>
  );
}

export const SettingsScreen = observer(function SettingsScreen({ store }: { store: QuizStore }) {
  const { settings } = store;
  const [seed, setSeed] = useState(0);
  const ops: Op[] = settings.ops.length ? settings.ops : ['add', 'sub', 'mul', 'div', 'rem'];
  const options = store.genOptions;
  const optionsKey = JSON.stringify(options);

  const examples = useMemo(
    () =>
      Array.from({ length: 8 }, (_v, i) =>
        formatExample(generatePuzzle(ops[i % ops.length], 'equation', { ...options, missingAnywhere: false })),
      ),
    // Regenerate when the options, operations or the "other examples" button change.
    [optionsKey, ops.join(), seed],
  );

  return (
    <div className="card settings">
      <h2 className="first">Największa liczba</h2>
      <p className="note">
        {settings.limitResult
          ? 'Żadna liczba w zadaniu – także wynik – nie będzie większa.'
          : 'Dotyczy liczb w działaniu – wynik może być większy.'}
      </p>
      <div className="max-row">
        <button className="round" aria-label="Mniej" onClick={() => store.setMax(settings.max - 1)} disabled={settings.max <= MIN_MAX}>
          −
        </button>
        <output className="max-value">{settings.max}</output>
        <button className="round" aria-label="Więcej" onClick={() => store.setMax(settings.max + 1)} disabled={settings.max >= MAX_MAX}>
          +
        </button>
        <input
          className="max-slider"
          type="range"
          min={MIN_MAX}
          max={MAX_MAX}
          step={1}
          value={settings.max}
          aria-label="Największa liczba"
          onChange={(e) => store.setMax(Number(e.target.value))}
        />
      </div>
      <div className="segmented presets">
        {MAX_PRESETS.map((m) => (
          <button key={m} className={settings.max === m ? 'on' : ''} onClick={() => store.setMax(m)}>
            {m}
          </button>
        ))}
      </div>
      <label className="toggle">
        <input type="checkbox" checked={!settings.limitResult} onChange={(e) => store.setLimitResult(!e.target.checked)} />
        Wynik może być większy (np. 9 · 9 = 81 przy limicie 10; w dzieleniu – dzielna, np. 81 : 9 = 9)
      </label>

      <h2>Wielkość liczb w działaniu</h2>
      <p className="note">
        Pierwsza liczba to pierwszy składnik, odjemna, pierwszy czynnik lub dzielna. Druga – drugi składnik, odjemnik,
        drugi czynnik lub dzielnik. W krzyżówkach dotyczy to działań w wierszach.
      </p>
      <BiasSlider label="Pierwsza liczba" value={settings.biasFirst} onChange={(v) => store.setBias('first', v)} />
      <BiasSlider label="Druga liczba" value={settings.biasSecond} onChange={(v) => store.setBias('second', v)} />

      <h2>Jedna z liczb mniejsza od 10</h2>
      <div className="segmented">
        {SMALL_OPTIONS.map(({ value, label }) => (
          <button
            key={value}
            className={settings.smallOperand === value ? 'on' : ''}
            onClick={() => store.setSmallOperand(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="toggle">
        <input
          type="checkbox"
          checked={settings.missingAnywhere}
          onChange={(e) => store.setMissingAnywhere(e.target.checked)}
        />
        Okienko może być też w środku działania (np. 4 · ☐ = 24)
      </label>

      <div className="preview">
        <div className="preview-head">
          <h2>Przykłady</h2>
          <button className="secondary small-btn" onClick={() => setSeed((x) => x + 1)}>
            🎲 Inne
          </button>
        </div>
        <ul>
          {examples.map((ex, i) => (
            <li key={i}>{ex}</li>
          ))}
        </ul>
      </div>

      <div className="actions">
        <button className="ghost" onClick={() => store.resetNumberSettings()}>
          Przywróć domyślne
        </button>
        <button className="primary" onClick={() => store.backToSetup()}>
          Gotowe ✓
        </button>
      </div>
    </div>
  );
});
