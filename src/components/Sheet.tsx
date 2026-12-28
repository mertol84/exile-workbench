import { useEffect, useMemo, useState } from 'preact/hooks';
import '../styles/character.css';
import { buildFile } from '../lib/buildFile';
import type { SavedBuild, SavedCharacter } from '../lib/character';
import type { PobHands, PobResult, PobRow } from '../lib/pobTypes';
import { calcSkill, readSidebar, weaponSet } from '../lib/pobEngine';
import { save, useSaved } from '../lib/store';
import type { TreeData } from '../lib/tree';
import { url } from '../lib/url';
import { useJson } from '../lib/useJson';
import { usePobBuild } from '../lib/usePobBuild';
import { ROMAN, type WeaponSet } from '../lib/weaponSets';
import { Calcs, Config } from './PobPanels';
import { NeedCharacter } from './Shared';

const roman = (n: number) => ROMAN[n as WeaponSet];

export default function Sheet() {
  const { data, error } = useJson<TreeData>('/data/tree.json'), me = useSaved<SavedCharacter>('character'), saved = useSaved<SavedBuild>('build');
  // Without a code, the planner's passives and skills are worked out with the gear that was kept.
  const own = useMemo(() => (me === undefined || saved === undefined ? undefined : !saved?.b ? '' : data ? buildFile(data, saved, me) ?? '' : undefined), [data, me, saved]);
  const { code, pob, engine, plan, setPlan } = usePobBuild(own);
  const [skill, setSkill] = useState(''), [out, setOut] = useState<PobResult | null>(null), [failed, setFailed] = useState(''), [stamp, setStamp] = useState(0), [busy, setBusy] = useState(false);
  /** The weapon set last chosen here, kept as text. `picked` stands in when this browser keeps nothing. */
  const kept = useSaved<string>('sheet-set'), [picked, setPicked] = useState<string | null>(null);
  /** Null is the set the build has in hand, which also counts when the build lacks the chosen one. */
  const hand = Number(picked ?? kept) || null, [hands, setHands] = useState<PobHands | null>(null);
  const groups = engine.state?.groups ?? [], names = [...new Set(groups.flatMap((g) => g.gems.filter((x) => !x.s).map((x) => x.n)))];
  const main = (groups.find((g) => g.main) ?? groups[0])?.gems.find((x) => !x.s)?.n ?? '', shown = names.includes(skill) ? skill : main;
  useEffect(() => {
    if (!engine.n || kept === undefined) return;
    let live = true;
    setBusy(true);
    (async () => {
      await weaponSet(hand);
      const r = await (shown ? calcSkill(shown, null, null) : readSidebar());
      return [r, await weaponSet()] as const;
    })().then(([r, h]) => { if (live) { setOut(r); setHands(h); setFailed(''); setBusy(false); setStamp((n) => n + 1); } }, (e) => { if (live) { setFailed(e.message); setBusy(false); } });
    return () => { live = false; };
  }, [engine.n, shown, hand, kept === undefined]);

  if (error) return <p class="error" role="alert">{error}</p>;
  if (me === undefined || saved === undefined || code === undefined) return <p class="muted">Loading your character…</p>;
  if (!code && !saved?.b) return <NeedCharacter>Connect your character, or start a build in the planner, to work out its Life, defences, resistances and damage.</NeedCharacter>;
  if (pob.state === 'failed') return <p class="error" role="alert">{pob.text}</p>;
  if (engine.error) return <p class="error" role="alert">Your character could not be read ({engine.error.split('\n')[0]}). <a href={url('/character')}>Connect it again</a>.</p>;
  const st = engine.state, who = st && [st.ascendancy && st.ascendancy !== 'None' ? st.ascendancy : st.class, `level ${st.level}`].filter(Boolean).join(', ');
  // The sidebar's blank lines split it into blocks: damage first, then attributes, pools, defences and resistances.
  const blocks: PobRow[][] = [[]];
  for (const r of out?.rows ?? []) if (r.gap) blocks.push([]); else blocks[blocks.length - 1].push(r);
  return (
    <div class="stack" style="gap:1.75rem" aria-busy={busy}>
      {!st || !out ? (failed ? null : <p class="muted" role="status">{pob.state === 'ready' ? 'Working out your character…' : pob.text}</p>) : <>
        <div class="row" style="align-items:end">
          <p style="margin:0"><strong>{who}</strong></p>
          {names.length > 0 && <label class="field" style="flex:0 1 18rem">Main skill<select value={shown} onChange={(e) => setSkill(e.currentTarget.value)}>{names.map((n) => <option key={n}>{n}</option>)}</select></label>}
          {hands && <div class="stack" style="gap:.35rem"><span id="hand" class="small muted">Weapon set in hand</span><div class="group" role="group" aria-labelledby="hand">{hands.sets.map((s, i) => <button key={i} type="button" aria-pressed={hands.active === i + 1} title={s.held.join(', ') || 'No weapon'} onClick={() => setPicked(save('sheet-set', String(i + 1)) ? null : String(i + 1))}>Set {ROMAN[(i + 1) as WeaponSet]}</button>)}</div></div>}
        </div>
        {hands && <p class="small" role="status" style="margin:0">{hands.used === hands.active || !shown ? `Holding ${hands.sets[hands.active - 1].held.join(' and ') || 'no weapon'}, with the passives of set ${roman(hands.active)}.`
          : `${shown} cannot be used with set ${roman(hands.active)}, so it and your character are shown with set ${roman(hands.used)}. Skills not kept to one set are used with set ${roman(hands.active)}.`}</p>}
        <p class="small muted">{code ? 'Worked out from your connected character as it is in your Path of Building code. Changes made in the planner since then are not included.'
          : me ? <>Worked out from your planner build and the gear kept from your character. <a href={url('/character')}>Connect it again</a> to include its settings, runes and campaign rewards.</> : 'Worked out from the passives and skills in your planner, with nothing equipped. The level is estimated from the number of passives.'}</p>
      </>}
      {failed && <p class="error" role="alert">This could not be worked out: {failed}</p>}
      {out && <>
        <div class={`sheet-blocks${busy ? ' stale' : ''}`}>{blocks.filter((b) => b.some((r) => r.key)).map((b, i) => <table key={i} class="gm-stats"><tbody>{b.map((r) => r.head ? <tr key={`head-${r.head}`} class="gm-part"><th scope="colgroup" colSpan={2}>{r.head}</th></tr>
          : <tr key={r.key}><th scope="row" style={r.color ? `color:#${r.color}` : undefined}>{r.label}</th><td class={`num${r.warn ? ' gm-down' : ''}`}>{r.text}</td></tr>)}</tbody></table>)}</div>
        {out.warnings.length > 0 && <ul class="gm-warn small">{out.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        <div class="stack"><Config stamp={stamp} plan={plan} set={setPlan} />{shown && <Calcs stamp={stamp} />}</div>
        <p class="small muted">These are Path of Building's calculations. The campaign resistance penalty, charges, enemy and other conditions are under Configuration, and changes there also apply in the gem finder.</p>
      </>}
    </div>
  );
}
