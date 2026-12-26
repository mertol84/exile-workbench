import { useEffect, useState } from 'preact/hooks';
/** Writes to this browser and tells the rest of the page. False when storage is blocked. */
export function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { return false; }
  dispatchEvent(new CustomEvent('saved', { detail: key }));
  return true;
}
/** Reads something another tool keeps, and follows changes to it. Undefined until loaded. */
export function useSaved<T>(key: string) {
  const [value, set] = useState<T | null | undefined>(undefined);
  useEffect(() => {
    const read = () => { try { set(JSON.parse(localStorage.getItem(key) ?? 'null')); } catch { set(null); } };
    const heard = (e: Event) => { if ((e as CustomEvent).detail === key || (e as StorageEvent).key === key) read(); };
    read();
    addEventListener('saved', heard); addEventListener('storage', heard);
    return () => { removeEventListener('saved', heard); removeEventListener('storage', heard); };
  }, []);
  return value;
}
/** State kept in this browser. Loads after first render so the static page matches. */
export function useStored<T>(key: string, initial: T) {
  const [value, set] = useState(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try { const raw = localStorage.getItem(key); if (raw) set(JSON.parse(raw)); } catch { /* storage blocked or damaged: start fresh */ }
    setReady(true);
  }, []);
  useEffect(() => { if (ready) save(key, value); }, [value, ready]);
  return [value, set, ready] as const;
}
export const copy = (text: string) => navigator.clipboard.writeText(text).then(() => true, () => false);
