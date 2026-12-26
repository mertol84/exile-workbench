import { useEffect, useState } from 'preact/hooks';
/** State kept in this browser. Loads after first render so the static page matches. */
export function useStored<T>(key: string, initial: T) {
  const [value, set] = useState(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try { const raw = localStorage.getItem(key); if (raw) set(JSON.parse(raw)); } catch { /* storage blocked or damaged: start fresh */ }
    setReady(true);
  }, []);
  useEffect(() => { if (ready) try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } }, [value, ready]);
  return [value, set, ready] as const;
}
export const copy = (text: string) => navigator.clipboard.writeText(text).then(() => true, () => false);
