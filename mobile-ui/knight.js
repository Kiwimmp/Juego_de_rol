import { KNIGHT_PATHS as paths, knightCore, allySkills, knightPath } from '../src/data/knight.js';
import { SKILLS_MAP as skills } from '../src/data/skills.js';
import { knightTargets } from '../src/systems/KnightCombat.js';

function dialog(ui, title, body, click) {
  const d = document.createElement('dialog');
  d.className = 'kn-dialog';
  d.setAttribute('aria-label', title);
  d.innerHTML = '<header><strong>' + title + '</strong><button data-close aria-label="关闭">×</button></header>' + body;
  d.onclose = () => d.remove();
  d.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-close')) d.close();
    else click(b, d);
  };
  document.body.append(d);
  d.showModal();
  return d;
}

const icon = (ui, id) => ui._getSkillVisual(skills[id]).icon;

export function showKnightSkill(ui, h, id) {
  const s = skills[id];
  if (!s) return;
  const active = s.type === 'active';
  const curPath = knightPath(h);
  const isCurrent = h.equippedActiveIds.includes(id) || curPath?.core === id || curPath?.passive === id;
  const lv = h.skillLevels[id] || 1;
  const upgrade = ui.engine.canUpgradeSkill(h.id, id);
  const canGrow = Boolean(s.damageMultiplier || s.shieldMaxHpRatio || s.healAtkMultiplier);
  let actions = '';
  const ownerPath = paths.find((p) => p.core === id || p.passive === id || p.skills.includes(id));
  if (ownerPath && ownerPath.core !== curPath?.core) {
    actions += `<button class="kn-use" data-switch="${ownerPath.core}">切换至【${ownerPath.name}】</button>`;
  }
  if (active && canGrow) {
    actions +=
      '<button class="kn-use" data-up ' +
      (upgrade.ok ? '' : 'disabled') +
      '>' +
      (upgrade.ok ? '升级至 Lv.' + (lv + 1) + ' · ' + upgrade.cost + ' 金币' : ui._escape(upgrade.reason)) +
      '</button>';
  }
  dialog(
    ui,
    s.name,
    '<div class="kn-detail">' +
      icon(ui, id) +
      '<div><b>' +
      (active ? '冷却 ' + s.cooldownTurns + ' 回合' + (canGrow ? ' · 技能 Lv.' + lv : '') : ownerPath?.core === id ? '流派核心' : '流派被动') +
      (isCurrent ? ' · 当前生效' : '') +
      '</b><p>' +
      ui._escape(s.desc) +
      '</p></div></div>' +
      actions,
    (b, d) => {
      const res = b.hasAttribute('data-up')
        ? ui.engine.upgradeSkill(h.id, id)
        : ui.engine.equipKnightSkill(h.id, b.dataset.switch, 0);
      if (!res.ok) return ui._showToast(res.reason, true);
      d.close();
      ui._renderHeroesTab(ui.engine.getSnapshot());
      if (b.hasAttribute('data-up')) showKnightSkill(ui, h, id);
    }
  );
}

