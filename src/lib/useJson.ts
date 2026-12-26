import { url as full } from './url';
import { useEffect, useState } from 'preact/hooks';
/** Loads a JSON file. Passing null waits. */
export function useJson<T>(url: string | null) {
  const [state, set] = useState<{ url?: string; data?: T; error?: string }>({});
  useEffect(() => {
    if (!url) return;
    let live = true;
    fetch(full(url)).then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((data) => live && set({ url, data }), () => live && set({ url, error: 'The data did not load. Check your connection and reload the page.' }));
    return () => { live = false; };
  }, [url]);
  return state.url === url ? state : {};
}
