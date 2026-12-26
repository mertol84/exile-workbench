export const EXALTED = 'Metadata/Items/Currency/CurrencyAddModToRare';
export const DIVINE = 'Metadata/Items/Currency/CurrencyModValues';
export const CHAOS = 'Metadata/Items/Currency/CurrencyRerollRare';

/** @returns {Record<string, Record<string, [number, number]>>} */
// Average traded price in Exalted Orbs, as league > item > [price, traded value]
export function summarise(markets, minMarkets = 20) {
  const leagues = {};
  for (const m of markets) (leagues[m.league] ??= []).push(m);
  const out = {};
  for (const [league, list] of Object.entries(leagues)) {
    if (list.length < minMarkets) continue;
    const rates = { [EXALTED]: 1 };
    for (const ref of [DIVINE, CHAOS]) {
      const m = list.find((x) => x.market_pair.includes(ref) && x.market_pair.includes(EXALTED));
      const v = m?.volume_traded;
      if (v?.[ref] && v[EXALTED]) rates[ref] = v[EXALTED] / v[ref];
    }
    const best = {}, items = { [EXALTED]: [1, 0] };
    for (const m of list) {
      const [a, b] = m.market_pair;
      for (const [item, ref] of [[a, b], [b, a]]) {
        const vi = m.volume_traded[item], vr = m.volume_traded[ref];
        if (item === EXALTED || !rates[ref] || !vi || !vr) continue;
        if (rates[item] && ref !== EXALTED) continue; // core orbs are priced straight against Exalted
        const value = vr * rates[ref];
        const cur = (items[item] ??= [0, 0]);
        cur[1] += value;
        if (value > (best[item] ?? 0)) { best[item] = value; cur[0] = Number((value / vi).toPrecision(4)); }
      }
    }
    for (const it of Object.values(items)) it[1] = Math.round(it[1]);
    out[league] = items;
  }
  return out;
}
