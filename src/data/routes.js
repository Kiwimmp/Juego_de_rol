import {FIELD_PATHS} from './fieldPaths.js';
import { KNIGHT_PATHS, initKnight, knightCore, knightCores, knightLevel, switchKnightPath } from './knight.js';
import { ASSASSIN_PATHS, initAssassin, assassinCore, assassinCores, assassinLevel, switchAssassinPath } from './assassin.js';

// 统一按每条路线的槽位确定等级，推荐配装与手动装配共用。
export const routes = { ...FIELD_PATHS, shield_knight: KNIGHT_PATHS, shadow_assassin: ASSASSIN_PATHS };
export const hasRoutes = (id) => Boolean(routes[id]);
export const routeCores = (id) => {
  if (id === 'shield_knight') return [...knightCores];
  if (id === 'shadow_assassin') return [...assassinCores];
  return routes[id]?.map((p) => p.core) || [];
};
export function routeLevel(charId, id) {
  if (charId === 'shield_knight') return knightLevel(id);
  if (charId === 'shadow_assassin') return assassinLevel(id);
  return routes[charId]?.some(p=>[p.passive,p.core,...p.skills].includes(id)) ? 1 : Infinity;
}
export function routeCore(hero) {
  if (!hero) return null;
  if (hero.characterId === 'shield_knight') return knightCore(hero);
  if (hero.characterId === 'shadow_assassin') return assassinCore(hero);

  const cores = routeCores(hero.characterId);
  const selected = hero.routeCore;
  return cores.includes(selected) ? selected : cores[0] || null;
}
export function setRouteCore(hero, id) {
  if (hero.characterId === 'shield_knight') switchKnightPath(hero, id);
  else if (hero.characterId === 'shadow_assassin') switchAssassinPath(hero, id);
  else {
    const path = FIELD_PATHS[hero.characterId]?.find(p=>p.core===id);
    if (!path) return;
    hero.routeCore = id;
    hero.equippedActiveIds = [...path.skills];
    hero.equippedUltimateId = null;
  }
}
export const currentPath = hero => routes[hero?.characterId]?.find(p=>p.core===routeCore(hero));
export function initRoutes(hero) {
  if (FIELD_PATHS[hero.characterId]) {
    const path = currentPath(hero);
    if (hero.routeCore !== path.core || hero.equippedActiveIds?.length !== 4 ||
      !path.skills.every(id=>hero.equippedActiveIds.includes(id))) setRouteCore(hero,path.core);
    hero.equippedUltimateId = null;
  }
  if (hero.characterId === 'shield_knight') return initKnight(hero);
  if (hero.characterId === 'shadow_assassin') return initAssassin(hero);
}
