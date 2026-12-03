import { observer } from 'mobx-react-lite';
import type { CSSProperties } from 'react';
import type { Task } from '../store/QuizStore';

interface Props {
  task: Task;
  readOnly?: boolean;
  small?: boolean;
}

/**
 * Renders a puzzle as a grid. Blanks are buttons (not text inputs) so tapping
 * them on a tablet selects the cell without popping up the system keyboard;
 * digits come from the on-screen keypad or a physical keyboard.
 */
/** Smaller font for cells that must hold long numbers. */
function digitsClass(max: number): string {
  if (max >= 1000) return 'many-digits';
  return max >= 100 ? 'three-digits' : '';
}

export const PuzzleView = observer(function PuzzleView({ task, readOnly, small }: Props) {
  const { puzzle } = task;
  const cols = Math.max(...puzzle.grid.map((r) => r.length));
  const style = { '--cols': cols, '--rows': puzzle.grid.length } as CSSProperties;

  return (
    <div className={`puzzle ${puzzle.layout} ${small ? 'small' : ''} ${digitsClass(puzzle.max)}`} style={style}>
      {puzzle.grid.flatMap((row, y) =>
        row.map((cell, x) => {
          const key = `${y}-${x}`;
          if (cell.kind === 'empty') return <div key={key} className="cell empty" />;
          if (cell.kind === 'sym') return <div key={key} className="cell sym">{cell.text}</div>;
          const id = cell.id;
          if (!puzzle.blanks[id]) {
            return <div key={key} className="cell num given">{puzzle.values[id]}</div>;
          }
          const status = task.cellStatus(id);
          const selected = !readOnly && task.selectedId === id;
          return (
            <div key={key} className={`cell num blank ${status ?? ''} ${selected ? 'selected' : ''}`}>
              <button
                type="button"
                className="slot"
                disabled={readOnly || task.finished}
                aria-label={`Okienko${task.inputs[id] ? `, wpisano ${task.inputs[id]}` : ', puste'}`}
                aria-pressed={selected}
                onPointerDown={(e) => {
                  // Select immediately on touch, without waiting for click.
                  e.preventDefault();
                  task.select(id);
                }}
                onClick={() => task.select(id)}
              >
                {task.inputs[id] ?? ''}
                {selected && <span className="caret" />}
              </button>
              {status === 'revealed' && <span className="answer">{puzzle.values[id]}</span>}
            </div>
          );
        }),
      )}
    </div>
  );
});
