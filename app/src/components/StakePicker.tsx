import { useState } from 'react';

export function StakePicker({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  const [custom, setCustom] = useState(!options.includes(value));
  return (
    <div className="stake">
      <div className="chips">
        {options.map((s) => (
          <button
            key={s}
            type="button"
            className={!custom && value === s ? 'chip active' : 'chip'}
            onClick={() => {
              setCustom(false);
              onChange(s);
            }}
          >
            {s.replace('.', ',')}
          </button>
        ))}
        <button type="button" className={custom ? 'chip active' : 'chip'} onClick={() => setCustom(true)}>
          Autre
        </button>
      </div>
      {custom && (
        <div className="row">
          <input className="input" inputMode="decimal" autoFocus value={value} onChange={(e) => onChange(e.target.value)} aria-label="Mise en AVAX" />
          <span className="unit">AVAX</span>
        </div>
      )}
    </div>
  );
}
