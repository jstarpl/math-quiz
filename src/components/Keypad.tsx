import { observer } from 'mobx-react-lite';
import type { Task } from '../store/QuizStore';

interface Props {
  task: Task;
  onSubmit: () => void;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Large on-screen number pad for touch screens. */
export const Keypad = observer(function Keypad({ task, onSubmit }: Props) {
  const locked = task.finished;
  // Use pointerdown so fast taps by small fingers register immediately
  // (and no focus/zoom side effects happen on touch devices).
  const press = (fn: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      fn();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === ' ') {
        e.preventDefault();
        fn();
      }
    },
  });

  return (
    <div className="keypad" role="group" aria-label="Klawiatura liczbowa">
      {DIGITS.map((d) => (
        <button key={d} type="button" disabled={locked} {...press(() => task.typeDigit(d))}>
          {d}
        </button>
      ))}
      <button type="button" className="key-back" disabled={locked} aria-label="Usuń" {...press(() => task.backspace())}>
        ⌫
      </button>
      <button type="button" disabled={locked} {...press(() => task.typeDigit('0'))}>
        0
      </button>
      <button
        type="button"
        className="key-ok"
        disabled={!locked && !task.allFilled}
        aria-label={locked ? 'Dalej' : 'Sprawdź'}
        {...press(onSubmit)}
      >
        {locked ? '➜' : '✓'}
      </button>
    </div>
  );
});
