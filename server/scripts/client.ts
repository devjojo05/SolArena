import WebSocket from 'ws';
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { authMessage, type ClientMessage, type ServerMessage, type ServerMessageOf, type ServerMessageType } from '@solarena/sdk';

export interface TestWallet {
  account: PrivateKeyAccount;
  pubkey: string;
}

export function newWallet(privateKey: `0x${string}` = generatePrivateKey()): TestWallet {
  const account = privateKeyToAccount(privateKey);
  return { account, pubkey: account.address };
}

export function signChallenge(w: TestWallet, challenge: string): Promise<string> {
  return w.account.signMessage({ message: authMessage(challenge) });
}

type Waiter = { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void; reject: (e: Error) => void; timer: NodeJS.Timeout };

export class WsClient {
  readonly ws: WebSocket;
  readonly log: ServerMessage[] = [];
  private waiters: Waiter[] = [];
  closed: Promise<{ code: number; reason: string }>;
  lastChallenge: string | null = null;

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (data) => {
      const m = JSON.parse(data.toString()) as ServerMessage;
      if (m.t === 'hello') this.lastChallenge = m.challenge;
      this.log.push(m);
      for (const w of [...this.waiters])
        if (w.pred(m)) {
          clearTimeout(w.timer);
          this.waiters.splice(this.waiters.indexOf(w), 1);
          w.resolve(m);
        }
    });
    this.closed = new Promise((resolve) => this.ws.on('close', (code, reason) => resolve({ code, reason: reason.toString() })));
    this.ws.on('error', () => {});
  }

  send(m: ClientMessage | Record<string, unknown>): void {
    this.ws.send(JSON.stringify(m));
  }

  sendRaw(raw: string): void {
    this.ws.send(raw);
  }

  wait<T extends ServerMessageType>(t: T, pred: (m: ServerMessageOf<T>) => boolean = () => true, timeoutMs = 10_000, fromLog = true): Promise<ServerMessageOf<T>> {
    const test = (m: ServerMessage) => m.t === t && pred(m as ServerMessageOf<T>);
    if (fromLog) {
      const found = this.log.find(test);
      if (found) {
        this.log.splice(this.log.indexOf(found), 1);
        return Promise.resolve(found as ServerMessageOf<T>);
      }
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.timer !== timer);
        reject(new Error(`délai dépassé en attendant « ${t} »`));
      }, timeoutMs);
      this.waiters.push({
        pred: test,
        resolve: (m) => {
          const i = this.log.indexOf(m);
          if (i >= 0) this.log.splice(i, 1);
          resolve(m as ServerMessageOf<T>);
        },
        reject,
        timer,
      });
    });
  }

  clear(): void {
    this.log.length = 0;
  }

  async auth(w: TestWallet): Promise<void> {
    const challenge = this.lastChallenge ?? (await this.wait('hello')).challenge;
    this.lastChallenge = null;
    this.send({ t: 'auth', address: w.pubkey, signature: await signChallenge(w, challenge) });
    await this.wait('authed');
  }

  close(): void {
    this.ws.close();
  }
}

export async function connect(url: string): Promise<WsClient> {
  const c = new WsClient(url);
  await new Promise<void>((resolve, reject) => {
    c.ws.once('open', () => resolve());
    c.ws.once('error', reject);
  });
  return c;
}
