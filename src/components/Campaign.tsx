import { useState } from 'preact/hooks';
import steps from '../data/campaign.json';
import { useStored } from '../lib/store';

type Step = { id: string; act: number; zone: string; task: string; reward: string; choices?: string[]; unsure?: string };
type Character = { name: string; done: Record<string, true>; choice: Record<string, number> };
const LIST = steps as Step[], blank = (name: string): Character => ({ name, done: {}, choice: {} });
export default function Campaign() {
  const [all, setAll, ready] = useStored<Character[]>('campaign', [blank('My character')]);
  const [at, setAt] = useState(0), [hide, setHide] = useState(false);
  const i = Math.min(at, all.length - 1), me = all[i];
  const edit = (c: Partial<Character>) => setAll(all.map((x, n) => (n === i ? { ...x, ...c } : x)));
  const toggle = (id: string) => { const { [id]: was, ...rest } = me.done; edit({ done: was ? rest : { ...me.done, [id]: true } }); };
  const done = LIST.filter((s) => me.done[s.id]).length;
  if (!ready) return <p class="muted">Loading your characters…</p>;
  return (
    <div class="split">
      <div class="stack" style="gap:2.5rem">{[1, 2, 3, 4, 5, 6].map((act) => {
        const rows = LIST.filter((s) => s.act === act && !(hide && me.done[s.id]));
        return rows.length > 0 && <section key={act}><h2>Act {act}</h2>{rows.map((s) => (
          <div key={s.id} class={me.done[s.id] ? 'check done' : 'check'}>
            <input id={s.id} type="checkbox" checked={!!me.done[s.id]} onChange={() => toggle(s.id)} />
            <div><label for={s.id}><strong>{s.reward}</strong><br />{s.task} <span class="muted">({s.zone})</span></label>
              {s.unsure && <p class="small error">Unconfirmed. {s.unsure}</p>}
              {s.choices && <div class="stack small" style="gap:.3rem;margin-top:.4rem">{s.choices.map((c, n) => <label key={c}><input type="radio" name={`${s.id}-choice`} checked={me.choice[s.id] === n} onChange={() => edit({ choice: { ...me.choice, [s.id]: n } })} /> {c}</label>)}</div>}</div>
          </div>))}</section>; })}
        {hide && done === LIST.length && <p>Every permanent bonus is collected.</p>}</div>
      <aside class="panel stack sticky">
        <label class="field">Character<select value={i} onChange={(e) => setAt(Number(e.currentTarget.value))}>{all.map((c, n) => <option key={n} value={n}>{c.name || 'Unnamed'}</option>)}</select></label>
        <label class="field">Name<input value={me.name} maxLength={40} onInput={(e) => edit({ name: e.currentTarget.value })} /></label>
        <div class="row"><button onClick={() => { setAll([...all, blank(`Character ${all.length + 1}`)]); setAt(all.length); }}>Add character</button>
          {all.length > 1 && <button onClick={() => { if (confirm(`Remove ${me.name || 'this character'} and its progress?`)) { setAll(all.filter((_, n) => n !== i)); setAt(0); } }}>Remove</button>}</div>
        <div><progress max={LIST.length} value={done} aria-label="Bonuses collected" /><p class="small">{done} of {LIST.length} collected</p></div>
        <label><input type="checkbox" checked={hide} onChange={() => setHide(!hide)} /> Hide collected</label>
        <p class="small muted">Skulls, books, potions and vials only count once you right-click them. Progress is kept in this browser.</p>
      </aside>
    </div>
  );
}
