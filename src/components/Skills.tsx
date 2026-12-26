import '../styles/character.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useJson } from '../lib/useJson';
import { useSaved } from '../lib/store';
import type { SavedBuild } from '../lib/character';
import { changing, changingFacts, facts, labelOf, levelsOf, listSkills, nearest, partName, qualityNote, tidy, type SkillFile, type SkillPart, type SkillRef } from '../lib/skillInfo';

const EXAMPLE = 'spark', USUAL = 20;
export default function Skills() {
  const { data, error } = useJson<SkillRef[]>('/data/skills.json'), build = useSaved<SavedBuild>('build');
  const [q, setQ] = useState(''), [pick, setPick] = useState(''), [level, setLevel] = useState(USUAL), card = useRef<HTMLElement>(null);
  const list = useMemo(() => listSkills(data ?? []), [data]);
  const mine = [...new Set(build?.skills.map((s) => s.n) ?? [])].flatMap((n) => list.find((s) => s.n === n) ?? []);
  const shown = pick || (build === undefined ? '' : mine[0]?.f ?? EXAMPLE), skill = list.find((s) => s.f === shown);
  const raw = useJson<SkillFile>(skill ? `/data/skills/${skill.f}.json` : null), file = useMemo(() => ({ ...raw, data: raw.data && tidy(raw.data) }), [raw]);
  // On a phone the details are below the list, so choosing a skill brings them into view.
  useEffect(() => {
    if (!pick) return;
    const top = card.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > innerHeight * .6) card.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [pick]);
  if (error) return <p class="error" role="alert">{error}</p>;
  if (!data) return <p class="muted">Loading skills…</p>;
  const rows = list.filter((s) => s.n.toLowerCase().includes(q.trim().toLowerCase()));
  const levels = [...new Set(file.data?.parts.flatMap(levelsOf) ?? [])].sort((a, b) => a - b), at = nearest(levels, level);
  return (
    <div class="gm-page">
      <section class="gm-find" aria-label="Find a skill">
        <label class="field">Skill name<input type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <p class="small muted" role="status">{rows.length} {rows.length === 1 ? 'skill' : 'skills'}</p>
        {rows.length ? <ul class="bare gm-list">{rows.map((s) => <li key={s.f}><button aria-pressed={shown === s.f} onClick={() => setPick(s.f)}><span>{s.n}</span><span class="small muted">{s.again ? 'Other version' : s.t === 'spirit' ? 'Spirit' : ''}</span></button></li>)}</ul> : <p>No skills match. Try a shorter name.</p>}
      </section>
      <div class="stack" style="gap:1.5rem">
        {mine.length > 0 && <div class="stack" style="gap:.4rem"><span class="small muted" id="sk-mine">Skills in your build</span><div class="chips" role="group" aria-labelledby="sk-mine">{mine.map((s) => <button key={s.f} aria-pressed={shown === s.f} onClick={() => setPick(s.f)}>{s.n}</button>)}</div></div>}
        {skill && <section class="panel gm-gem" ref={card} aria-labelledby="sk-name">
          <div class="stack" style="gap:.5rem"><h2 id="sk-name">{skill.n}</h2>
            <p class="muted">{skill.t === 'spirit' ? 'Spirit gem' : 'Skill'}{skill.again && ', another version with the same name'}{!pick && !mine.length && ', shown as an example'}</p></div>
          {file.error ? <p class="error" role="alert">{file.error}</p> : !file.data ? <p class="muted">Loading the skill…</p> : <>
            {levels.length > 1 ? <label class="field" style="justify-items:start">Gem level {at}<input type="range" min={levels[0]} max={levels[levels.length - 1]} value={at} onInput={(e) => setLevel(Number(e.currentTarget.value))} /></label>
              : <p>This skill only has numbers for level {at}.</p>}
            {file.data.parts.map((p, i) => <Part key={`${skill.f}-${i}`} p={p} level={at} title={file.data!.parts.length > 1 ? partName(p.n) || skill.n : ''} />)}
            <p class="small muted">Numbers are for the gem alone, without supports, passives or gear. Levels above {USUAL} usually need bonuses to gem levels.</p></>}
        </section>}
      </div>
      <p class="sr" role="status">{pick && file.data ? `Showing ${file.data.n}, level ${at}` : ''}</p>
    </div>
  );
}

/** One part of a skill, such as the projectile it fires or the command it adds: everything at one level, then what changes. */
function Part({ p, level, title }: { p: SkillPart; level: number; title: string }) {
  const [all, setAll] = useState(false), levels = levelsOf(p), at = nearest(levels, level), now = p.levels[at];
  const columns = useMemo(() => {
    const lines = changing(p);
    return [...changingFacts(p), ...lines.map((c) => ({ head: [lines.some((d) => d.set !== c.set) && labelOf(p.sets[c.set].label), c.head].filter(Boolean).join(': '), cells: c.cells }))];
  }, [p]);
  const sets = p.sets.map((s, i) => ({ label: labelOf(s.label), crit: s.crit, lines: [...(now.sets?.[i] ?? []), ...s.fixed] })).filter((s) => s.lines.length || s.crit);
  const quality = [...new Set(p.sets.flatMap((s) => s.quality))].filter(Boolean), info = facts(p, at), upper = levels.filter((lv) => lv > USUAL).length;
  const rows = all || upper === levels.length ? levels : levels.filter((lv) => lv <= USUAL || lv === at);
  return (
    <div class="stack">
      {title && <h3>{title}</h3>}
      {p.text && <p style="white-space:pre-line">{p.text}</p>}
      {info.length > 0 && <dl class="budget" style="grid-template-columns:repeat(auto-fit,minmax(9rem,1fr))">{info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {sets.map((s, i) => <div key={i} class="stack" style="gap:.3rem">
        {s.label && sets.length > 1 && <h4 style="margin:0;font-weight:600">{s.label}</h4>}
        <ul class="bare">{s.crit && <li>Critical hit chance {s.crit}%</li>}{s.lines.map((l, n) => <li key={n}>{l}</li>)}</ul></div>)}
      {!sets.length && !info.length && !p.text && <p class="muted">The game data has no numbers for this part.</p>}
      {quality.length > 0 && <div class="stack" style="gap:.3rem"><h4 style="margin:0;font-weight:600">At 20% quality</h4><ul class="bare">{quality.map((l) => <li key={l}>{l}{qualityNote(l) && <span class="small muted"> {qualityNote(l)}</span>}</li>)}</ul></div>}
      {columns.length > 0 ? <details><summary style="font:inherit">What changes with each level</summary>
        <div class="scroll"><table class="tight"><thead><tr><th>Level</th>{columns.map((c, i) => <th key={i} style="min-width:7rem">{c.head}</th>)}</tr></thead>
          <tbody>{rows.map((lv) => <tr key={lv} aria-current={lv === at ? 'true' : undefined} class={lv === at ? 'differs' : undefined}><th scope="row">{lv}</th>{columns.map((c, i) => <td key={i}>{c.cells.get(lv) ?? '–'}</td>)}</tr>)}</tbody></table></div>
        {upper > 0 && upper < levels.length && <button class="plain" onClick={() => setAll(!all)}>{all ? `Hide levels above ${USUAL}` : `Show levels above ${USUAL}`}</button>}</details>
        : levels.length > 1 && <p class="small muted">Nothing here changes with gem level.</p>}
    </div>
  );
}
