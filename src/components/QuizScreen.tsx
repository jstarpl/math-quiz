import { observer } from 'mobx-react-lite';
import { useEffect, useMemo } from 'react';
import type { QuizStore, Task } from '../store/QuizStore';
import { Keypad } from './Keypad';
import { PuzzleView } from './PuzzleView';

const PRAISE = ['Brawo!', 'Super!', 'Świetnie!', 'Doskonale!', 'Tak trzymaj!', 'Ekstra!', 'Mistrzowsko!'];

function instruction(task: Task): string {
  const { op, layout } = task.puzzle;
  if (layout === 'crossword') return 'Uzupełnij krzyżówkę. Działania czytamy w wierszach (→) i w kolumnach (↓).';
  if (op === 'rem') return 'Oblicz. Nie zapomnij o reszcie!';
  return 'Wpisz brakującą liczbę.';
}

export const QuizScreen = observer(function QuizScreen({ store }: { store: QuizStore }) {
  const task = store.current;
  const praise = useMemo(() => PRAISE[Math.floor(Math.random() * PRAISE.length)], [task]);

  // Physical keyboard support (desktop, tablets with a keyboard cover).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = store.current;
      if (!t || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) t.typeDigit(e.key);
      else if (e.key === 'Backspace' || e.key === 'Delete') t.backspace();
      else if (e.key === 'Enter') (t.finished ? store.next() : t.check());
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') t.selectNext(false);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') t.selectPrev();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  if (!task) return null;

  const submit = () => (task.finished ? store.next() : task.check());
  const isLast = store.index + 1 === store.tasks.length;

  return (
    <div className="card quiz">
      <div className="quiz-main">
        <div className="topbar">
          <span>
            Zadanie <strong>{store.index + 1}</strong> z {store.tasks.length}
          </span>
          <span className="score">
            ⭐ {store.points}
            {store.streak >= 2 && <span className="streak"> 🔥 {store.streak}</span>}
          </span>
        </div>
        <div className="progress">
          <div style={{ width: `${(100 * (store.index + (task.finished ? 1 : 0))) / store.tasks.length}%` }} />
        </div>

        <p className="instruction">{instruction(task)}</p>

        <div className="puzzle-wrap">
          <PuzzleView key={store.index} task={task} />
        </div>

        <div className={`feedback ${task.status}`} aria-live="polite">
          {task.status === 'correct' && `${praise} 🎉`}
          {task.status === 'corrected' && 'Dobrze! Udało się za drugim razem 👍'}
          {task.status === 'retry' && 'Prawie! Popraw zaznaczone liczby.'}
          {task.status === 'wrong' && 'Tym razem się nie udało. Zobacz poprawne odpowiedzi.'}
        </div>
      </div>

      <div className="quiz-side">
        <Keypad task={task} onSubmit={submit} />
        <div className="actions">
          <button className="ghost" onClick={() => store.backToSetup()}>
            Zakończ
          </button>
          {task.finished ? (
            <button className="primary" onClick={() => store.next()}>
              {isLast ? 'Wynik' : 'Dalej →'}
            </button>
          ) : (
            <button className="primary" disabled={!task.allFilled} onClick={() => task.check()}>
              Sprawdź
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
