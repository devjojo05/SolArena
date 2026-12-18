import {
  authMessage,
  duelRoleOf,
  type ClientMessage,
  type DuelStateMessage,
  type ServerMessageOf,
  type ServerMessageType,
} from '@solarena/sdk';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { GameClient, type ConnStatus } from './client';
import { SERVER_URL, explorerUrl } from './config';
import { loadDemoAccount, forgetDemoAccount, type DemoAccount } from './demo';
import { frenchError } from './errors';
import { addHistory, loadHistory, type HistoryEntry } from './history';
import { avax } from './format';
import { useToast } from './toast';
import { useWallet } from './wallet';

export type Hello = ServerMessageOf<'hello'>;
export type Account = ServerMessageOf<'account'>;
export type Lobby = ServerMessageOf<'lobby'>;
export type AuthState = 'none' | 'signing' | 'authed' | 'no_sign' | 'refused';

interface Identity {
  pubkey: string;
  kind: 'wallet' | 'demo';
  sign: ((m: string) => Promise<string>) | null;
}

interface GameCtx {
  client: GameClient;
  status: ConnStatus;
  hello: Hello | null;
  me: string | null;
  identity: Identity | null;
  authState: AuthState;
  signIn: () => void;
  account: Account | null;
  lobby: Lobby | null;
  myDuels: Record<string, DuelStateMessage>;
  history: HistoryEntry[];
  record: (e: HistoryEntry) => void;
  demo: { active: boolean; start: () => void; stop: () => void };
  send: (m: ClientMessage) => boolean;
}

