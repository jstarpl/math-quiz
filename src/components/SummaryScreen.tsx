import { observer } from 'mobx-react-lite';
import type { QuizStore } from '../store/QuizStore';
import { PuzzleView } from './PuzzleView';

function verdict(ratio: number): string {
  if (ratio === 1) return 'Wszystko bezbłędnie! Jesteś mistrzem! 🏆';
  if (ratio >= 0.8) return 'Bardzo dobrze! 🌟';
  if (ratio >= 0.5) return 'Dobrze! Poćwicz jeszcze trochę. 💪';
  return 'Nie poddawaj się – ćwiczenie czyni mistrza! 🙂';
}

export const SummaryScreen = observer(function SummaryScreen({ store }: { store: QuizStore }) {
  const total = store.tasks.length;
  const notPerfect = store.tasks.filter((t) => t.status !== 'correct');
  return (
    <div className="card summary">
      <h2>{verdict(store.points / total)}</h2>
      <div className="stats">
        <div className="stat ok">
          <strong>{store.count('correct')}</strong>
          <span>od razu dobrze</span>
        </div>
        <div className="stat mid">
          <strong>{store.count('corrected')}</strong>
          <span>po poprawce</span>
        </div>
        <div className="stat bad">
          <strong>{store.count('wrong')}</strong>
          <span>błędne</span>
        </div>
      </div>
      <p className="total">
        Punkty: <strong>{store.points}</strong> / {total}
      </p>

      {notPerfect.length > 0 && (
        <>
          <h3>Do powtórki</h3>
          <div className="review">
            {notPerfect.map((t, i) => (
              <PuzzleView key={i} task={t} readOnly small />
            ))}
          </div>
        </>
      )}

      <div className="actions">
        <button className="ghost" onClick={() => store.backToSetup()}>
          Ustawienia
        </button>
        {notPerfect.length > 0 && (
          <button className="secondary" onClick={() => store.practiceMistakes()}>
            Poćwicz błędy
          </button>
        )}
        <button className="primary" onClick={() => store.start()}>
          Nowa runda
        </button>
      </div>
    </div>
  );
});
