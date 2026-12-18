import { createPublicClient, http, isAddress, type Address, type Hash, type WalletClient } from 'viem';
import {
  ARENA_ABI,
  EXIT_DELAY_SECS,
  WEI_PER_UNIT,
  avaxToUnits,
  isArenaContract,
  readSeat,
  readVault,
  type SeatInfo,
  type ServerMessageOf,
  type VaultInfo,
} from '@solarena/sdk';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StakePicker } from '../components/StakePicker';
import { chainOf, explorerUrl } from '../lib/config';
import { frenchError } from '../lib/errors';
import { avax } from '../lib/format';
import { useGame, useNow, useServer } from '../lib/game';
import { useToast } from '../lib/toast';
import { useWallet } from '../lib/wallet';

const VAULT_KEY = 'solarena.vault.evm';

function parseAvax(s: string): bigint | null {
  try {
    const v = avaxToUnits(s);
    return v > 0n ? v : null;
  } catch {
    return null;
  }
}

export function WalletPage() {
  const { hello, account, me, send, identity, demo, status, record } = useGame();
  const wallet = useWallet();
  const toast = useToast();
  const now = useNow(500);
  const mock = hello?.mode === 'mock';
  const network = hello?.mode === 'evm' ? hello.network : undefined;
  const target = useMemo(() => chainOf(network), [network]);
  const pub = useMemo(() => createPublicClient({ chain: target.info.chain, transport: http(target.rpcUrl) }), [target]);
  const [vaultAddr, setVaultAddr] = useState<string>(() => localStorage.getItem(VAULT_KEY) ?? '');
  const [vault, setVault] = useState<VaultInfo | null>(null);
  const [genuine, setGenuine] = useState<boolean | null>(null);
  const [seat, setSeat] = useState<SeatInfo | null>(null);
  const [depositAmt, setDepositAmt] = useState('0.5');
  const [withdrawAmt, setWithdrawAmt] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<'in' | 'out'>('in');
  const [txs, setTxs] = useState<ServerMessageOf<'tx'>[]>([]);
  const [lastSig, setLastSig] = useState<string | null>(null);

  useEffect(() => {
    if (hello?.mode === 'evm' && hello.vault) {
      setVaultAddr(hello.vault);
      localStorage.setItem(VAULT_KEY, hello.vault);
    }
  }, [hello]);

  useServer('tx', (m) => {
    if (m.op === 'cash_out') setTxs((t) => [m, ...t].slice(0, 6));
  });

  const vaultKey = useMemo(() => (isAddress(vaultAddr) ? (vaultAddr as Address) : null), [vaultAddr]);

  const reload = useCallback(async () => {
    if (mock || !vaultKey) return;
    try {
      const ok = await isArenaContract(pub, vaultKey);
      setGenuine(ok);
      if (!ok) return;
      setVault(await readVault(pub, vaultKey));
      setSeat(wallet.address ? await readSeat(pub, vaultKey, wallet.address) : null);
    } catch {
      return;
    }
  }, [pub, vaultKey, wallet.address, mock]);

  useEffect(() => {
    void reload();
    const t = setInterval(() => void reload(), 10_000);
    return () => clearInterval(t);
  }, [reload]);

  const txLink = (hash: string) => {
    const href = explorerUrl('tx', hash, target.info.name);
    return href ? { href, label: 'Explorateur' } : undefined;
  };

  async function sendTx(label: string, run: (wc: WalletClient, from: Address) => Promise<Hash>): Promise<Hash | null> {
    if (!wallet.address) {
      wallet.openPicker();
      return null;
    }
    if (genuine === false) {
      toast('error', "Ce contrat n'est pas le coffre officiel SolArena : opération bloquée.");
      return null;
    }
    setBusy(label);
    try {
      const wc = await wallet.client(target.info, target.rpcUrl);
      const hash = await run(wc, wallet.address);
      setLastSig(hash);
      toast('info', `${label} : transaction envoyée…`, txLink(hash));
      const receipt = await pub.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error('Transaction annulée par le réseau.');
      toast('ok', `${label} : confirmé.`, txLink(hash));
      return hash;
    } catch (e) {
      toast('error', `${label} : ${frenchError(e)}`);
      return null;
    } finally {
      setBusy(null);
      void reload();
    }
  }

  async function onDeposit() {
    const amount = parseAvax(depositAmt);
    if (!wallet.address) return wallet.openPicker();
    if (!amount || !vaultKey) return toast('error', 'Montant invalide.');
    if (vault && amount < vault.minDeposit) return toast('error', `Dépôt minimum : ${avax(vault.minDeposit)} AVAX.`);
    const hash = await sendTx('Dépôt', (wc, from) =>
      wc.writeContract({ address: vaultKey, abi: ARENA_ABI, functionName: 'deposit', value: amount * WEI_PER_UNIT, account: from, chain: target.info.chain }),
    );
    if (hash) {
      send({ t: 'refresh' });
      record({ kind: 'deposit', ts: Date.now(), amount: amount.toString(), signature: hash });
    }
  }

  function onWithdraw(all: boolean) {
    if (!account) return;
    const amount = all ? BigInt(account.available) : parseAvax(withdrawAmt);
    if (!amount || amount <= 0n) return toast('error', all ? 'Rien à retirer.' : 'Montant invalide.');
    if (amount > BigInt(account.available)) return toast('error', 'Montant supérieur à ton solde disponible.');
    if (send({ t: 'withdraw', amount: amount.toString() })) toast('info', 'Demande de retrait envoyée au serveur.');
  }

  async function onExit(step: 'request' | 'force') {
    if (!vaultKey) return;
    const label = step === 'request' ? 'Demande de sortie' : 'Sortie forcée';
    const functionName = step === 'request' ? 'requestExit' : 'forceExit';
    const hash = await sendTx(label, (wc, from) => wc.writeContract({ address: vaultKey, abi: ARENA_ABI, functionName, account: from, chain: target.info.chain }));
    if (hash) {
      record({ kind: 'exit', ts: Date.now(), signature: hash, step: label });
      send({ t: 'refresh' });
    }
  }

  const exitAt = seat && seat.exitRequestedAt ? (seat.exitRequestedAt + EXIT_DELAY_SECS) * 1000 : 0;
  const exitLeft = exitAt ? Math.max(0, Math.ceil((exitAt - now) / 1000)) : 0;
  const lastLink = lastSig ? explorerUrl('tx', lastSig, target.info.name) : null;

  return (
    <main className="page narrow">
      {!identity && (
        <section className="card connect-card">
          <h2>Connecte-toi pour jouer</h2>
          <p className="muted">Ton argent reste dans un smart contract Avalanche. Toi seul peux le retirer vers ton wallet.</p>
          <div className="row center">
            <button className="btn" onClick={wallet.openPicker}>
              Connecter un wallet
            </button>
            {mock && (
              <button className="btn alt" onClick={demo.start}>
                Jouer en démo
              </button>
            )}
          </div>
        </section>
      )}

      {genuine === false && (
        <section className="card danger">
          <p className="warn">Attention : le contrat {vaultAddr} n'est pas le coffre officiel SolArena. Les dépôts sont bloqués sur ce site.</p>
        </section>
      )}

      <section className="card balance-card">
        <span className="muted">Solde disponible</span>
        <div className="amount">
          {account ? avax(account.available) : '0'} <span>AVAX</span>
        </div>
        {account && BigInt(account.locked) > 0n && <div className="muted small">+ {avax(account.locked)} AVAX en jeu</div>}
        {account && (
          <div className="stats3">
            <div>
              <b className={BigInt(account.stats.won) > 0n ? 'pos' : ''}>{BigInt(account.stats.won) > 0n ? '+' : ''}{avax(account.stats.won)}</b>
              <small>gagnés</small>
            </div>
            <div>
              <b className={BigInt(account.stats.lost) > 0n ? 'neg' : ''}>{BigInt(account.stats.lost) > 0n ? '-' : ''}{avax(account.stats.lost)}</b>
              <small>perdus</small>
            </div>
            <div>
              <b>{account.stats.games}</b>
              <small>parties</small>
            </div>
          </div>
        )}
        {account?.exiting && <p className="warn">Sortie d'urgence en cours : tu ne peux plus lancer de partie.</p>}
        {!account && identity && <p className="muted small">{!me ? 'Connecte-toi pour voir ton solde.' : 'Chargement…'}</p>}
      </section>

      <section className="card">
        <div className="tabs">
          <button className={tab === 'in' ? 'active' : ''} onClick={() => setTab('in')}>
            Déposer
          </button>
          <button className={tab === 'out' ? 'active' : ''} onClick={() => setTab('out')}>
            Retirer
          </button>
        </div>

        {tab === 'in' &&
          (mock ? (
            <>
              <p className="muted">Mode démo : les AVAX sont faux et aucune blockchain n'est utilisée.</p>
              <button className="btn big full" disabled={!me} onClick={() => send({ t: 'faucet' })}>
                Recevoir 1 AVAX de démo
              </button>
            </>
          ) : (
            <>
              <p className="muted small">
                Tes AVAX vont dans le coffre du smart contract{vault ? ` (minimum ${avax(vault.minDeposit)} AVAX)` : ''}. Aucun frais, à part le petit
                coût du réseau.
              </p>
              {vault && !vault.open && <p className="warn">Ce coffre n'accepte plus de dépôts.</p>}
              <StakePicker value={depositAmt} onChange={setDepositAmt} options={['0.1', '0.5', '1', '5']} />
              <button className="btn big full" disabled={!!busy || !vaultKey || genuine === false} onClick={onDeposit}>
                {busy === 'Dépôt' ? 'Envoi…' : `Déposer ${parseAvax(depositAmt) ? avax(parseAvax(depositAmt)) : ''} AVAX`}
              </button>
              {lastLink && (
                <p className="small center">
                  <a href={lastLink} target="_blank" rel="noreferrer">
                    Voir la dernière transaction
                  </a>
                </p>
              )}
            </>
          ))}

        {tab === 'out' && (
          <>
            <p className="muted small">Le smart contract envoie les AVAX directement dans ton wallet. Aucun frais.</p>
            <div className="row">
              <input
                className="input"
                inputMode="decimal"
                placeholder="0,5"
                value={withdrawAmt}
                onChange={(e) => setWithdrawAmt(e.target.value)}
                aria-label="Montant à retirer"
              />
              <span className="unit">AVAX</span>
              <button className="btn ghost" disabled={!account} onClick={() => setWithdrawAmt(account ? avax(account.available, 9).replace(',', '.') : '')}>
                Max
              </button>
            </div>
            <button className="btn big full" disabled={!account || status !== 'open'} onClick={() => onWithdraw(false)}>
              Retirer
            </button>
          </>
        )}

        {txs.length > 0 && (
          <ul className="tx-list">
            {txs.map((t, i) => {
              const href = t.signature && !mock ? explorerUrl('tx', t.signature, target.info.name) : null;
              return (
                <li key={i} className={`tx-${t.status}`}>
                  Retrait {avax(t.amount)} AVAX : {{ queued: 'en file', sent: 'envoyé', confirmed: 'confirmé ✓', failed: 'échoué' }[t.status]}
                  {href && (
                    <>
                      {' '}
                      ·{' '}
                      <a href={href} target="_blank" rel="noreferrer">
                        explorateur
                      </a>
                    </>
                  )}
                  {t.error && <span className="neg"> ({frenchError(t.error)})</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <a className="card link-card" href="#/history">
        <span>Historique de mes parties</span>
        <span aria-hidden>→</span>
      </a>

      {account && (
        <details className="card more">
          <summary>Détails du solde</summary>
          <dl className="kv">
            <dt>Disponible</dt>
            <dd>{avax(account.available)} AVAX</dd>
            <dt>En jeu</dt>
            <dd>{avax(account.locked)} AVAX</dd>
            <dt>Confirmé on-chain</dt>
            <dd>{avax(account.chain)} AVAX</dd>
            <dt>Après opérations en attente</dt>
            <dd>{avax(account.projected)} AVAX</dd>
            {seat?.exists && (
              <>
                <dt>Total déposé</dt>
                <dd>{avax(seat.deposited)} AVAX</dd>
                <dt>Total retiré</dt>
                <dd>{avax(seat.withdrawn)} AVAX</dd>
              </>
            )}
          </dl>
        </details>
      )}

      {!mock && (
        <details className="card more danger">
          <summary>Le site ne répond plus ? Récupère ton argent seul</summary>
          <p className="small">
            Tu peux récupérer ton argent sans le serveur : demande la sortie, attends {EXIT_DELAY_SECS} s, puis retire tout. Ces transactions passent
            directement par le smart contract. Pendant la sortie, tu ne peux plus jouer.
          </p>
          {!vaultKey && (
            <div className="row">
              <input className="input" placeholder="Adresse du coffre (0x…)" value={vaultAddr} onChange={(e) => setVaultAddr(e.target.value.trim())} />
            </div>
          )}
          {!wallet.address ? (
            <button className="btn ghost" onClick={wallet.openPicker}>
              Connecter mon wallet
            </button>
          ) : !seat?.exists ? (
            <p className="muted small">Aucune place trouvée dans ce coffre pour ce wallet.</p>
          ) : (
            <>
              <p>
                Solde on-chain de ta place : <b>{avax(seat.balance)} AVAX</b>
              </p>
              <div className="exit-steps">
                <button className="btn warn" disabled={!!busy || seat.balance === 0n || seat.exitRequestedAt !== 0} onClick={() => onExit('request')}>
                  1. Demander la sortie
                </button>
                <button className="btn warn" disabled={!!busy || !exitAt || exitLeft > 0 || seat.balance === 0n} onClick={() => onExit('force')}>
                  2. Tout retirer {exitAt && exitLeft > 0 ? `(${exitLeft} s)` : ''}
                </button>
              </div>
              {exitAt > 0 && exitLeft > 0 && (
                <div className="progress">
                  <div style={{ width: `${100 - (exitLeft / EXIT_DELAY_SECS) * 100}%` }} />
                </div>
              )}
            </>
          )}
        </details>
      )}
    </main>
  );
}
