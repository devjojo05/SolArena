import { GameId, gameInfo } from '@solarena/sdk';
import { GameBadge, MoneyIcon } from '../components/Icons';
import { explorerUrl } from '../lib/config';
import { short, avax, timeAgo } from '../lib/format';
import { useGame } from '../lib/game';

export function History() {
  const { history, me, account, hello } = useGame();
  const network = hello?.mode === 'evm' ? hello.network : undefined;
  if (!me) {
    return (
      <main className="page narrow">
        <h1>Historique</h1>
        <p className="muted">Connecte ton wallet pour voir ton historique.</p>
      </main>
    );
  }
  const duels = history.filter((h) => h.kind === 'duel');
  const wins = duels.filter((h) => h.kind === 'duel' && h.outcome === 'win').length;
  return (
    <main className="page narrow">
      <h1>Historique</h1>
      <div className="stats">
        <div className="stat">
          <small>Duels joués</small>
          <b>{duels.length}</b>
        </div>
        <div className="stat">
          <small>Victoires</small>
          <b>{wins}</b>
        </div>
        <div className="stat">
          <small>Gagné (net)</small>
          <b className={BigInt(account?.stats.won ?? '0') > 0n ? 'pos' : ''}>{BigInt(account?.stats.won ?? '0') > 0n ? '+' : ''}{avax(account?.stats.won ?? '0')}</b>
        </div>
        <div className="stat">
          <small>Perdu</small>
          <b className={BigInt(account?.stats.lost ?? '0') > 0n ? 'neg' : ''}>{BigInt(account?.stats.lost ?? '0') > 0n ? '-' : ''}{avax(account?.stats.lost ?? '0')}</b>
        </div>
      </div>
      <p className="muted small">Historique enregistré dans ce navigateur. Les gains et pertes réglés sont aussi visibles sur Avalanche.</p>
      {history.length === 0 ? (
        <p className="muted">Rien pour l'instant. Lance une partie !</p>
      ) : (
        <ul className="history">
          {history.map((h, i) => {
            switch (h.kind) {
              case 'duel': {
                const net = h.outcome === 'win' ? BigInt(h.amount) - BigInt(h.fee) : h.outcome === 'loss' ? -BigInt(h.amount) : 0n;
                return (
                  <li key={i}>
                    <GameBadge game={h.game} />
                    <div className="grow">
                      <a href={`#/duel/${h.id}`}>{gameInfo(h.game).name}</a> contre {short(h.opponent)}
                      <div className="muted small">
                        mise {avax(h.stake)} AVAX · {timeAgo(h.ts)}
                      </div>
                    </div>
                    <b className={h.outcome === 'win' ? 'pos' : h.outcome === 'loss' ? 'neg' : 'muted'}>
                      {h.outcome === 'draw' ? 'Égalité' : `${net > 0n ? '+' : ''}${avax(net)} AVAX`}
                    </b>
                  </li>
                );
              }
              case 'snake':
                return (
                  <li key={i}>
                    <GameBadge game={GameId.Snake} />
                    <div className="grow">
                      Snake Arena : {h.outcome === 'dead' ? `éliminé par ${short(h.killer)}` : 'encaissé'}
                      <div className="muted small">{timeAgo(h.ts)}</div>
                    </div>
                    <b className={h.outcome === 'dead' ? 'neg' : 'pos'}>
                      {h.outcome === 'dead' ? '-' : ''}
                      {avax(h.amount)} AVAX
                    </b>
                  </li>
                );
              case 'deposit':
              case 'withdraw':
              case 'exit':
                return (
                  <li key={i}>
                    <span className="hist-ico">
                      <MoneyIcon dir={h.kind === 'deposit' ? 'in' : 'out'} />
                    </span>
                    <div className="grow">
                      {h.kind === 'deposit' ? 'Dépôt' : h.kind === 'withdraw' ? 'Retrait' : h.step}
                      <div className="muted small">
                        {timeAgo(h.ts)}
                        {h.signature && network && explorerUrl('tx', h.signature, network) && (
                          <>
                            {' · '}
                            <a href={explorerUrl('tx', h.signature, network)!} target="_blank" rel="noreferrer">
                              transaction
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                    {'amount' in h && <b>{avax(h.amount)} AVAX</b>}
                  </li>
                );
            }
          })}
        </ul>
      )}
    </main>
  );
}
