import { CHARACTERS } from '../src/data/characters.js';
import { templates, gearById, gearAffixes, fixedValue, WEAPON_PRIMARY_LABELS } from '../src/data/gear.js';
import { resolveEquipVisual } from './gameIcons.js';

export function gearLabel(t) {
  if (!t) return '通用';
  if (t.owner) {
    const pLabel = t.primaryStat ? `·${WEAPON_PRIMARY_LABELS[t.primaryStat] || t.primaryStat}` : '';
    return `${CHARACTERS[t.owner].name} · ${t.category || '专属'}${pLabel}`;
  }
  if (t.family) return t.family;
  return t.category ? `${t.category} · ${t.pool || '饰品'}` : '通用';
}

export function preview(t) {
  if (!t) return '';
  const icon = resolveEquipVisual(t.slot, {templateId:t.id}, null, 'gear-preview');
  return `<span style="display:inline-flex;width:24px;height:24px;vertical-align:middle;color:#93c5fd">${icon.icon}</span>`;
}

// Keep the selector outside the frequently refreshed recipe list.
export function showTemplatePicker(list, slot) {
  let select = document.getElementById('gear-template');
  if (select?.dataset.slot === slot) return;
  if (!select) {
    select = document.createElement('select');
    select.id = 'gear-template';
    select.setAttribute('aria-label','选择装备模板');
    select.style.cssText = 'background:#172036;color:#eef6ff;border:1px solid #435574;border-radius:8px;padding:7px;min-width:0;width:100%';
    const box = document.createElement('div');
    box.style.cssText = 'display:flex;align-items:center;gap:8px;padding:4px 0';
    box.append(document.createElement('span'),select);
    list.before(box);
    select.onchange = () => { box.firstChild.innerHTML = preview(gearById[select.value]); };
  }
  select.dataset.slot = slot;
  select.replaceChildren(new Option('随机款式 · 优先出战角色',''));
  for (const t of templates.filter(t=>t.slot===slot)) {
    const fixed = t.fixed ? ' · '+gearAffixes.find(a=>a.stat===t.fixed).label+' +'+Math.round(fixedValue(t.fixed)*100)+'%' : '';
    select.add(new Option(gearLabel(t)+' · '+t.name+fixed,t.id));
  }
  select.onchange();
}
