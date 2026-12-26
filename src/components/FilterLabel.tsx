const PLAIN: Record<string, string> = { magic: '136 136 255', rare: '255 255 119', unique: '231 154 95', currency: '200 190 160', gem: '60 200 190' };
const rgb = (v: string | undefined, other: string) => { const n = v?.match(/\d+/g) ?? other.split(' '); return `rgb(${n.slice(0, 3).join(' ')} / ${n[3] ? Number(n[3]) / 255 : 1})`; };
/** An item's name the way a filter draws it on the ground. */
export default function FilterLabel({ name, rarity, look, hidden }: { name: string; rarity: string; look: Record<string, string>; hidden: boolean }) {
  const text = rgb(look.SetTextColor, PLAIN[rarity] ?? '200 200 200');
  return <span class={hidden ? 'loot gone' : 'loot'} style={hidden ? undefined : { color: text, borderColor: look.SetBorderColor ? rgb(look.SetBorderColor, '') : 'transparent', background: rgb(look.SetBackgroundColor, '0 0 0'), fontSize: `${(Number(look.SetFontSize) || 32) / 45 * 1.25}rem` }}>{name}</span>;
}
