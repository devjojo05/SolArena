import { loadConfig, loadDotEnv, loadOrCreateRefereeKey } from './config';
import { Ledger } from './ledger/balances';
import { MockChain } from './ledger/mockChain';
import { EvmChain } from './ledger/evmChain';
import type { ChainAdapter } from './ledger/types';
import { DuelManager } from './games/duels/engine';
import { SnakeArena } from './games/snake/arena';
import { GameServer } from './net/server';

const log = (m: string) => console.log(`[${new Date().toLocaleTimeString('fr-FR')}] ${m}`);

async function main(): Promise<void> {
  loadDotEnv();
  const cfg = loadConfig();
  let chain: ChainAdapter;
  if (cfg.chainMode === 'mock') {
    chain = new MockChain(cfg.dataDir, { log });
    log('Mode DÉMO (CHAIN_MODE=mock) : faux AVAX, aucune transaction réelle. Le bouton « robinet » donne 1 AVAX fictif.');
  } else {
    const referee = loadOrCreateRefereeKey(cfg.refereeKeyPath, log);
    log(`Mode RÉEL : Avalanche (${cfg.network})`);
    chain = await EvmChain.create({
      network: cfg.network,
      rpcUrl: cfg.rpcUrl,
      referee,
      arenaAddress: cfg.arenaAddress,
      vaultName: cfg.vaultName,
      publicUrl: cfg.publicUrl,
      minDeposit: cfg.minDeposit,
      dataDir: cfg.dataDir,
      log,
    });
  }

  const ledger = new Ledger(chain, { log });
  let server: GameServer | null = null;
  const duels = new DuelManager(ledger, { isOnline: (p) => server?.isOnline(p) ?? false, log });
  const snake = new SnakeArena(ledger, { log });
  server = new GameServer({ ledger, duels, snake, log });

  await ledger.start();
  snake.start();
  const port = await server.listen(cfg.port);
  log(`Serveur de jeu prêt : ws://localhost:${port} (santé : http://localhost:${port}/health)`);

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log(`Arrêt (${signal})…`);
    snake.stop();
    duels.shutdown();
    await server!.close().catch(() => {});
    await ledger.stop();
    log('Journal des transactions enregistré. À bientôt !');
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGBREAK', () => void shutdown('SIGBREAK'));
  process.on('SIGHUP', () => void shutdown('SIGHUP'));
}

main().catch((e) => {
  console.error(`Impossible de démarrer le serveur : ${(e as Error).message}`);
  process.exit(1);
});
