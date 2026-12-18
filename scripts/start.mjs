import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const real = process.argv.includes('--reel');

const [major] = process.versions.node.split('.').map(Number);
if (major < 20) {
  console.error(`Node.js 20 ou plus est nécessaire (version actuelle : ${process.versions.node}).`);
  process.exit(1);
}

if (!existsSync(join(root, 'node_modules'))) {
  console.log('Installation des dépendances (première fois)...');
  const r = spawnSync('npm', ['install'], { cwd: root, stdio: 'inherit', shell: isWin });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const children = [];
let stopping = false;

function run(name, color, args, env, cmd = 'npm') {
  const child = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, shell: isWin });
  const prefix = `\x1b[${color}m[${name}]\x1b[0m `;
  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) if (line.trim()) out.write(prefix + line + '\n');
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`${prefix}s'est arrêté (code ${code}). Arrêt de tout.`);
      stop(1);
    }
  });
  children.push(child);
  return child;
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (c.exitCode !== null || !c.pid) continue;
    if (isWin) spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
    else c.kill('SIGTERM');
  }
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

async function waitFor(url, seconds, onWait) {
  for (let i = 0; i < seconds * 2; i++) {
    try {
      if ((await fetch(url)).ok) return true;
    } catch {}
    if (onWait && i > 0 && i % 60 === 0) onWait();
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function openBrowser(url) {
  if (process.env.NO_BROWSER) return;
  if (isWin) spawn('cmd', ['/c', 'start', '""', url], { detached: true, stdio: 'ignore' }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

const CONFIG_TEMPLATE = `NETWORK=fuji
RPC_URL=
GITHUB_URL=https://github.com/devjojo05/SolArena
PUBLIC_URL=ws://localhost:8787
PORT=8787
APP_PORT=4173
ARENA_ADDRESS=
VAULT_NAME=SolArena
MIN_DEPOSIT=0.01
`;

function readConfig() {
  const file = join(root, 'config-reel.env');
  if (!existsSync(file)) {
    writeFileSync(file, CONFIG_TEMPLATE);
    console.log('\nJ’ai créé config-reel.env : remplis-le (réseau, lien GitHub...), enregistre, puis relance.\n');
    if (isWin) spawn('notepad', [file], { detached: true, stdio: 'ignore' }).unref();
    process.exit(0);
  }
  const cfg = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) cfg[m[1]] = m[2];
  }
  return cfg;
}

const NETWORKS = {
  fuji: { rpc: 'https://api.avax-test.network/ext/bc/C/rpc', label: 'Avalanche Fuji (test)', faucet: 'https://core.app/tools/testnet-faucet/?subnet=c&token=c' },
  avalanche: { rpc: 'https://api.avax.network/ext/bc/C/rpc', label: 'Avalanche (vrais AVAX)' },
  local: { rpc: 'http://127.0.0.1:8545', label: 'blockchain locale de test' },
};

function treasuryAddress() {
  const src = readFileSync(join(root, 'contracts', 'Arena.sol'), 'utf8');
  return /address public constant TREASURY = (0x[0-9a-fA-F]{40});/.exec(src)?.[1] ?? '';
}

async function refereeAddress(keyFile) {
  const { generatePrivateKey, privateKeyToAccount } = await import('viem/accounts');
  if (!existsSync(keyFile)) {
    mkdirSync(dirname(keyFile), { recursive: true });
    writeFileSync(keyFile, generatePrivateKey() + '\n', { mode: 0o600 });
  }
  const raw = readFileSync(keyFile, 'utf8').trim();
  return privateKeyToAccount(raw.startsWith('0x') ? raw : `0x${raw}`).address;
}

async function rpc(url, method, params = []) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await res.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

function git(args, opts = {}) {
  return spawnSync('git', args, { cwd: root, encoding: 'utf8', ...opts });
}

async function publishGithub(ask, url) {
  if (!url || url.includes('VOTRE-PSEUDO')) {
    console.log('GitHub : pas de lien dans config-reel.env, publication sautée.');
    return;
  }
  if (!/^o/i.test(await ask(`Publier le code sur ${url} ? (o/N) `))) return;
  if (!existsSync(join(root, '.git'))) git(['init', '-b', 'main']);
  git(['add', '-A']);
  const staged = git(['diff', '--cached', '--name-only']).stdout.split(/\r?\n/).filter(Boolean);
  const secret = staged.filter((f) => /(^|\/)(keys|data)\/|\.env$|config-reel\.env$|referee\.(json|key)$|\.key$|keypair/i.test(f));
  if (secret.length) {
    git(['reset', '-q']);
    console.error(`Publication annulée : fichiers secrets détectés (${secret.join(', ')}).`);
    return;
  }
  if (staged.length) git(['commit', '-q', '-m', 'SolArena : mise à jour'], { stdio: 'inherit' });
  const sameRepo = (u) => u.trim().replace(/^https:\/\/[^@/]+@/, 'https://').replace(/\.git$/, '').replace(/\/$/, '').toLowerCase();
  const origin = git(['remote', 'get-url', 'origin']);
  if (origin.status !== 0) git(['remote', 'add', 'origin', url]);
  else if (sameRepo(origin.stdout) !== sameRepo(url)) git(['remote', 'set-url', 'origin', url]);
  const branch = git(['branch', '--show-current']).stdout.trim() || 'main';
  const push = git(['push', '-u', 'origin', branch], { stdio: 'inherit' });
  console.log(push.status === 0 ? `Code publié : ${url}` : 'La publication sur GitHub a échoué (voir le message ci-dessus).');
}

let serverEnv = { CHAIN_MODE: 'mock' };
let appEnv = {};
const SERVER_PORT = Number(process.env.PORT || 8787);
let APP_PORT = Number(process.env.APP_PORT || 5173);

if (real) {
  const cfg = readConfig();
  cfg.NETWORK = (cfg.NETWORK || 'fuji').toLowerCase();
  const net = NETWORKS[cfg.NETWORK];
  if (!net) {
    console.error(`NETWORK invalide dans config-reel.env : « ${cfg.NETWORK} » (fuji, avalanche ou local).`);
    process.exit(1);
  }
  cfg.RPC_URL ||= net.rpc;
  const treasury = treasuryAddress();
  if (cfg.NETWORK !== 'local' && /^0x0{40}$/i.test(treasury)) {
    console.error('Il manque ton adresse de trésorerie (les 2 %) dans contracts/Arena.sol : le mode réel ne peut pas démarrer.');
    process.exit(1);
  }
  const port = Number(cfg.PORT || SERVER_PORT);
  APP_PORT = Number(cfg.APP_PORT || 4173);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => rl.question(q);
  console.log(`SolArena : mode RÉEL sur ${net.label} (${cfg.RPC_URL})`);
  console.log(`Trésorerie (2 % de chaque gain, écrite dans le contrat) : ${treasury}`);
  if (cfg.NETWORK === 'avalanche' && (await ask('ATTENTION : vrais AVAX. Tape MAINNET pour continuer : ')) !== 'MAINNET') process.exit(1);
  await publishGithub(ask, cfg.GITHUB_URL);
  rl.close();
  const keyFile = join(root, 'server', cfg.REFEREE_KEY || 'keys/referee.key');
  const referee = await refereeAddress(keyFile);
  if (cfg.NETWORK === 'local') {
    run('blockchain', '32', ['hardhat', 'node', '--port', '8545'], {}, 'npx');
    let up = false;
    for (let i = 0; i < 120 && !up; i++) {
      up = await rpc(cfg.RPC_URL, 'eth_chainId').then(() => true, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    if (!up) {
      console.error('La blockchain locale ne démarre pas.');
      stop(1);
    }
    await rpc(cfg.RPC_URL, 'hardhat_setBalance', [referee, '0x56BC75E2D63100000']);
  }
  serverEnv = {
    CHAIN_MODE: 'evm',
    NETWORK: cfg.NETWORK,
    RPC_URL: cfg.RPC_URL,
    PORT: String(port),
    PUBLIC_URL: cfg.PUBLIC_URL || `ws://localhost:${port}`,
    VAULT_NAME: cfg.VAULT_NAME || 'SolArena',
    MIN_DEPOSIT: cfg.MIN_DEPOSIT || '0.01',
    REFEREE_KEY: keyFile,
    ...(cfg.ARENA_ADDRESS ? { ARENA_ADDRESS: cfg.ARENA_ADDRESS } : {}),
  };
  appEnv = {
    VITE_SERVER_URL: serverEnv.PUBLIC_URL,
    VITE_NETWORK: cfg.NETWORK,
    VITE_RPC_URL: cfg.RPC_URL,
    VITE_GITHUB_URL: cfg.GITHUB_URL || '',
  };
  console.log(`Wallet du serveur (arbitre) : ${referee}`);
  console.log("  Il paie les frais de transaction : garde-y un peu d'AVAX (0,1 AVAX suffit pour commencer).");
  if (net.faucet) console.log(`  AVAX de test gratuits : ${net.faucet}`);
  try {
    const bal = BigInt(await rpc(cfg.RPC_URL, 'eth_getBalance', [referee, 'latest']));
    console.log(`  Solde actuel : ${Number(bal / 10n ** 12n) / 1e6} AVAX`);
  } catch {
    console.log('  Solde illisible pour le moment (réseau injoignable ?).');
  }
  console.log('Construction du site...');
  const b = spawnSync('npm', ['run', 'build', '-w', '@solarena/app'], { cwd: root, stdio: 'inherit', shell: isWin, env: { ...process.env, ...appEnv } });
  if (b.status !== 0) process.exit(1);
  run('serveur', '35', ['run', 'start', '-w', '@solarena/server'], serverEnv);
  run('site', '36', ['run', 'preview', '-w', '@solarena/app', '--', '--host', '--port', String(APP_PORT), '--strictPort'], appEnv);
} else {
  console.log('SolArena : mode DÉMO (faux AVAX, aucune blockchain)');
  run('serveur', '35', ['run', 'start', '-w', '@solarena/server'], { CHAIN_MODE: 'mock', PORT: String(SERVER_PORT) });
  run('site', '36', ['run', 'dev', '-w', '@solarena/app', '--', '--port', String(APP_PORT), '--strictPort'], {
    VITE_SERVER_URL: process.env.VITE_SERVER_URL || `ws://localhost:${SERVER_PORT}`,
  });
}

const port = Number(serverEnv.PORT || SERVER_PORT);
const patience = real ? 3600 : 90;
const hint = () => console.log('  … en attente du serveur de jeux (il attend peut-être des AVAX pour déployer le coffre : voir ci-dessus)');
const [serverOk, appOk] = await Promise.all([waitFor(`http://localhost:${port}/health`, patience, real ? hint : undefined), waitFor(`http://localhost:${APP_PORT}/`, 90)]);
if (!serverOk || !appOk) {
  console.error(`Le ${!serverOk ? 'serveur de jeux' : 'site'} ne démarre pas. Regarde les messages ci-dessus.`);
  stop(1);
} else {
  const url = `http://localhost:${APP_PORT}`;
  if (!real && process.env.BOTS !== '0') run('bots', '33', ['run', 'bots', '-w', '@solarena/server'], { PORT: String(SERVER_PORT) });
  if (real) {
    const h = await (await fetch(`http://localhost:${port}/health`)).json();
    console.log(`\n  Coffre (smart contract) : ${h.vault}`);
  }
  console.log(`\n  SolArena est prêt : ${url}\n  (Ctrl+C ou fermer cette fenêtre pour tout arrêter)\n`);
  openBrowser(url);
}
