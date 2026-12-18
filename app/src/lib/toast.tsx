import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export type ToastKind = 'info' | 'ok' | 'error';
interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
  link?: { href: string; label: string };
}

type Push = (kind: ToastKind, text: string, link?: { href: string; label: string }) => void;
const Ctx = createContext<Push>(() => {});

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const remove = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback<Push>(
    (kind, text, link) => {
      const id = nextId++;
      setToasts((t) => [...t.filter((x) => x.text !== text).slice(-4), { id, kind, text, link }]);
      setTimeout(() => remove(id), kind === 'error' ? 7000 : 4500);
    },
    [remove],
  );
  const value = useMemo(() => push, [push]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`} onClick={() => remove(t.id)}>
            <span>{t.text}</span>
            {t.link && (
              <a href={t.link.href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                {t.link.label}
              </a>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
