// Loose shapes for what Path of Building passes between its calculation modules. Lua builds these tables field by field,
// so they are open here and get tightened once every module is carried over.
import type { ModStore } from './modStore.ts';

/** actor.output: every result by Path of Building's name for it. */
export type Output = Record<string, any>;
/** actor.breakdown: the lines the Calcs tab shows for a result. Undefined when nobody asked for them. */
export type Breakdown = Record<string, any> | undefined;
export interface Actor { modDB: ModStore; output: Output; breakdown?: Breakdown; enemy?: Actor; player?: Actor; parent?: Actor; minion?: Actor; itemList?: Record<string, any>; activeSkillList?: ActiveSkill[]; mainSkill?: ActiveSkill; weaponData1?: any; weaponData2?: any; [key: string]: any }
export interface ActiveSkill { activeEffect: any; supportList: any[]; skillModList: ModStore; skillCfg: any; skillTypes: Record<number, boolean>; skillFlags: Record<string, boolean>; skillData: Record<string, any>; actor: Actor; [key: string]: any }
export interface Env { build: any; mode: string; player: Actor; enemy: Actor; minion?: Actor; modDB: ModStore; enemyDB: ModStore; itemModDB: ModStore; configInput: Record<string, any>; data: any; spec: any; [key: string]: any }
