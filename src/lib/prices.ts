import { useMemo } from 'preact/hooks';
import { useJson } from './useJson';
import { useStored } from './store';

export interface PriceIndex { updated: number; hours: number[]; leagues: { name: string; file: string }[] }
export interface League { divine: number | null; chaos: number | null; items: { n: string; c: string; p: number; v: number; h: (number | null)[] }[] }
export const show = (n: number) => n.toLocaleString('en', Math.abs(n) >= 100 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 });

/** Current prices for the league chosen on any page. Leagues are remembered by name because file numbers change. */
export function usePrices() {
  const index = useJson<PriceIndex>('/data/prices/index.json');
  const [saved, setLeague, ready] = useStored('league', '');
  const chosen = index.data && ready ? index.data.leagues.find((l) => l.name === saved) ?? index.data.leagues[0] : undefined;
  const { data, error } = useJson<League>(chosen ? `/data/prices/${chosen.file}` : null);
  const prices = useMemo(() => new Map(data?.items.map((i) => [i.n, i.p])), [data]);
  /** Divine Orbs for large amounts, Exalted Orbs otherwise. */
  const money = (ex: number) => (data?.divine && Math.abs(ex) >= data.divine ? `${show(ex / data.divine)} Divine` : `${show(ex)} Exalted`);
  return { index: index.data, data, prices, money, league: chosen?.name ?? '', setLeague, error: index.error ?? error };
}
export type Prices = ReturnType<typeof usePrices>;
