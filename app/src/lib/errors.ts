import { ARENA_ERROR_MESSAGES, arenaErrorFromText, arenaErrorOf } from '@solarena/sdk';

function collectText(e: unknown, depth = 0): string {
  if (depth > 3 || e == null) return '';
  if (typeof e === 'string') return e;
  if (typeof e !== 'object') return String(e);
  const o = e as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof o.shortMessage === 'string') parts.push(o.shortMessage);
  if (typeof o.message === 'string') parts.push(o.message);
  if (typeof o.details === 'string') parts.push(o.details);
  if (o.error) parts.push(collectText(o.error, depth + 1));
  if (o.cause) parts.push(collectText(o.cause, depth + 1));
  return parts.join('\n');
}

export function frenchError(e: unknown): string {
  const name = arenaErrorOf(e) ?? arenaErrorFromText(collectText(e));
  if (name) return ARENA_ERROR_MESSAGES[name] ?? name;
  const text = collectText(e);
  const code = (e as { code?: number } | null)?.code;
  if (code === 4001 || /User rejected|rejected the request|user denied|declined|denied/i.test(text)) return 'Opération refusée dans le wallet.';
  if (code === -32002 || /already pending/i.test(text)) return 'Une demande attend déjà dans ton wallet : ouvre-le pour la valider.';
  if (/insufficient funds|exceeds the balance|gas required exceeds/i.test(text)) return "Pas assez d'AVAX dans ton wallet (pense aussi aux frais de réseau).";
  if (/Failed to fetch|NetworkError|fetch failed|HTTP request failed|timed? ?out/i.test(text)) return 'Le réseau Avalanche ne répond pas. Réessaie dans un instant.';
  if (/WalletNotConnected|not connected/i.test(text)) return "Connecte d'abord ton wallet.";
  return text.split('\n')[0]?.slice(0, 200) || 'Erreur inconnue.';
}
