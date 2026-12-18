import type { DuelRole } from '@solarena/sdk';
import { useEffect, useState } from 'react';

export function CoinFlip({ first, role }: { first: DuelRole; role: DuelRole | null }) {
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLanded(true), 1900);
    return () => clearTimeout(t);
  }, []);
  const side = first === 'creator' ? 'Pile' : 'Face';
  const mine = role === 'creator' ? 'Pile' : role === 'opponent' ? 'Face' : null;
  const result = role ? (first === role ? 'tu commences !' : 'ton adversaire commence.') : first === 'creator' ? 'le créateur commence.' : 'l’adversaire commence.';
  return (
    <div className="coin-stage" role="status">
      <div className={`coin3d ${first === 'creator' ? 'pile' : 'face'}`}>
        <span className="coin-face pile">Pile</span>
        <span className="coin-face face">Face</span>
      </div>
      <p className="coin-text">
        {landed ? (
          <b>
            {side} : {result}
          </b>
        ) : (
          <>
            Pile ou face pour savoir qui commence…
            {mine && (
              <>
                <br />
                <span className="muted small">Tu as « {mine} »</span>
              </>
            )}
          </>
        )}
      </p>
    </div>
  );
}
