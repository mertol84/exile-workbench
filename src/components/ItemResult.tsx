import type { Checked, Found } from '../lib/check';
import type { Item } from '../lib/item';
import { capFor, listed, openSlots, optionsFor, rate, verdict, type Affix } from '../lib/verdict';

const AFFIXES = ['prefix', 'suffix'] as const;
const plural = (n: number, affix: Affix) => `${n}\u00a0open ${affix}${n > 1 ? 'es' : ''}`;
const sentence = (parts: unknown[]) => { const s = parts.filter(Boolean).join(', '); return s.charAt(0).toUpperCase() + s.slice(1); };

/** What the check found. `brief` is the home page version. */
export default function ItemResult({ item, checked, found, brief }: { item?: Item; checked: Checked[]; found: Found; brief: boolean }) {
  const known = found && typeof found === 'object' ? found : null;
  const rows = checked.map((c) => ({ ...c, r: rate(c, known) })), sum = verdict(rows.map((x) => x.r));
  const unique = item?.rarity === 'unique' || item?.rarity === 'relic', tiered = item?.rarity === 'rare' || item?.rarity === 'magic';
  const cap = item?.advanced ? capFor(item, known) : null, free = item ? openSlots(item, checked, known) : null;
  const open = free ? AFFIXES.filter((a) => free[a]) : [], unrated = rows.filter((x) => x.m.affix !== 'other' && !x.r?.level).length;
  const at = item?.level ? ` at item level ${item.level}` : '';
  const Name = brief ? 'h3' : 'h2', Part = brief ? 'h4' : 'h3';
  const summary = () => {
    if (!item) return <p class="muted">A verdict on your item, its modifiers and its open slots appear here.</p>;
    if (unique) return <p>Modifiers on unique items have no tiers to compare.{item.advanced ? ' What varies is how high each one rolled.' : ' Copy the item with Ctrl+Alt+C to see how high each one rolled.'}</p>;
    if (!tiered) return <p>This item has no modifiers to compare.</p>;
    if (!checked.length) return <p class="error">This text has no modifier details. Copy the item again with Ctrl+Alt+C instead of Ctrl+C.</p>;
    if (found === 'failed') return <p class="error">The modifier data did not load. Check your connection and paste the item again.</p>;
    if (found === 'none') return <p class="notice">This base is not in the modifier data, so its modifiers cannot be judged and open slots cannot be shown.</p>;
    if (!found) return <p class="muted">Comparing tiers…</p>;
    return <>
      <p class={`judged ${sum?.level ?? ''}`}>{sum?.title ?? 'No verdict'}</p>
      <p>{[
        sum ? `${sum.counts}, compared with the best tiers ${item.level ? `item level ${item.level} allows` : 'in the game'}.` : 'None of these modifiers has tiers to compare.',
        sum && unrated > 0 && `${unrated} more cannot be compared.`,
        free && !item.locked && (open.length ? `${listed(open.map((a) => plural(free[a], a)))}.` : 'No open slots.'),
      ].filter(Boolean).join(' ')}</p></>;
  };
  const groups = [
    ...AFFIXES.map((affix) => ({ title: affix === 'prefix' ? 'Prefixes' : 'Suffixes', cap, rows: rows.filter((x) => x.m.affix === affix) })),
    { title: rows.some((x) => x.m.affix !== 'other') ? 'Other modifiers' : 'Modifiers', cap: null, rows: rows.filter((x) => x.m.affix === 'other') },
  ].filter((g) => g.rows.length);
  return (
    <div class={item ? `panel stack checked rarity-${item.rarity}` : 'stack'}>
      {item && <div class="stack" style="gap:.3rem"><Name class="name">{item.name}</Name><p class="muted">{sentence([item.base !== item.name && item.base, item.level && `item level ${item.level}`, item.locked && 'cannot be crafted further'])}</p></div>}
      {/* Only the summary is announced. Reading out every modifier would be too much. */}
      <div key="summary" class="stack" style="gap:.3rem" role="status">{summary()}</div>
      {item && <>
        {tiered && !item.advanced && checked.length > 0 && <p class="notice small">{rows.some((x) => x.r) && 'Tiers are estimated from the numbers. '}Copy the item with Ctrl+Alt+C for exact tiers{found !== 'none' && ' and open slots'}.</p>}
        {groups.map((g) => <section key={g.title}><Part>{g.title}{g.cap !== null && <span class="count">{g.rows.length} of {g.cap}</span>}</Part>
          <ul class="bare">{g.rows.map(({ m, hit, estimated, r }, i) => {
            const tier = m.tier ?? hit?.tier, kind = m.label.replace(/\s*(prefix|suffix)\s*/i, ' ').trim();
            // The game's own tier wins. When the data disagrees, its tier count would not fit either.
            const place = tier ? `${estimated ? 'about ' : ''}tier ${tier}${hit?.tier === tier ? ` of ${hit.of}${tier === 1 ? ', the best' : r?.at === 1 ? ', the lowest' : ''}` : ''}` : m.affix !== 'other' && known && 'no tier to compare';
            const facts = sentence([kind, place, m.roll !== null && `rolled ${m.roll}% of ${tier ? 'that tier' : 'its range'}`]);
            return <li key={i} class="modline">
              <div class="graded"><span style="white-space:pre-line">{m.lines.map((l) => l.replace(/\([^)]*\d[^)]*\)/g, '')).join('\n')}</span>{r?.level && <strong class={`grade ${r.level}`}>{r.level}</strong>}</div>
              {r?.level && <div class={`tiers ${r.level}`} aria-hidden="true">{Array.from({ length: r.of }, (_, n) => <span key={n} class={n < r.at ? 'on' : n < r.reach ? undefined : 'shut'} />)}</div>}
              {facts && <div class="small muted">{facts}</div>}
              {r?.best && <div class="small">Best{at}: {r.best.replace(/\n/g, ', ')}</div>}
              {r?.needs && <div class="small">Already the best tier{at}. The next needs item level {r.needs}.</div>}</li>; })}</ul></section>)}
        {free && known && <section class="stack" style="gap:.3rem"><Part>Open slots</Part>
          {item.locked ? <p>This item is corrupted or mirrored, so open slots cannot be filled.</p> : !open.length ? <p>Every prefix and suffix slot is taken.</p> : AFFIXES.map((affix) => {
            if (!free[affix]) return <p key={affix}>No open {affix}es.</p>;
            const kinds = optionsFor(affix, item, checked, known);
            return <details key={affix} class="slots"><summary>{plural(free[affix], affix)}, {kinds.reduce((n, k) => n + k.texts.length, 0)} possible modifiers</summary>
              <dl class="small">{kinds.map((k) => <div key={k.kind}><dt>{k.kind}</dt>{k.texts.map((t) => <dd key={t}>{t}</dd>)}</div>)}</dl></details>; })}
          {!item.locked && open.length > 0 && <p class="small muted">Lists show the highest tier the item level allows. Essence, desecrated and corrupted modifiers are not in them.</p>}</section>}
        {sum && <p class="small muted">Tier 1 is the best tier. Strong means the top third of the tiers this item level allows, weak the bottom third. Bars show one block per tier, dashed when the item level is too low. This is about tiers only, not price or whether the item suits your build.</p>}
      </>}
    </div>
  );
}
