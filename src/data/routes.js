import { KNIGHT_PATHS, initKnight } from './knight.js';
import { ASSASSIN_PATHS } from './assassin.js';

// 统一按每条路线的槽位确定等级，推荐配装与手动装配共用。
const routes = { shield_knight: KNIGHT_PATHS, shadow_assassin: ASSASSIN_PATHS };
export const hasRoutes = id => Boolean(routes[id]);
export const routeCores = id => routes[id]?.slice(1).map(p=>p.core) || [];
export function routeLevel(charId,id) {
  const paths=routes[charId] || [];
  for (const [i,path] of paths.entries()) {
    if (path.core===id) return i ? 25 : 1;
    const slot=path.skills.indexOf(id);
    if (slot>=0) return (i ? 30 : 5)+slot*5;
  }
  return Infinity;
}
export function routeCore(hero) {
  if (!hero || hero.level<25) return null;
  const cores=routeCores(hero.characterId);
  const selected=hero.characterId==='shield_knight'?hero.knightCore:hero.routeCore;
  return cores.includes(selected)?selected:cores[0] || null;
}
export function setRouteCore(hero,id) {
  if (hero.characterId==='shield_knight') hero.knightCore=id;
  else hero.routeCore=id;
}
export function initRoutes(hero) {
  if (hero.characterId==='shield_knight') return initKnight(hero);
  if (hero.characterId!=='shadow_assassin') return;
  if (!routeCores(hero.characterId).includes(hero.routeCore)) {
    const points=['assassinate','exploit','hunt'].map(branch=>Object.entries(hero.talentRanks||{})
      .reduce((n,[id,r])=>n+(id.startsWith('sa_'+branch+'_')?Number(r):0),0));
    const i=Math.max(...points)>0 ? points.indexOf(Math.max(...points)) : hero.equippedUltimateId==='sa_u2'?1:0;
    hero.routeCore=ASSASSIN_PATHS[i+1].core;
  }
  if (hero.name==='影刃刺客') hero.name='暗影刺客';
  const old=hero.equippedUltimateId;
  hero.equippedUltimateId=null;
  hero.equippedActiveIds=[...new Set([...(hero.equippedActiveIds||[]),old])]
    .filter(id=>ASSASSIN_PATHS.some(p=>p.skills.includes(id)) && hero.level>=routeLevel(hero.characterId,id)).slice(0,4);
}
