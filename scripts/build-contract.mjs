import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';
import { keccak256 } from 'viem';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = 'contracts/Arena.sol';
const source = readFileSync(join(root, SOURCE), 'utf8');

const input = {
  language: 'Solidity',
  sources: { [SOURCE]: { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'shanghai',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
  },
};

const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (out.errors ?? []).filter((e) => e.severity === 'error');
for (const e of out.errors ?? []) if (e.errorCode !== '1878') console.error(e.formattedMessage);
if (errors.length) process.exit(1);

const c = out.contracts[SOURCE].Arena;
const bytecode = `0x${c.evm.bytecode.object}`;
const runtime = `0x${c.evm.deployedBytecode.object}`;
const treasury = /address public constant TREASURY = (0x[0-9a-fA-F]{40});/.exec(source)?.[1];
if (!treasury) throw new Error('TREASURY introuvable dans Arena.sol');

const ts = `export const ARENA_SOLC_VERSION = '${solc.version()}';
export const ARENA_TREASURY = '${treasury}' as const;
export const ARENA_ABI = ${JSON.stringify(c.abi, null, 2)} as const;
export const ARENA_BYTECODE = '${bytecode}' as const;
export const ARENA_RUNTIME_HASH = '${keccak256(runtime)}' as const;
`;
const target = join(root, 'packages/sdk/src/evm/artifact.ts');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, ts);

const verify = join(root, 'contracts/verify/Arena.standard-input.json');
mkdirSync(dirname(verify), { recursive: true });
const verifyInput = { ...input, settings: { ...input.settings, outputSelection: { '*': { '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'metadata'] } } } };
writeFileSync(verify, JSON.stringify(verifyInput, null, 2) + '\n');

console.log(`Arena compilé (solc ${solc.version()}) : ${(runtime.length - 2) / 2} octets déployés, empreinte ${keccak256(runtime)}`);
console.log(`Trésorerie écrite en dur : ${treasury}`);
