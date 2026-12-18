import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createWalletClient, custom, getAddress, toHex, type Address, type Hex, type WalletClient } from 'viem';
import type { NetworkInfo } from '@solarena/sdk';

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown }): Promise<unknown>;
  on?(event: string, fn: (...args: never[]) => void): void;
  removeListener?(event: string, fn: (...args: never[]) => void): void;
}

export interface WalletInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
}

export interface DetectedWallet {
  info: WalletInfo;
  provider: Eip1193Provider;
}

interface WalletCtx {
  wallets: DetectedWallet[];
  current: DetectedWallet | null;
  address: Address | null;
  chainId: number | null;
  connecting: boolean;
  pickerOpen: boolean;
  openPicker: () => void;
  closePicker: () => void;
  connect: (w: DetectedWallet) => Promise<void>;
  disconnect: () => void;
  signMessage: (message: string) => Promise<Hex>;
  client: (net: NetworkInfo, rpcUrl: string) => Promise<WalletClient>;
}

const SAVED = 'solarena.wallet';
const Ctx = createContext<WalletCtx | null>(null);

type AnnounceEvent = CustomEvent<{ info: WalletInfo; provider: Eip1193Provider }>;

function legacyWallet(): DetectedWallet | null {
  const eth = (window as unknown as { ethereum?: Eip1193Provider & { isMetaMask?: boolean; isAvalanche?: boolean } }).ethereum;
  if (!eth) return null;
  const name = eth.isAvalanche ? 'Core' : eth.isMetaMask ? 'MetaMask' : 'Wallet du navigateur';
  return { info: { uuid: 'injected', name, icon: '', rdns: 'injected' }, provider: eth };
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallets, setWallets] = useState<DetectedWallet[]>([]);
  const [current, setCurrent] = useState<DetectedWallet | null>(null);
  const [address, setAddress] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const triedAuto = useRef(false);

  useEffect(() => {
    const onAnnounce = (e: Event) => {
      const { info, provider } = (e as AnnounceEvent).detail ?? {};
      if (!info?.uuid || !provider) return;
      setWallets((ws) => (ws.some((w) => w.info.uuid === info.uuid) ? ws : [...ws, { info, provider }]));
    };
    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    const t = setTimeout(() => {
      setWallets((ws) => {
        if (ws.length) return ws;
        const legacy = legacyWallet();
        return legacy ? [legacy] : ws;
      });
    }, 400);
    return () => {
      window.removeEventListener('eip6963:announceProvider', onAnnounce);
      clearTimeout(t);
    };
  }, []);

  const adopt = useCallback((w: DetectedWallet, accounts: unknown, chain: unknown) => {
    const list = Array.isArray(accounts) ? (accounts as string[]) : [];
    if (!list[0]) return false;
    setCurrent(w);
    setAddress(getAddress(list[0]));
    setChainId(typeof chain === 'string' ? Number.parseInt(chain, 16) : null);
    localStorage.setItem(SAVED, w.info.rdns);
    return true;
  }, []);

  useEffect(() => {
    if (triedAuto.current || current) return;
    const saved = localStorage.getItem(SAVED);
    const w = saved ? wallets.find((x) => x.info.rdns === saved) : undefined;
    if (!w) return;
    triedAuto.current = true;
    void Promise.all([w.provider.request({ method: 'eth_accounts' }), w.provider.request({ method: 'eth_chainId' })])
      .then(([accounts, chain]) => adopt(w, accounts, chain))
      .catch(() => {});
  }, [wallets, current, adopt]);

  useEffect(() => {
    const p = current?.provider;
    if (!p?.on) return;
    const onAccounts = (accounts: string[]) => {
      if (!accounts?.[0]) {
        setCurrent(null);
        setAddress(null);
        localStorage.removeItem(SAVED);
      } else setAddress(getAddress(accounts[0]));
    };
    const onChain = (id: string) => setChainId(Number.parseInt(id, 16));
    p.on('accountsChanged', onAccounts as never);
    p.on('chainChanged', onChain as never);
    return () => {
      p.removeListener?.('accountsChanged', onAccounts as never);
      p.removeListener?.('chainChanged', onChain as never);
    };
  }, [current]);

  const connect = useCallback(
    async (w: DetectedWallet) => {
      setConnecting(true);
      try {
        const accounts = await w.provider.request({ method: 'eth_requestAccounts' });
        const chain = await w.provider.request({ method: 'eth_chainId' });
        if (!adopt(w, accounts, chain)) throw new Error('Aucun compte autorisé dans le wallet.');
        setPickerOpen(false);
      } finally {
        setConnecting(false);
      }
    },
    [adopt],
  );

  const disconnect = useCallback(() => {
    const p = current?.provider;
    void p?.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }).catch(() => {});
    localStorage.removeItem(SAVED);
    setCurrent(null);
    setAddress(null);
  }, [current]);

  const signMessage = useCallback(
    async (message: string): Promise<Hex> => {
      if (!current || !address) throw new Error('WalletNotConnected');
      return (await current.provider.request({ method: 'personal_sign', params: [toHex(message), address] })) as Hex;
    },
    [current, address],
  );

  const client = useCallback(
    async (net: NetworkInfo, rpcUrl: string): Promise<WalletClient> => {
      if (!current || !address) throw new Error('WalletNotConnected');
      const want = net.chain.id;
      const now = Number.parseInt((await current.provider.request({ method: 'eth_chainId' })) as string, 16);
      if (now !== want) {
        const hex = toHex(want);
        try {
          await current.provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
        } catch (e) {
          const code = (e as { code?: number }).code;
          if (code !== 4902 && !/unrecognized|not been added|unknown chain/i.test((e as Error).message ?? '')) throw e;
          await current.provider.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: hex,
                chainName: net.label,
                nativeCurrency: net.chain.nativeCurrency,
                rpcUrls: [rpcUrl],
                blockExplorerUrls: net.explorer ? [net.explorer] : undefined,
              },
            ],
          });
        }
        setChainId(want);
      }
      return createWalletClient({ chain: net.chain, transport: custom(current.provider), account: address });
    },
    [current, address],
  );

  const value = useMemo<WalletCtx>(
    () => ({
      wallets,
      current,
      address,
      chainId,
      connecting,
      pickerOpen,
      openPicker: () => setPickerOpen(true),
      closePicker: () => setPickerOpen(false),
      connect,
      disconnect,
      signMessage,
      client,
    }),
    [wallets, current, address, chainId, connecting, pickerOpen, connect, disconnect, signMessage, client],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet(): WalletCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('WalletProvider manquant');
  return c;
}
