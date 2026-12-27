// Changes to Path of Building's config sets that are kept in this browser, beside the code they belong to.
import type { PobPlan, PobSet, PobSetEdit, PobValue } from './pobTypes.ts';

export type Changes = Record<string, PobValue | null>;
/** What "pobConfig" holds. `set` and `custom` without `sets` are from before config sets were supported and belong to the code's own active set. */
export interface KeptConfig extends Partial<PobPlan> { of: string; set?: Changes; custom?: string }

export const EMPTY: PobPlan = { sets: [] };
/** The kept changes as a plan, when they belong to this code. */
export function planOf(kept: KeptConfig | null | undefined, of: string, active: number): PobPlan {
  if (!kept || kept.of !== of) return EMPTY;
  if (kept.sets) return { active: kept.active, sets: kept.sets, gone: kept.gone };
  const old = { id: active, set: kept.set ?? {}, custom: kept.custom };
  return Object.keys(old.set).length || old.custom !== undefined ? { sets: [old] } : EMPTY;
}
export const isEmpty = (p: PobPlan) => p.active === undefined && !p.sets.length && !p.gone?.length;

const editOf = (p: PobPlan, id: number): PobSetEdit => p.sets.find((s) => s.id === id) ?? { id, set: {} };
const withEdit = (p: PobPlan, e: PobSetEdit): PobPlan => ({ ...p, sets: p.sets.some((s) => s.id === e.id) ? p.sets.map((s) => (s.id === e.id ? e : s)) : [...p.sets, e] });
const own = (e: PobSetEdit) => !!e.blank || e.copyOf !== undefined;

/** Options changed in a set, compared with the code or with what the set was made from. */
export const changedIn = (p: PobPlan, id: number) => { const e = editOf(p, id); return Object.keys(e.set).length + (e.custom === undefined ? 0 : 1); };
export const change = (p: PobPlan, id: number, set: Changes, custom?: string) => { const e = editOf(p, id); return withEdit(p, { ...e, set: { ...e.set, ...set }, ...(custom !== undefined && { custom }) }); };
export const rename = (p: PobPlan, id: number, title: string) => withEdit(p, { ...editOf(p, id), title });
export const pick = (p: PobPlan, id: number): PobPlan => ({ ...p, active: id });
/** Undoes the changed options of a set. Its name stays. */
export function undo(p: PobPlan, id: number): PobPlan {
  const { set: _, custom: __, ...rest } = editOf(p, id);
  return own(rest as PobSetEdit) || rest.title !== undefined ? withEdit(p, { ...rest, set: {} }) : { ...p, sets: p.sets.filter((s) => s.id !== id) };
}
/** A new set, either a copy of `from` as it is now or with Path of Building's defaults. It becomes the one in use. */
export function add(p: PobPlan, all: PobSet[], from: number | null, title: string): PobPlan {
  // Ids of deleted sets are not used again, because the code still has those sets.
  const id = Math.max(0, ...all.map((s) => s.id), ...p.sets.map((s) => s.id), ...(p.gone ?? [])) + 1, e = from === null ? null : editOf(p, from);
  const made: PobSetEdit = e ? { ...e, id, title, set: { ...e.set }, ...(!own(e) && { copyOf: from! }) } : { id, title, blank: true, set: {} };
  return { ...p, active: id, sets: [...p.sets, made] };
}
/** Deletes a set. Another one comes into use when it was the active one. */
export function remove(p: PobPlan, all: PobSet[], id: number, active: number): PobPlan {
  const left = all.filter((s) => s.id !== id);
  if (!left.length) return p;
  const gone = own(editOf(p, id)) ? p.gone : [...(p.gone ?? []), id];
  return { active: active === id ? left[0].id : active, sets: p.sets.filter((s) => s.id !== id), ...(gone?.length && { gone }) };
}
