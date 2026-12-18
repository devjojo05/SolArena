import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';

function current(): string[] {
  const h = window.location.hash.replace(/^#\/?/, '').split('?')[0] ?? '';
  return h.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
}

export function useRoute(): string[] {
  const [route, setRoute] = useState(current);
  useEffect(() => {
    const on = () => {
      setRoute(current());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function navigate(path: string): void {
  const target = '#' + (path.startsWith('/') ? path : '/' + path);
  if (window.location.hash !== target) window.location.hash = target;
}

export function hrefOf(path: string): string {
  return '#' + (path.startsWith('/') ? path : '/' + path);
}

export function absoluteLink(path: string): string {
  const { origin, pathname, search } = window.location;
  return origin + pathname + search + hrefOf(path);
}

export function Link(props: { to: string; className?: string; children: ReactNode; onClick?: (e: MouseEvent) => void }) {
  return (
    <a href={hrefOf(props.to)} className={props.className} onClick={props.onClick}>
      {props.children}
    </a>
  );
}
