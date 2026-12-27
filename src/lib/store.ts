import { useEffect, useRef, useState } from 'preact/hooks';
/** Writes to this browser and tells the rest of the page. False when storage is blocked. */
export function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { return false; }
  dispatchEvent(new CustomEvent('saved', { detail: key }));
  return true;
}
/** Runs `read` when another tab changes what is kept under the key, and when Back shows a page that was asleep and heard nothing. */
function follow(key: string, read: () => void) {
  const heard = (e: StorageEvent) => { if (e.key === key || e.key === null) read(); }, woke = (e: PageTransitionEvent) => { if (e.persisted) read(); };
  addEventListener('storage', heard); addEventListener('pageshow', woke);
  return () => { removeEventListener('storage', heard); removeEventListener('pageshow', woke); };
}
/** Reads something another tool keeps, and follows changes to it. Undefined until loaded. */
export function useSaved<T>(key: string) {
  const [value, set] = useState<T | null | undefined>(undefined);
  useEffect(() => {
    const read = () => { try { set(JSON.parse(localStorage.getItem(key) ?? 'null')); } catch { set(null); } };
    const heard = (e: Event) => { if ((e as CustomEvent).detail === key) read(); };
    read();
    addEventListener('saved', heard); const stop = follow(key, read);
    return () => { removeEventListener('saved', heard); stop(); };
  }, []);
  return value;
}
/** State kept in this browser. Loads after first render so the static page matches, and follows changes made in other tabs.
    `outside` counts those changes, for a page that keeps more state made from the value. */
export function useStored<T>(key: string, initial: T) {
  const [value, set] = useState(initial);
  const [ready, setReady] = useState(false), [outside, setOutside] = useState(0);
  /** The text last read or written here, so a value from another tab is not written straight back. */
  const kept = useRef<string | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        const raw = localStorage.getItem(key);
        if (raw === kept.current) return false;
        const next = raw ? JSON.parse(raw) : initial;
        kept.current = raw; set(next); return true;
      } catch { return false; /* storage blocked or damaged: keep what is here */ }
    };
    read(); setReady(true);
    return follow(key, () => { if (read()) setOutside((n) => n + 1); });
  }, []);
  useEffect(() => {
    if (!ready) return;
    const raw = JSON.stringify(value);
    if (raw !== kept.current && save(key, value)) kept.current = raw;
  }, [value, ready]);
  return [value, set, ready, outside] as const;
}
export const copy = (text: string) => navigator.clipboard.writeText(text).then(() => true, () => false);