export function drawKnightTree(ui, h, pane) {
  const el = document.getElementById('m-hov-pane-' + pane);
  const knight = h.characterId === 'shield_knight';
  el.classList.toggle('kn-pane', knight);
  let root = el.querySelector('.kn-book');
  if (!knight) {
    root?.remove();
    return false;
  }
  if (!root) {
    root = document.createElement('div');
    root.className = 'kn-book';
    el.append(root);
  }
  const curCore = knightCore(h);
  const curPath = knightPath(h) || paths[0];
  const node = (id, tag = '') => {
    const s = skills[id];
    const selected = curPath.passive === id || curPath.core === id || curPath.skills.includes(id);
    return `<button class="tree-node-wrap kn-node" data-view="${id}" aria-label="${s.name}">
      <span class="tree-node ${selected ? 'maxed' : 'active'}">
        <span class="tree-node-glyph">${icon(ui, id)}</span>
        ${tag ? '<small>' + tag + '</small>' : ''}
      </span>
      <span class="tree-node-name">${s.name}</span>
      <span class="kn-level">${s.type === 'active' ? `CD ${s.cooldownTurns}回` : tag}</span>
    </button>`;
  };

  root.innerHTML = `
    <div class="kn-hint"><b>当前：${curPath.name}</b> 点击上方流派按钮一键切换整套被动、核心与 4 技能</div>
    <div class="tree-branch-tabs">${paths
      .map(
        (p) =>
          `<button type="button" class="tree-branch-tab ${p.core === curCore ? 'combo-on' : ''}" data-switch-path="${p.core}">${p.name}</button>`
      )
      .join('')}</div>
    <div class="kn-branches">${paths
      .map(
        (p) =>
          `<div class="kn-track ${p.core === curCore ? 'active' : ''}">
            ${node(p.passive, '被动')}
            ${node(p.core, '核心')}
            ${p.skills.map((sid, idx) => node(sid, `${idx + 1}`)).join('')}
          </div>`
      )
      .join('')}</div>`;
  root.onclick = (e) => {
    const sw = e.target.closest('button[data-switch-path]');
    if (sw) {
      const res = ui.engine.equipKnightSkill(h.id, sw.dataset.switchPath, 0);
      if (!res.ok) ui._showToast(res.reason, true);
      else ui._renderHeroesTab(ui.engine.getSnapshot());
      return;
    }
    const button = e.target.closest('button[data-view]');
    if (button) showKnightSkill(ui, h, button.dataset.view);
  };
  return true;
}

export function chooseAlly(ui, id) {
  if (!allySkills.includes(id)) return false;
  const { combat: c, party, state, stats } = ui.engine;
  const members = party.getActiveMembers(state);
  const m = members.find((a) => a.hero.id === c.activeTurnActor?.id);
  if (!m) return false;
  const targets = knightTargets(c, members, m, id);
  if (!targets.length) {
    ui._showToast(id === 'sk_s3' ? '场上还没有可引爆的友方护盾' : '没有可选队友', true);
    return true;
  }
  const d = dialog(
    ui,
    skills[id].name,
    '<p>' +
      ui._escape(skills[id].desc) +
      '</p><div class="kn-allies">' +
      targets
        .map((a, i) => {
          const rt = c.heroRuntime[a.hero.id];
          const hp = Math.ceil((100 * a.hero.hp) / Math.max(1, stats.getHeroStats(a.hero.id).maxHp));
          return (
            '<button data-choice="' +
            i +
            '">' +
            ui._escape(a.hero.name) +
            '<span>' +
            hp +
            '%' +
            (rt.shield ? ' · 盾 ' + Math.round(rt.shield) : '') +
            '</span></button>'
          );
        })
        .join('') +
      '</div>',
    (b, modal) => {
      modal.close();
      const res = ui.engine.performPlayerAction(id, null, targets[+b.dataset.choice].hero.id);
      if (!res.ok) ui._showToast(res.reason, true);
    }
  );
  d.classList.add('kn-target');
  return true;
}

export function renderLinks(ui, consoleState) {
  const c = ui.engine.combat;
  if (!consoleState?.isAwaiting) document.querySelector('.kn-target[open]')?.close();
  const k = Object.values(c.heroRuntime).find((r) => r.knightReady);
  for (const card of document.querySelectorAll('[data-mbcard]')) {
    const id = card.dataset.mbcard;
    const rt = c.heroRuntime[id];
    let chip = card.querySelector('.kn-chip');
    let label = '';
    if (k?.guardLink?.allyId === id) label = '代受';
    else if (rt?.knightReady) {
      if (rt.guardCounter?.turns > 0 && !rt.guardCounter.used) label = rt.guardCounter.empowered ? '强反' : '守备';
      else if (rt.frontBarrier?.turns > 0) label = '举盾';
      else if (rt.ironEmpowered) label = '强化';
      else if ((rt.chargeAuraTurns || 0) > 0) label = '气场';
      else if ((rt.warIntent || 0) > 0) label = `战意${rt.warIntent}`;
    }
    if (!label) {
      chip?.remove();
      continue;
    }
    if (!chip) {
      chip = document.createElement('span');
      chip.className = 'kn-chip';
      card.querySelector('.unit-avatar-stage')?.append(chip);
    }
    chip.textContent = label;
  }
}
