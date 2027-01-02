type Shape = 'list' | 'object' | 'text';
/** Everything the tools keep in this browser. Add new keys here or they are missing from backups. */
export const KEPT: Record<string, { name: string; shape: Shape }> = {
  character: { name: 'Connected character', shape: 'object' }, pob: { name: 'Path of Building code of the connected character', shape: 'text' }, 'sheet-set': { name: 'Weapon set shown on the character sheet', shape: 'text' }, pobConfig: { name: 'Configuration changes made in the gem finder and character sheet', shape: 'object' }, build: { name: 'Planner build, skills and notes', shape: 'object' },
  'build-before': { name: 'Planner build kept when you opened a link', shape: 'object' },
  resistances: { name: 'Resistances', shape: 'object' }, 'levelling-plan': { name: 'Levelling plan', shape: 'object' },
  campaign: { name: 'Campaign checklists', shape: 'list' }, 'waystone-avoid': { name: 'Waystone modifiers to avoid', shape: 'list' },
  farming: { name: 'Current farming session', shape: 'object' }, 'farming-past': { name: 'Past farming sessions', shape: 'list' },
  goal: { name: 'Savings goal', shape: 'object' }, stash: { name: 'Stash list', shape: 'object' }, budget: { name: 'Craft budget', shape: 'object' },
  filter: { name: 'Loot filter settings', shape: 'object' }, 'filter-saved': { name: 'Saved loot filters', shape: 'list' }, 'filter-last': { name: 'Loot filter you last downloaded', shape: 'object' }, pickup: { name: 'Pickup guide', shape: 'object' }, 'currency-grid': { name: 'Currency table', shape: 'list' },
  'guide-draft': { name: 'Guide you are writing', shape: 'object' }, 'guide-listed': { name: 'Which listed guide you are updating', shape: 'text' },
  watchlist: { name: 'Watchlist', shape: 'list' }, temple: { name: 'Temple layout', shape: 'text' }, league: { name: 'League', shape: 'text' },
  'rune-planner': { name: 'Rune planner', shape: 'object' }, requirements: { name: 'Requirements check', shape: 'object' }, maps: { name: 'Map checklists', shape: 'list' }, tasks: { name: 'Task list', shape: 'list' },
  'item-check': { name: 'Item check', shape: 'text' }, 'sell-check': { name: 'Sell check', shape: 'text' }, wealth: { name: 'Wealth log', shape: 'object' }, split: { name: 'Party split', shape: 'object' },
};
const shapeOf = (v: unknown): Shape | null => (Array.isArray(v) ? 'list' : v && typeof v === 'object' ? 'object' : typeof v === 'string' ? 'text' : null);

export const makeBackup = (data: Record<string, unknown>, when: Date) => JSON.stringify({ app: 'exile-workbench', version: 1, when: when.toISOString(), data });
/** Reads a backup file, keeping only what the tools know. Throws a readable message. */
export function readBackup(text: string): { when: Date | null; data: Record<string, unknown> } {
  let raw: any;
  try { raw = JSON.parse(text); } catch { /* handled below */ }
  if (raw?.app !== 'exile-workbench' || shapeOf(raw.data) !== 'object') throw new Error('This is not a backup from this site.');
  if (raw.version !== 1) throw new Error('This backup was made by a newer version of this site.');
  const data = Object.fromEntries(Object.entries(raw.data).filter(([k, v]) => Object.hasOwn(KEPT, k) && shapeOf(v) === KEPT[k].shape));
  if (!Object.keys(data).length) throw new Error('This backup is empty.');
  const when = new Date(raw.when);
  return { when: Number.isNaN(when.getTime()) ? null : when, data };
}
