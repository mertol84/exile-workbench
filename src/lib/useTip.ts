import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

/**
 * A card that opens beside whatever is pointed at or reached with the keyboard. Put `root` on a positioned box that
 * holds everything, `tip` on the card, and `on(thing)` on each element that opens it. Escape closes the card.
 */
export function useTip<T>() {
  const [over, setOver] = useState<{ it: T; el: HTMLElement } | null>(null);
  const root = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null);
  // The card goes to the right of its opener, or to the left when there is no room, and stays inside the window.
  const place = () => {
    const el = tip.current, box = root.current;
    if (!over || !el || !box) return;
    const from = over.el.getBoundingClientRect(), home = box.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, gap = 12, edge = 8;
    const wide = document.documentElement.clientWidth;
    const left = from.right + gap + w <= wide - edge ? from.right + gap : from.left - gap - w >= edge ? from.left - gap - w : Math.max(edge, Math.min(wide - edge - w, from.left));
    const beside = left >= from.right || left + w <= from.left;
    const top = beside ? Math.max(edge, Math.min(innerHeight - edge - h, from.top)) : from.bottom + gap;
    el.style.left = `${left - home.left}px`; el.style.top = `${top - home.top}px`; el.style.visibility = 'visible';
  };
  // Placed after every render, and again whenever a picture or late data changes the card's size.
  useLayoutEffect(() => {
    place();
    if (!tip.current) return;
    const watch = new ResizeObserver(place);
    watch.observe(tip.current);
    return () => watch.disconnect();
  });
  useEffect(() => {
    if (!over) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOver(null); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [over]);
  // A tap also focuses and "enters" the element, so only a mouse or the keyboard opens the card.
  const on = (it: T) => ({
    onPointerEnter: (e: PointerEvent) => { if (e.pointerType === 'mouse') setOver({ it, el: e.currentTarget as HTMLElement }); }, onPointerLeave: () => setOver(null),
    onFocus: (e: FocusEvent) => { const el = e.currentTarget as HTMLElement; if (el.matches(':focus-visible')) setOver({ it, el }); }, onBlur: () => setOver(null),
  });
  /** Opens or closes the card from a click, for touch screens. */
  const toggle = (it: T, el: HTMLElement) => setOver((now) => (now?.el === el ? null : { it, el }));
  /** Opens the card for something reached without focusing it, and null closes it. */
  const show = (it: T | null, el?: HTMLElement | null) => setOver(it !== null && el ? { it, el } : null);
  return { over, root, tip, on, toggle, show };
}
