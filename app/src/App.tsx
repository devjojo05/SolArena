import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { WalletPicker } from './components/WalletPicker';
import { GameProvider } from './lib/game';
import { useRoute } from './lib/router';
import { ToastProvider } from './lib/toast';
import { WalletProvider } from './lib/wallet';
import { About } from './pages/About';
import { DuelPage } from './pages/DuelPage';
import { History } from './pages/History';
import { Home } from './pages/Home';
import { Lobby } from './pages/Lobby';
import { WalletPage } from './pages/WalletPage';
import { SnakePage } from './snake/SnakePage';

function Routes() {
  const [page, arg] = useRoute();
  switch (page) {
    case undefined:
      return <Home />;
    case 'wallet':
      return <WalletPage />;
    case 'duels':
      return <Lobby key={arg ?? ''} slug={arg} />;
    case 'duel':
      return arg ? <DuelPage key={arg} id={arg} /> : <Lobby />;
    case 'snake':
      return <SnakePage />;
    case 'history':
      return <History />;
    case 'about':
      return <About />;
    default:
      return (
        <main className="page narrow">
          <h1>Page introuvable</h1>
          <p>
            <a href="#/">Retour à l'accueil</a>
          </p>
        </main>
      );
  }
}

export function App() {
  return (
    <ToastProvider>
      <WalletProvider>
        <GameProvider>
          <Shell />
          <WalletPicker />
        </GameProvider>
      </WalletProvider>
    </ToastProvider>
  );
}

function Shell() {
  const [page] = useRoute();
  const full = page === 'snake';
  return (
    <div className={full ? 'shell shell-full' : 'shell'}>
      <Header />
      <Routes />
      {!full && <Footer />}
    </div>
  );
}
