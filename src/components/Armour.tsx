import '../styles/items.css';
import { useState } from 'preact/hooks';
import { ahead, armourOf, defencesIn, type Armour, type DefenceKey } from '../lib/armour';
import { PasteBox } from './Dps';

const piece = (name: string, base: string, stats: string) => `Item Class: Body Armours\nRarity: Rare\n${name}\n${base}\n--------\n${stats}\n--------\nItem Level: 80`;
const SAMPLES = [
  piece('Doom Shell', 'Warlord Cuirass', 'Quality: +10% (augmented)\nArmour: 1092 (augmented)'),
  piece('Gale Coat', 'Death Mantle', 'Armour: 640 (augmented)\nEnergy Shield: 182 (augmented)')];
const read = (text: string): { r?: Armour; error?: string } => { if (!text.trim()) return {}; try { return { r: armourOf(text) }; } catch (e) { return { error: (e as Error).message }; } };
const show = (key: DefenceKey, n: number) => (key === 'block' ? `${n}%` : n.toLocaleString('en'));
const signed = (key: DefenceKey, n: number) => (n ? `${n > 0 ? '+' : '−'}${show(key, Math.round(Math.abs(n) * 10) / 10)}` : '0');
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

export default function ArmourTool() {
  const [a, setA] = useState(''), [b, setB] = useState('');
  const x = read(a), y = read(b), got = [x.r && { r: x.r, which: 'First' }, y.r && { r: y.r, which: 'Second' }].filter((w) => !!w);
  const rows = defencesIn(got.map((w) => w.r)), names = got.length < 2 || got[0].r.name !== got[1].r.name, two = got.length === 2;
  const called = (w: typeof got[number]) => (names ? w.r.name : `The ${w.which.toLowerCase()} piece`);
  const stuck = got.filter((w) => w.r.locked && w.r.quality < 20);
  const verdict = () => {
    if (!got.length) return <><p class="judged lead">Which piece defends better?</p><p>Paste one piece of armour or a shield to see its defences, or two to compare them.</p></>;
    if (!two) { const { r } = got[0]; return <><h2 class="judged lead">{r.name} has {listed(rows.map(({ key, name }) => `${show(key, r.at20[key])} ${name}`))} at 20% quality</h2><p>{r.quality >= 20 ? 'It already has at least 20% quality.' : `It has ${r.quality}% quality now.`} Paste another piece to compare.</p></>; }
    const { first, second, of } = ahead(got[0].r, got[1].r);
    if (!first.length && !second.length) return <><h2 class="judged lead">Both pieces have the same defences</h2><p>Both counted at 20% quality.</p></>;
    if (first.length && second.length) return <><h2 class="judged lead">Each piece is ahead in something</h2>
      <p>{called(got[0])} has more {listed(first.map((d) => d.name))}. {called(got[1])} has more {listed(second.map((d) => d.name))}. Both counted at 20% quality.</p></>;
    const wins = first.length ? first : second;
    return <><h2 class="judged lead">{called(first.length ? got[0] : got[1])} has more {listed(wins.map((d) => d.name))}</h2><p>{wins.length < of ? 'The rest is the same. ' : ''}Both counted at 20% quality.</p></>;
  };
  return (
    <div class={`weapons items-tool${got.length ? ' read' : ''}`}>
      <section class="panel stack weapon-verdict" aria-label="Verdict">
        <div class="stack" style="gap:.4rem" role="status">{verdict()}</div>
        {two && <div class="stack" aria-hidden="true">{rows.map(({ key, name }) => { const top = Math.max(...got.map((w) => w.r.at20[key]));
          return <div key={key} class="stack" style="gap:.5rem"><span class="small muted">{name}</span>{got.map((w) => <div key={w.which} class="weapon-bar">
            <span>{w.r.name}{!names && ` (${w.which.toLowerCase()})`}</span><strong>{show(key, w.r.at20[key])}</strong>
            <span class="dps-bar"><span class="dps-phys" style={{ width: `${(w.r.now[key] / top) * 100}%` }} />{w.r.at20[key] > w.r.now[key] && <span class="dps-qual" style={{ width: `${((w.r.at20[key] - w.r.now[key]) / top) * 100}%` }} />}</span></div>)}</div>; })}
          <p class="small muted"><span class="swatch dps-phys" />Now <span class="swatch dps-qual" style="margin-left:.75rem" />Added at 20% quality</p></div>}
      </section>
      <div class="stack weapon-in" style="gap:1.5rem">
        <PasteBox label="First piece" text={a} set={setA} read={!!x.r} error={x.error} sample={SAMPLES[0]} rows={7} hint="Hover armour or a shield in game, press Ctrl+C, and paste it here" />
        <PasteBox label={y.r ? 'Second piece' : 'Second piece (optional)'} text={b} set={setB} read={!!y.r} error={y.error} sample={SAMPLES[1]} rows={got.length ? 5 : 7} hint="Paste another piece to compare" />
      </div>
      {got.length > 0 && <section class="stack weapon-rows" aria-label="Defences in detail">
        <div class="scroll"><table class="dps-table"><thead><tr><td><span class="sr">Value</span></td>{got.map((w) => <th key={w.which} scope="col" class="num">{w.r.name}{!names && <span class="small muted"> ({w.which.toLowerCase()})</span>}</th>)}{two && <th scope="col" class="num">Second against first</th>}</tr></thead>
          {(['now', 'at20'] as const).map((when) => <tbody key={when}>{rows.filter(({ key }) => when === 'now' || key !== 'block').map(({ key, name }) => { const diff = two ? got[1].r[when][key] - got[0].r[when][key] : 0;
            return <tr key={key} class={when === 'at20' ? 'sum' : undefined}><th scope="row">{name}{when === 'at20' ? ' at 20% quality' : key === 'block' ? '' : ' now'}</th>{got.map((w) => <td key={w.which} class="num">{show(key, w.r[when][key])}</td>)}{two && <td class={`num${diff < 0 ? ' loses' : ''}`}>{signed(key, diff)}</td>}</tr>; })}</tbody>)}
          <tbody><tr><th scope="row">Quality</th>{got.map((w) => <td key={w.which} class="num">{w.r.quality}%</td>)}{two && <td />}</tr></tbody></table></div>
        {stuck.length > 0 && <p class="small">{listed(stuck.map(called))} {stuck.length > 1 ? 'are' : 'is'} corrupted or mirrored, so you may not be able to raise {stuck.length > 1 ? 'their' : 'its'} quality.</p>}
        <p class="muted small">Only the defences written on the item. Each 1% of quality gives 1% more of them, except block chance. The game rounds what it shows, so the 20% figures can be off by one or two. Items above 20% quality are counted as they are. Passives, other gear, and how much damage you avoid are not included.</p>
      </section>}
    </div>
  );
}
