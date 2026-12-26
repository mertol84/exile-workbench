const RANGE = /(\d+)\s*[-–]\s*(\d+)/g;

function damage(text: string, ...labels: string[]) {
  let total = 0;
  for (const label of labels)
    for (const [, rest] of text.matchAll(new RegExp(`^${label} Damage:(.*)$`, 'gim')))
      for (const [, a, b] of rest.matchAll(RANGE)) total += (Number(a) + Number(b)) / 2;
  return total;
}

/** Weapon DPS from item text copied in game. Throws a readable message when it isn't a weapon. */
export function weaponDps(raw: string) {
  const text = raw.replace(/\r/g, '').replace(/(\d),(\d{3})/g, '$1$2');
  const aps = Number(text.match(/^Attacks per Second:\s*([\d.]+)/im)?.[1]);
  if (!aps) throw new Error('There is no “Attacks per Second” line here. Hover a weapon in game, press Ctrl+C, and paste all of the text.');
  const phys = damage(text, 'Physical');
  const ele = damage(text, 'Elemental', 'Fire', 'Cold', 'Lightning');
  const chaos = damage(text, 'Chaos');
  if (!(phys + ele + chaos)) throw new Error('There are no damage lines in this item text.');
  const quality = Number(text.match(/^Quality[^:\n]*:\s*\+?(\d+)%/im)?.[1] ?? 0);
  const crit = text.match(/^Critical (?:Hit|Strike) Chance:\s*([\d.]+)%/im)?.[1];
  const phys20 = (phys / (1 + quality / 100)) * (1 + Math.max(quality, 20) / 100);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const rarity = lines.findIndex((l) => /^rarity:/i.test(l));
  const r = (n: number) => Math.round(n * aps * 10) / 10;
  return {
    name: (rarity >= 0 && lines[rarity + 1]) || 'Weapon', aps, crit: crit ? Number(crit) : null, quality,
    physical: r(phys), elemental: r(ele), chaos: r(chaos), total: r(phys + ele + chaos), total20: r(phys20 + ele + chaos),
  };
}
export type Dps = ReturnType<typeof weaponDps>;
