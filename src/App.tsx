import { observer } from 'mobx-react-lite';
import { QuizScreen } from './components/QuizScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { SetupScreen } from './components/SetupScreen';
import { SummaryScreen } from './components/SummaryScreen';
import { store } from './store/QuizStore';

export const App = observer(function App() {
  return (
    <main className="app">
      <header>
        <h1>
          <span className="logo">×÷</span> Matematyczny trening
        </h1>
        <p>
          Liczby w zakresie 0–{store.settings.max}
          {!store.settings.limitResult && ' (wynik bez limitu)'}
        </p>
      </header>
      {store.phase === 'setup' && <SetupScreen store={store} />}
      {store.phase === 'settings' && <SettingsScreen store={store} />}
      {store.phase === 'quiz' && <QuizScreen store={store} />}
      {store.phase === 'summary' && <SummaryScreen store={store} />}
    </main>
  );
});
