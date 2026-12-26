import { useEffect, useRef, useState } from 'preact/hooks';
import steps from '../data/campaign.json';
import { useStored } from '../lib/store';
import '../styles/progress.css';

type Step = { id: string; act: number; zone: string; task: string; reward: string; choices?: string[]; unsure?: string };
type Character = { name: string; done: Record<string, true>; choice: Record<string, number> };
const LIST = steps as Step[], ACTS = [1, 2, 3, 4, 5, 6], blank = (name: string): Character => ({ name, done: {}, choice: {} });
const ofAct = (act: number) => LIST.filter((s) => s.act === act);
/** What the bonus gives. A choice is named after the option picked, once there is one. */
const rewardOf = (s: Step, picked?: number) => (s.reward !== 'One choice' ? s.reward : s.choices![picked ?? -1] ?? `Choose 1 of ${s.choices!.length} bonuses`);

export default function Campaign() {
  const [all, setAll, ready] = useStored<Character[]>('campaign', [blank('My character')]);
  const [at, setAt] = useState(0), [hide, setHide] = useState(false), [naming, setNaming] = useState(false);
  const [last, setLast] = useState<{ step: Step; on: boolean } | null>(null);
  const name = useRef<HTMLInputElement>(null), rename = useRef<HTMLButtonElement>(null), focus = useRef('');
  useEffect(() => { if (naming) name.current?.select(); }, [naming]);
  // In the shorter list a ticked bonus disappears, so the keyboard moves on to the one after it.
  useEffect(() => { if (focus.current) document.getElementById(focus.current)?.focus(); focus.current = ''; });
  useEffect(() => { if (!last) return; const t = setTimeout(() => setLast(null), 10_000); return () => clearTimeout(t); }, [last]);
  const i = Math.min(at, all.length - 1), me = all[i];
  const edit = (c: Partial<Character>) => setAll(all.map((x, n) => (n === i ? { ...x, ...c } : x)));
  const toggle = (s: Step) => {
    const { [s.id]: was, ...rest } = me.done;
    edit({ done: was ? rest : { ...me.done, [s.id]: true } });
    return { step: s, on: !was };
  };
  const tick = (s: Step) => {
    if (hide) { const open = LIST.filter((x) => !me.done[x.id]), n = open.indexOf(s); focus.current = (open[n + 1] ?? open[n - 1])?.id ?? ''; }
    const change = toggle(s); setLast(hide ? change : null);
  };
  const go = (n: number) => { setAt(n); setLast(null); setNaming(false); };
  if (!ready) return <p class="muted">Loading your characters…</p>;
  const done = LIST.filter((s) => me.done[s.id]).length, next = LIST.find((s) => !me.done[s.id]);
  const choices = (s: Step, where: string) => s.choices && <fieldset class="pr-choices"><legend>Choose one</legend>{s.choices.map((c, n) => (
    <label key={c}><input type="radio" name={`${where}-${s.id}`} checked={me.choice[s.id] === n} onChange={() => edit({ choice: { ...me.choice, [s.id]: n } })} /><span>{c}</span></label>))}</fieldset>;
  return (
    <div class="pr-camp">
      <aside class="panel pr-sheet" aria-label="Character and progress">
        <div class="pr-who">
          <label><span class="sr">Character</span><select class="title" value={i} onChange={(e) => go(Number(e.currentTarget.value))}>{all.map((c, n) => <option key={n} value={n}>{c.name || 'Unnamed'}</option>)}</select></label>
          {naming && <form class="row" onSubmit={(e) => { e.preventDefault(); setNaming(false); rename.current?.focus(); }}><label class="field" style="flex:1 1 9rem">Name<input ref={name} value={me.name} maxLength={40} onInput={(e) => edit({ name: e.currentTarget.value })} /></label><button>Done</button></form>}
          <div class="pr-links">
            <button ref={rename} class="plain" aria-expanded={naming} onClick={() => setNaming(!naming)}>Rename</button>
            <button class="plain" onClick={() => { setAll([...all, blank(`Character ${all.length + 1}`)]); go(all.length); setNaming(true); }}>Add character</button>
            {all.length > 1 && <button class="plain" onClick={() => { if (confirm(`Remove ${me.name || 'this character'} and its progress?`)) { setAll(all.filter((_, n) => n !== i)); go(0); } }}>Remove</button>}</div>
        </div>
        <p class="pr-count"><strong>{done}</strong> of {LIST.length} bonuses collected</p>
        <nav aria-label="Acts"><ul class="pr-acts">{ACTS.map((act) => { const rows = ofAct(act), n = rows.filter((s) => me.done[s.id]).length; return (
          <li key={act}><a href={`#act-${act}`}><span>Act {act}</span><span class="muted">{n} of {rows.length}</span>
            <span class="pr-pips" aria-hidden="true">{rows.map((s) => <span key={s.id} class={me.done[s.id] ? 'on' : undefined} />)}</span></a></li>); })}</ul></nav>
      </aside>
      <div class="pr-main">
        <section class="pr-board pr-next" aria-labelledby="next">
          <div role="status"><h2 id="next" class="pr-label">{next ? `Next bonus, Act ${next.act}` : 'Campaign finished'}</h2>
            {next ? <><p class="pr-reward">{rewardOf(next, me.choice[next.id])}</p><p>{next.task}</p><p class="muted">{next.zone}</p>{next.unsure && <p class="small"><strong>Unconfirmed.</strong> {next.unsure}</p>}</>
              : <p class="pr-reward">Every permanent bonus is collected</p>}</div>
          {next && choices(next, 'next')}
          {next && <button class="main" onClick={() => setLast(toggle(next))}>Mark as collected</button>}
        </section>
        <div class="group" role="group" aria-label="Bonuses shown"><button aria-pressed={!hide} onClick={() => setHide(false)}>All bonuses</button><button aria-pressed={hide} onClick={() => setHide(true)}>Still to collect ({LIST.length - done})</button></div>
        <p class="small muted">Skulls, books, potions and vials only count once you right-click them. Progress is kept in this browser.</p>
        {ACTS.map((act) => { const rows = ofAct(act), left = rows.filter((s) => !me.done[s.id]); return (
          <section key={act} id={`act-${act}`} class="pr-act" aria-labelledby={`act-${act}-name`}>
            <h2 id={`act-${act}-name`}>Act {act}</h2>
            <ul class="bare">{(hide ? left : rows).map((s) => (
              <li key={s.id} class={me.done[s.id] ? 'pr-step done' : 'pr-step'}>
                <label><input id={s.id} type="checkbox" checked={!!me.done[s.id]} onChange={() => tick(s)} />
                  <span><strong>{rewardOf(s, me.choice[s.id])}</strong><span>{s.task}</span>{s.unsure && <span class="pr-unsure"><b>Unconfirmed.</b> {s.unsure}</span>}</span><span class="muted">{s.zone}</span></label>
                {choices(s, 'list')}</li>))}
              {!left.length && hide && <li class="muted pr-all">All {rows.length} collected.</li>}</ul>
          </section>); })}
        {/* When the bonus leaves the screen as it is ticked, this says so and offers a way back for ten seconds. */}
        <div class="pr-toast" role="status">{last && <p><span>{last.on ? 'Collected' : 'Not collected'}: {rewardOf(last.step, me.choice[last.step.id])}</span> <button class="plain" onClick={() => { const { [last.step.id]: _, ...rest } = me.done; edit({ done: last.on ? rest : { ...me.done, [last.step.id]: true } }); setLast(null); }}>Undo</button></p>}</div>
      </div>
    </div>
  );
}