const Ctx = createContext<GameCtx | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const wallet = useWallet();
  const client = useMemo(() => new GameClient(SERVER_URL), []);
  const [status, setStatus] = useState<ConnStatus>('connecting');
  const [hello, setHello] = useState<Hello | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [authState, setAuthState] = useState<AuthState>('none');
  const [account, setAccount] = useState<Account | null>(null);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [myDuels, setMyDuels] = useState<Record<string, DuelStateMessage>>({});
  const [demoAcc, setDemoAcc] = useState<DemoAccount | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const triedRef = useRef<string>('');
  const meRef = useRef<string | null>(null);
  meRef.current = me;

  useEffect(() => {
    client.start();
    return () => client.stop();
  }, [client]);

  useEffect(() => {
    loadDemoAccount(false)
      .then((a) => a && setDemoAcc(a))
      .catch(() => {});
  }, []);

  const identity = useMemo<Identity | null>(() => {
    if (demoAcc && hello?.mode === 'mock') return { pubkey: demoAcc.pubkey, kind: 'demo', sign: demoAcc.sign };
    if (wallet.address) return { pubkey: wallet.address, kind: 'wallet', sign: wallet.signMessage };
    return null;
  }, [demoAcc, hello?.mode, wallet.address, wallet.signMessage]);

  useEffect(() => setHistory(loadHistory(me)), [me]);

  const record = useCallback((e: HistoryEntry) => {
    const pk = meRef.current;
    if (pk) setHistory(addHistory(pk, e));
  }, []);

  useEffect(() => {
    const offs = [
      client.onStatus((s) => {
        setStatus(s);
        if (s === 'open') client.send({ t: 'lobby_subscribe' });
        if (s !== 'open') {
          setMe(null);
          setAccount(null);
          setAuthState('none');
          triedRef.current = '';
        }
      }),
      client.on('hello', (m) => setHello(m)),
      client.on('authed', (m) => {
        setMe(m.address);
        setAuthState('authed');
        client.send({ t: 'refresh' });
      }),
      client.on('account', (m) => setAccount(m)),
      client.on('lobby', (m) => setLobby(m)),
      client.on('error', (m) => toast('error', m.message)),
      client.on('tx', (m) => {
        const pk = meRef.current;
        const href = m.signature && hello?.mode === 'evm' ? explorerUrl('tx', m.signature, hello.network) : null;
        const link = href ? { href, label: 'Voir la transaction' } : undefined;
        if (m.op === 'cash_out') {
          if (m.status === 'confirmed') {
            toast('ok', `Retrait de ${avax(m.amount)} AVAX confirmé.`, link);
            if (pk) setHistory(addHistory(pk, { kind: 'withdraw', ts: Date.now(), amount: m.amount, signature: m.signature }));
          } else if (m.status === 'failed') toast('error', `Retrait échoué : ${m.error ? frenchError(m.error) : 'erreur inconnue'}`);
          else if (m.status === 'sent') toast('info', 'Retrait envoyé sur Avalanche…', link);
        } else if (m.status === 'confirmed' && link) {
          toast('ok', `Résultat enregistré sur Avalanche (${avax(m.amount)} AVAX).`, link);
        } else if (m.status === 'failed') {
          toast('error', `Enregistrement on-chain échoué : ${m.error ? frenchError(m.error) : 'erreur'}`);
        }
      }),
      client.on('duel_state', (m) => {
        const pk = meRef.current;
        const role = duelRoleOf(m, pk);
        if (!role || !pk) return;
        setMyDuels((prev) => {
          const old = prev[m.id];
          if (old && old.status === m.status && old.opponent === m.opponent) return prev;
          const next = { ...prev };
          if (m.status === 'open' || m.status === 'playing') next[m.id] = m;
          else delete next[m.id];
          return next;
        });
        if (m.status === 'finished' && m.result) {
          const r = m.result;
          const outcome = r.winner === null ? 'draw' : r.winner === pk ? 'win' : 'loss';
          setHistory(
            addHistory(pk, {
              kind: 'duel',
              ts: Date.now(),
              id: m.id,
              game: m.game,
              stake: m.stake,
              outcome,
              amount: r.amount,
              fee: r.fee,
              opponent: role === 'creator' ? m.opponent : m.creator,
            }),
          );
        }
      }),
      client.on('snake_dead', (m) => {
        const pk = meRef.current;
        if (pk) setHistory(addHistory(pk, { kind: 'snake', ts: Date.now(), outcome: 'dead', amount: m.amount, killer: m.killer }));
      }),
      client.on('snake_left', (m) => {
        const pk = meRef.current;
        if (pk) setHistory(addHistory(pk, { kind: 'snake', ts: Date.now(), outcome: 'left', amount: m.amount }));
      }),
    ];
    return () => offs.forEach((f) => f());
  }, [client, toast, hello?.network, hello?.mode]);

  useEffect(() => {
    if (me && identity?.pubkey !== me) {
      setMe(null);
      setAccount(null);
      setMyDuels({});
      client.stop();
      client.start();
    }
  }, [identity?.pubkey, me, client]);

  const doSign = useCallback(
    async (force: boolean) => {
      if (status !== 'open' || !hello || !identity || me) return;
      const key = hello.challenge + identity.pubkey;
      if (!force && triedRef.current === key) return;
      triedRef.current = key;
      if (!identity.sign) {
        setAuthState('no_sign');
        return;
      }
      setAuthState('signing');
      try {
        const signature = await identity.sign(authMessage(hello.challenge));
        client.send({ t: 'auth', address: identity.pubkey, signature });
      } catch (e) {
        setAuthState('refused');
        if (identity.kind === 'wallet') toast('error', `Connexion refusée : ${frenchError(e)}`);
      }
    },
    [status, hello, identity, me, client, toast],
  );

  useEffect(() => {
    void doSign(false);
  }, [doSign]);

  const signIn = useCallback(() => void doSign(true), [doSign]);

  const demo = useMemo(
    () => ({
      active: identity?.kind === 'demo',
      start: () => {
        loadDemoAccount(true)
          .then((a) => setDemoAcc(a))
          .catch(() => toast('error', 'Impossible de créer le compte démo dans ce navigateur.'));
      },
      stop: () => {
        forgetDemoAccount();
        setDemoAcc(null);
      },
    }),
    [identity?.kind, toast],
  );

  const send = useCallback((m: ClientMessage) => {
    const ok = client.send(m);
    if (!ok) toast('error', 'Serveur de jeu injoignable, reconnexion en cours…');
    return ok;
  }, [client, toast]);

  const value: GameCtx = {
    client,
    status,
    hello,
    me,
    identity,
    authState,
    signIn,
    account,
    lobby,
    myDuels,
    history,
    record,
    demo,
    send,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useGame(): GameCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('GameProvider manquant');
  return c;
}

export function useServer<T extends ServerMessageType>(type: T, h: (m: ServerMessageOf<T>) => void): void {
  const { client } = useGame();
  const ref = useRef(h);
  ref.current = h;
  useEffect(() => client.on(type, (m) => ref.current(m)), [client, type]);
}

export function useNow(intervalMs = 250): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return Math.max(now, Date.now());
}
