/**
 * Combat Lab —— 可视化战斗机制测试台
 * 所有计算复用正式游戏的 StatSystem / formulas / StatusSystem / BattleEffects / CombatSystem。
 */
import {
  buildCustomStats,
  buildTargetStats,
  COMBAT_STAT_LIST,
  createCharacterEngine,
  createEngine,
  deepClone,
  getCharacterOptions,
  getCharacterSkillOptions,
  getTreeNodes,
  heroSnapshot,
  setTalentRank,
  updateHeroLevel,
  updateSkillLevel,
} from './TestStateFactory.js';
import {
  effectiveSkill,
  runBattle,
  runDamage,
  runHeal,
  runMultiHit,
  runShield,
  scanAttribute,
  scanHeatmap,
  simulateDot,
  simulateModifiers,
  simulateResources,
  simulateStatusApply,
  theoreticalControlDuration,
  theoreticalStatusChance,
} from './SimulationRunner.js';
import { getCharacterById } from '../../src/data/characters.js';
import { getCharacterSkills, SKILLS_MAP } from '../../src/data/skills.js';
import { CHARACTER_LIST } from '../../src/data/characters.js';
import { getStatusOptions } from './TestStateFactory.js';
import { formatNum, formatPct, histogram, summarize } from './Statistics.js';
import { PresetManager, GAME_VERSION } from './PresetManager.js';
import { CombatRecorder } from './CombatRecorder.js';
import { STATUS_CATEGORIES, getStatusConfig } from '../../src/data/statusEffects.js';
import { getResourceConfig } from '../../src/systems/BattleEffects.js';

const MODULES = [
  { id: 'damage', label: '直接伤害' },
  { id: 'multi', label: '多段攻击' },
  { id: 'dot', label: '持续伤害' },
  { id: 'heal', label: '治疗' },
  { id: 'shield', label: '护盾承伤' },
  { id: 'status', label: '异常状态' },
  { id: 'modifier', label: '增益减益' },
  { id: 'resource', label: '职业资源' },
  { id: 'character', label: '角色与技能树' },
  { id: 'battle', label: '完整战斗' },
  { id: 'compare', label: 'A/B 对比' },
  { id: 'curve', label: '属性曲线' },
  { id: 'log', label: '战斗日志' },
];

const TARGET_PRESETS = [
  { id: 'dummy', label: '自定义木桩' },
  { id: 'enemy', label: '普通敌人' },
  { id: 'boss', label: 'Boss 精英' },
  { id: 'character', label: '真实角色' },
];

const ATTR_OPTIONS = [
  'atk', 'magicAtk', 'def', 'magicDef', 'critRate', 'critDmg', 'armorPen',
  'effectHit', 'effectResist', 'controlPower', 'controlResist', 'controlDurationBonus',
  'controlDurationReduction', 'dotDamageBonus', 'dotDamageReduction', 'shieldPower',
  'healPower', 'cdr', 'maxHp', 'level',
];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function svgBars(items, { width = 360, height = 150, color = '#60a5fa', label = '' } = {}) {
  const safe = items.filter((i) => Number.isFinite(i.value));
  if (!safe.length) return `<div class="empty">暂无数据</div>`;
  const max = Math.max(1, ...safe.map((i) => i.value));
  const bw = (width - 24) / safe.length;
  const bars = safe.map((it, i) => {
    const h = Math.max(1, (it.value / max) * (height - 42));
    const x = 12 + i * bw + bw * 0.15;
    const y = height - 24 - h;
    return `<g><title>${esc(it.label)}: ${formatNum(it.value, 1)}</title>
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${it.color || color}" opacity="0.9"></rect>
      <text x="${(x + bw * 0.35).toFixed(1)}" y="${height - 8}" text-anchor="middle" class="chart-label">${esc(it.label)}</text>
      <text x="${(x + bw * 0.35).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" class="chart-value">${formatNum(it.value, 0)}</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="${esc(label)}">${bars}</svg>`;
}

function svgLine(points, { width = 420, height = 180, color = '#38bdf8', label = '' } = {}) {
  const arr = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (arr.length < 2) return `<div class="empty">至少需要 2 个采样点</div>`;
  const minX = Math.min(...arr.map((p) => p.x));
  const maxX = Math.max(...arr.map((p) => p.x));
  const minY = Math.min(0, ...arr.map((p) => p.y));
  const maxY = Math.max(1, ...arr.map((p) => p.y));
  const px = (x) => 34 + ((x - minX) / Math.max(1e-9, maxX - minX)) * (width - 50);
  const py = (y) => height - 26 - ((y - minY) / Math.max(1e-9, maxY - minY)) * (height - 44);
  const path = arr.map((p, i) => `${i ? 'L' : 'M'}${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ');
  const dots = arr.map((p) => `<circle cx="${px(p.x).toFixed(1)}" cy="${py(p.y).toFixed(1)}" r="2.4" fill="${color}"><title>${esc(p.x)} → ${formatNum(p.y, 1)}</title></circle>`).join('');
  const grid = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const y = height - 26 - t * (height - 44);
    return `<line x1="34" y1="${y}" x2="${width - 14}" y2="${y}" stroke="rgba(148,163,184,.18)" stroke-dasharray="3 4"></line>
      <text x="30" y="${y + 3}" text-anchor="end" class="chart-axis">${formatNum(minY + t * (maxY - minY), 0)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="${esc(label)}">${grid}
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2"></path>${dots}
    <text x="${width / 2}" y="${height - 6}" text-anchor="middle" class="chart-label">${esc(label)}</text></svg>`;
}

function heatColor(value, max) {
  const t = Math.max(0, Math.min(1, value / Math.max(1e-9, max)));
  const r = Math.round(15 + t * 225);
  const g = Math.round(23 + t * 120);
  const b = Math.round(42 + (1 - t) * 100);
  return `rgb(${r},${g},${b})`;
}

export class CombatLab {
  constructor(root) {
    this.root = root;
    this.presets = new PresetManager();
    this.module = 'damage';
    this.seed = 20261211;
    this.trials = 1000;
    this.characterId = 'shield_knight';
    this.level = 30;
    this.attackerMode = 'character';
    this.targetMode = 'dummy';
    this.targetStage = 30;
    this.targetClass = 'bruiser';
    this.targetCharacter = 'holy_bishop';
    this.targetHp = 100000;
    this.targetShield = 0;
    this.customAttacker = buildCustomStats();
    this.targetOverrides = buildCustomStats({ maxHp: 100000, atk: 800, magicAtk: 800, def: 500, magicDef: 500, critRate: 0 });
    this.skillId = null;
    this.skillMultiplier = '';
    this.hits = 3;
    this.dotStatus = 'burn';
    this.dotStacks = 1;
    this.dotDuration = 3;
    this.dotTurns = 8;
    this.dotMultiplier = '';
    this.statusId = 'freeze';
    this.statusBaseChance = '';
    this.statusDuration = '';
    this.statusIterations = 1000;
    this.statusImmunity = '';
    this.modifierStatuses = ['atk_up'];
    this.resourceActions = 'basic,skill:0,skill:1,ultimate';
    this.battleMaxActions = 40;
    this.battleStage = 30;
    this.battleCharacter = '';
    this.curveStat = 'atk';
    this.curveFrom = 100;
    this.curveTo = 2000;
    this.curveStep = 100;
    this.curveTrials = 100;
    this.heatX = 'critRate';
    this.heatY = 'critDmg';
    this.compareA = { characterId: 'shield_knight', level: 30, skillId: null, multiplier: '' };
    this.compareB = { characterId: 'flame_mage', level: 30, skillId: null, multiplier: '' };
    this.result = null;
    this.lastBattle = null;
    this.recorder = null;
    this.battleSession = null;
    this.busy = false;
    this.cancelFlag = false;
    this._bind();
    this._initCharacter();
    this.render();
    this.runCurrent();
  }

  _bind() {
    this.root.addEventListener('click', (e) => this._onClick(e));
    this.root.addEventListener('change', (e) => this._onChange(e));
    this.root.addEventListener('input', (e) => this._onInput(e));
  }

  _initCharacter() {
    const { engine, hero } = createCharacterEngine(this.characterId, this.level, this.seed);
    this.engine = engine;
    this.hero = hero;
    this.skills = getCharacterSkillOptions(this.characterId);
    const first = this.skills.active[0] || this.skills.ultimate[0];
    this.skillId = this.skillId || first?.id || null;
  }

  _reloadCharacter(id = this.characterId, level = this.level) {
    this.characterId = id;
    this.level = Math.max(1, Math.floor(level || 1));
    const { engine, hero } = createCharacterEngine(this.characterId, this.level, this.seed);
    this.engine = engine;
    this.hero = hero;
    this.skills = getCharacterSkillOptions(this.characterId);
    if (!this.skills.active.concat(this.skills.ultimate).some((s) => s.id === this.skillId)) {
      this.skillId = this.skills.active[0]?.id || this.skills.ultimate[0]?.id || null;
    }
  }

  get skill() {
    return this.skillId ? SKILLS_MAP[this.skillId] || null : null;
  }

  get effective() {
    return this.hero ? effectiveSkill(this.hero, this.skill) : this.skill;
  }

  get attackerStats() {
    if (this.attackerMode === 'custom') return this.customAttacker;
    return this.engine.stats.getHeroStats(this.hero.id) || this.customAttacker;
  }

  get targetStats() {
    if (this.targetMode === 'character') {
      const { engine, hero } = createCharacterEngine(this.targetCharacter, this.level, this.seed);
      return engine.stats.getHeroStats(hero.id);
    }
    if (this.targetMode === 'enemy' || this.targetMode === 'boss') {
      return buildTargetStats(this.targetMode, {
        stage: this.targetStage,
        enemyClass: this.targetClass,
        seed: this.seed,
      });
    }
    return this.targetOverrides;
  }

  targetHpValue() {
    if (this.targetMode === 'dummy') return Number(this.targetHp) || this.targetStats.maxHp || 100000;
    return this.targetStats.maxHp || 100000;
  }

  _skillOptionsHtml(selected, { includeNone = false } = {}) {
    const list = [...this.skills.active, ...this.skills.ultimate];
    const opts = list.map((s) => `<option value="${s.id}" ${s.id === selected ? 'selected' : ''}>${esc(s.name)}（${s.type === 'ultimate' ? '终极' : '主动'}）</option>`).join('');
    return `${includeNone ? '<option value="">不使用技能（普通攻击）</option>' : ''}${opts}`;
  }

  _seedField() {
    return `<label class="field"><span>随机种子</span><input data-cfg="seed" type="number" value="${this.seed}"></label>`;
  }

  _trialsField() {
    return `<label class="field"><span>模拟次数</span><select data-cfg="trials">${[1, 100, 1000, 10000].map((n) => `<option ${n === this.trials ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  }

  _targetPanel() {
    const presets = TARGET_PRESETS.map((p) => `<option value="${p.id}" ${p.id === this.targetMode ? 'selected' : ''}>${p.label}</option>`).join('');
    const stats = this.targetStats;
    return `<div class="panel-block">
      <div class="panel-title">目标配置</div>
      <div class="grid-2">
        <label class="field"><span>目标类型</span><select data-cfg="targetMode">${presets}</select></label>
        ${this.targetMode === 'enemy' || this.targetMode === 'boss' ? `
          <label class="field"><span>关卡</span><input data-cfg="targetStage" type="number" min="1" value="${this.targetStage}"></label>
          <label class="field"><span>敌人职业</span><select data-cfg="targetClass">${['bruiser', 'vanguard', 'assassin', 'arcanist', 'acolyte', 'warlord'].map((c) => `<option ${c === this.targetClass ? 'selected' : ''}>${c}</option>`).join('')}</select></label>` : ''}
        ${this.targetMode === 'character' ? `<label class="field"><span>目标角色</span><select data-cfg="targetCharacter">${CHARACTER_LIST.map((c) => `<option value="${c.id}" ${c.id === this.targetCharacter ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="stat-row"><span>最大生命</span><b>${formatNum(stats.maxHp, 0)}</b><span>物抗</span><b>${formatNum(stats.def, 0)}</b><span>魔抗</span><b>${formatNum(stats.magicDef, 0)}</b></div>
      <div class="stat-row"><span>效果抵抗</span><b>${formatPct(stats.effectResist || 0)}</b><span>控制抗性</span><b>${formatPct(stats.controlResist || 0)}</b></div>
      ${this.targetMode === 'dummy' ? `
        <div class="grid-2">
          <label class="field"><span>木桩生命</span><input data-cfg="targetHp" type="number" value="${this.targetHp}"></label>
          <label class="field"><span>初始护盾</span><input data-cfg="targetShield" type="number" value="${this.targetShield}"></label>
          <label class="field"><span>物抗</span><input data-cfg="targetDef" type="number" value="${stats.def}"></label>
          <label class="field"><span>魔抗</span><input data-cfg="targetMagicDef" type="number" value="${stats.magicDef}"></label>
          <label class="field"><span>效果抵抗</span><input data-cfg="targetEffectResist" type="number" step="0.01" value="${stats.effectResist || 0}"></label>
          <label class="field"><span>控制抗性</span><input data-cfg="targetControlResist" type="number" step="0.01" value="${stats.controlResist || 0}"></label>
        </div>` : ''}
    </div>`;
  }

  _attackerPanel() {
    const chars = getCharacterOptions();
    return `<div class="panel-block">
      <div class="panel-title">攻击者配置</div>
      <div class="seg">
        <button class="seg-btn ${this.attackerMode === 'character' ? 'active' : ''}" data-set="attackerMode" data-value="character">真实角色</button>
        <button class="seg-btn ${this.attackerMode === 'custom' ? 'active' : ''}" data-set="attackerMode" data-value="custom">自定义属性</button>
      </div>
      ${this.attackerMode === 'character' ? `
        <div class="grid-2">
          <label class="field"><span>角色</span><select data-cfg="characterId">${chars.map((c) => `<option value="${c.id}" ${c.id === this.characterId ? 'selected' : ''}>${esc(c.name)}（${esc(c.role)}）</option>`).join('')}</select></label>
          <label class="field"><span>等级</span><input data-cfg="level" type="number" min="1" max="999" value="${this.level}"></label>
        </div>
        <div class="stat-row"><span>物攻</span><b>${formatNum(this.attackerStats.atk, 0)}</b><span>法伤</span><b>${formatNum(this.attackerStats.magicAtk, 0)}</b><span>暴击</span><b>${formatPct(this.attackerStats.critRate || 0)}</b></div>
        <div class="stat-row"><span>爆伤</span><b>${formatPct(this.attackerStats.critDmg || 1.5)}</b><span>穿透</span><b>${formatPct(this.attackerStats.armorPen || 0)}</b></div>
      ` : `
        <div class="custom-stats">
          ${COMBAT_STAT_LIST.filter((s) => ['atk', 'magicAtk', 'critRate', 'critDmg', 'armorPen', 'effectHit', 'effectResist', 'controlPower', 'controlResist', 'controlDurationBonus', 'controlDurationReduction', 'dotDamageBonus', 'dotDamageReduction', 'shieldPower', 'healPower', 'cdr'].includes(s.id)).map((s) => `
            <label class="field compact"><span>${esc(s.name)}<small>${s.id}</small></span>
              <input data-custom="${s.id}" type="number" step="${s.valueType === 'percent' ? '0.01' : '1'}" value="${this.customAttacker[s.id] ?? s.defaultValue}">
            </label>`).join('')}
        </div>`}
      <label class="field"><span>技能</span><select data-cfg="skillId">${this._skillOptionsHtml(this.skillId, { includeNone: true })}</select></label>
      <label class="field"><span>倍率覆盖（留空使用技能真实倍率）</span><input data-cfg="skillMultiplier" type="number" step="0.05" placeholder="${this.effective?.damageMultiplier ?? 1}" value="${this.skillMultiplier}"></label>
      <div class="grid-2">${this._seedField()}${this._trialsField()}</div>
    </div>`;
  }

  _metric(label, value, hint = '') {
    return `<div class="metric"><span>${esc(label)}</span><b>${value}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
  }

  _table(headers, rows) {
    return `<div class="table-wrap"><table class="lab-table"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  _currentSkillWithOverride() {
    const sk = this.effective;
    if (!sk) return null;
    const mul = Number(this.skillMultiplier);
    if (Number.isFinite(mul) && mul > 0) return { ...sk, damageMultiplier: mul };
    return sk;
  }

  _runDamageResult() {
    const skill = this._currentSkillWithOverride();
    const target = this.targetStats;
    return runDamage({
      attacker: this.attackerStats,
      target,
      skill,
      seed: Number(this.seed) || 1,
      trials: Math.max(1, Number(this.trials) || 1),
      targetHp: this.targetHpValue(),
      shield: Number(this.targetShield) || 0,
    });
  }

  render() {
    this.root.innerHTML = `
      <header class="lab-header">
        <div class="brand"><span class="brand-mark">CL</span><div><h1>Combat Lab</h1><small>RPG 战斗机制可视化测试台 · v${GAME_VERSION}</small></div></div>
        <div class="header-actions">
          <input id="preset-name" class="preset-input" placeholder="预设名称">
          <button class="btn" data-action="save-preset">保存预设</button>
          <button class="btn" data-action="load-preset">加载</button>
          <button class="btn" data-action="export-preset">导出预设</button>
          <button class="btn" data-action="import-preset">导入</button>
          <button class="btn" data-action="reset-cfg">恢复默认</button>
          <button class="btn primary" data-action="export-result">导出结果</button>
        </div>
      </header>
      <nav class="module-tabs">${MODULES.map((m) => `<button class="module-tab ${m.id === this.module ? 'active' : ''}" data-module="${m.id}">${m.label}</button>`).join('')}</nav>
      <main class="lab-layout">
        <aside class="lab-col left" id="lab-left"></aside>
        <section class="lab-col center" id="lab-center"></section>
        <aside class="lab-col right" id="lab-right"></aside>
      </main>
      <footer class="lab-footer" id="lab-footer">
        <div class="panel-title">事件 / 公式记录</div>
        <div id="lab-log" class="lab-log">暂无记录</div>
      </footer>`;
    this._renderModule();
  }

  _renderModule() {
    const left = this.root.querySelector('#lab-left');
    const center = this.root.querySelector('#lab-center');
    const right = this.root.querySelector('#lab-right');
    const footer = this.root.querySelector('#lab-log');
    if (!left || !center || !right) return;
    const m = this.module;
    if (m === 'damage') this._renderDamage(left, center, right, footer);
    else if (m === 'multi') this._renderMulti(left, center, right, footer);
    else if (m === 'dot') this._renderDot(left, center, right, footer);
    else if (m === 'heal') this._renderHeal(left, center, right, footer);
    else if (m === 'shield') this._renderShield(left, center, right, footer);
    else if (m === 'status') this._renderStatus(left, center, right, footer);
    else if (m === 'modifier') this._renderModifier(left, center, right, footer);
    else if (m === 'resource') this._renderResource(left, center, right, footer);
    else if (m === 'character') this._renderCharacter(left, center, right, footer);
    else if (m === 'battle') this._renderBattle(left, center, right, footer);
    else if (m === 'compare') this._renderCompare(left, center, right, footer);
    else if (m === 'curve') this._renderCurve(left, center, right, footer);
    else if (m === 'log') this._renderLog(left, center, right, footer);
  }

  _renderDamage(left, center, right, footer) {
    const r = this.result?.mode === 'damage' ? this.result : this._runDamageResult();
    this.result = r;
    left.innerHTML = `${this._attackerPanel()}<button class="btn primary wide" data-action="run">重新计算</button>`;
    right.innerHTML = `${this._targetPanel()}<button class="btn wide" data-action="run">重新计算</button>`;
    const b = r.pipeline || {};
    center.innerHTML = `
      <div class="result-head"><h2>直接伤害</h2><span class="pill">真实 calcDamage</span></div>
      <div class="metrics">
        ${this._metric('非暴击', formatNum(r.nonCrit.damage, 0))}
        ${this._metric('暴击', formatNum(r.crit.damage, 0))}
        ${this._metric('理论期望', formatNum(r.expected, 1))}
        ${this._metric('实测均值', formatNum(r.stats.mean, 1), `${r.stats.n} 次`)}
        ${this._metric('P5 / P95', `${formatNum(r.stats.p5, 0)} / ${formatNum(r.stats.p95, 0)}`)}
        ${this._metric('暴击率', formatPct(r.critRateSample), `理论 ${formatPct(r.options.critRate ?? b.critRate ?? 0)}`)}
      </div>
      <div class="chart-card"><div class="panel-title">伤害对比</div>
        ${svgBars([{ label: '非暴击', value: r.nonCrit.damage, color: '#64748b' }, { label: '暴击', value: r.crit.damage, color: '#f59e0b' }, { label: '期望', value: r.expected, color: '#38bdf8' }], { width: 360, height: 150, label: 'damage compare' })}
      </div>
      <div class="chart-card"><div class="panel-title">伤害分布（${r.stats.n} 次）</div>
        ${svgBars(histogram(r.samples, 12).map((h) => ({ label: `${formatNum(h.from, 0)}~${formatNum(h.to, 0)}`, value: h.count })), { width: 420, height: 150, color: '#a78bfa', label: 'damage histogram' })}
      </div>
      <div class="chart-card"><div class="panel-title">计算过程</div>
        ${this._table(['阶段', '数值'], [
          ['攻击面板', `${b.attackStat ?? '—'}（${b.damageType ?? ''}）`],
          ['技能/防御系数', `×${r.options.skillMultiplier} + def×${r.options.defScaling}`],
          ['原始伤害', formatNum(b.rawAtk, 1)],
          ['穿甲后有效防御', `${formatNum(b.effectiveDef, 1)}（穿透 ${formatPct(b.armorPenTotal || 0)}）`],
          ['防御减伤', formatPct(b.mitigation || 0)],
          ['固定减伤', formatPct(b.dmgReduction || 0)],
          ['防御后伤害', formatNum(b.afterDef, 1)],
          ['暴击/浮动/DAMAGE_SCALE', `×${b.critMul ?? 1} × ${b.variance?.toFixed?.(3) ?? '—'} × ${b.damageScale ?? 0.17}`],
          ['最终伤害', formatNum(b.finalDamage ?? r.nonCrit.damage, 0)],
        ])}
      </div>
      <div class="chart-card"><div class="panel-title">目标结算</div>
        ${this._table(['项', '值'], [
          ['目标生命', formatNum(r.target.maxHp, 0)],
          ['护盾吸收', formatNum(r.target.absorbed, 0)],
          ['实际生命损失', formatNum(r.target.maxHp - r.target.hpAfter, 0)],
          ['溢出伤害', formatNum(r.target.overflow, 0)],
        ])}
      </div>`;
    footer.textContent = `公式：calcDamage | 目标：${this.targetMode} | 技能：${r.skill?.name || '普通攻击'} | seed=${this.seed}`;
  }

  _renderMulti(left, center, right, footer) {
    const skill = this._currentSkillWithOverride();
    const r = runMultiHit({
      attacker: this.attackerStats,
      target: this.targetStats,
      skill,
      hits: Number(this.hits) || 1,
      seed: Number(this.seed) || 1,
      targetHp: this.targetHpValue(),
      shield: Number(this.targetShield) || 0,
      stopOnDeath: true,
    });
    left.innerHTML = `${this._attackerPanel()}
      <div class="panel-block"><div class="panel-title">多段参数</div>
        <label class="field"><span>段数</span><input data-cfg="hits" type="number" min="1" max="30" value="${this.hits}"></label>
        <div class="hint">每段独立暴击与随机浮动；目标死亡后停止剩余段（与真实战斗一致）。</div>
      </div>
      <button class="btn primary wide" data-action="run">重新计算</button>`;
    right.innerHTML = this._targetPanel();
    center.innerHTML = `
      <div class="result-head"><h2>多段攻击</h2><span class="pill">${r.rows.filter((x) => !x.skipped).length} 段</span></div>
      <div class="metrics">
        ${this._metric('总伤害', formatNum(r.total, 0))}
        ${this._metric('平均单段', formatNum(r.stats.mean, 1))}
        ${this._metric('最高/最低', `${formatNum(r.stats.max, 0)} / ${formatNum(r.stats.min, 0)}`)}
        ${this._metric('暴击段数', `${r.critCount}`)}
        ${this._metric('至少一次暴击', r.anyCrit ? '是' : '否')}
        ${this._metric('全部暴击', r.allCrit ? '是' : '否')}
      </div>
      <div class="chart-card"><div class="panel-title">每段伤害</div>
        ${svgBars(r.rows.filter((x) => !x.skipped).map((x) => ({ label: `#${x.hit}`, value: x.damage, color: x.isCrit ? '#f59e0b' : '#60a5fa' })), { width: 420, height: 160, label: 'multi hit' })}
      </div>
      <div class="chart-card"><div class="panel-title">逐段明细</div>
        ${this._table(['段', '伤害', '暴击', '护盾吸收', '生命损失', '剩余生命'], r.rows.map((x) => [x.hit, x.skipped ? '跳过' : formatNum(x.damage, 0), x.isCrit ? '●' : '—', formatNum(x.absorbed || 0, 0), formatNum(x.hpLoss || 0, 0), formatNum(x.hpAfter ?? 0, 0)]))}
      </div>
      <div class="hint">验证点：多段不重复获得行动级 EP/资源（完整战斗日志可核对）；控制判定次数以技能真实配置为准。</div>`;
    footer.textContent = `多段：hits=${r.rows.length}，总伤害=${formatNum(r.total, 0)}，seed=${this.seed}`;
  }

  _renderDot(left, center, right, footer) {
    const statuses = getStatusOptions().filter((s) => s.category === STATUS_CATEGORIES.DOT);
    const r = simulateDot({
      statusId: this.dotStatus,
      stacks: Number(this.dotStacks) || 1,
      duration: Number(this.dotDuration) || 1,
      casterStats: this.attackerStats,
      targetStats: this.targetStats,
      targetMaxHp: this.targetHpValue(),
      targetHp: this.targetHpValue(),
      dotMultiplier: this.dotMultiplier === '' ? null : Number(this.dotMultiplier),
      turns: Math.max(1, Number(this.dotTurns) || 1),
      seed: Number(this.seed) || 1,
    });
    left.innerHTML = `<div class="panel-block"><div class="panel-title">DoT 配置</div>
      <label class="field"><span>状态</span><select data-cfg="dotStatus">${statuses.map((s) => `<option value="${s.id}" ${s.id === this.dotStatus ? 'selected' : ''}>${esc(s.name)}（${s.id}）</option>`).join('')}</select></label>
      <div class="grid-2">
        <label class="field"><span>层数</span><input data-cfg="dotStacks" type="number" min="1" max="20" value="${this.dotStacks}"></label>
        <label class="field"><span>持续回合</span><input data-cfg="dotDuration" type="number" min="1" max="20" value="${this.dotDuration}"></label>
        <label class="field"><span>每层倍率覆盖</span><input data-cfg="dotMultiplier" type="number" step="0.05" placeholder="${r.config?.effects?.[0]?.baseMultiplier ?? ''}" value="${this.dotMultiplier}"></label>
        <label class="field"><span>观察回合</span><input data-cfg="dotTurns" type="number" min="1" max="30" value="${this.dotTurns}"></label>
      </div>
      <div class="hint">使用 StatusSystem.processTurnStart 真实结算；DoT 无视防御，按 DAMAGE_SCALE + 持续伤害加成/减免计算。</div>
    </div>${this._attackerPanel()}`;
    right.innerHTML = this._targetPanel();
    center.innerHTML = `
      <div class="result-head"><h2>持续伤害 · ${esc(r.config?.name || r.statusId)}</h2><span class="pill">逐回合</span></div>
      <div class="metrics">
        ${this._metric('累计伤害', formatNum(r.total, 0))}
        ${this._metric('剩余生命', formatNum(r.targetHpAfter, 0))}
        ${this._metric('最终层数', `${r.finalStatuses?.[0]?.stacks || 0}`)}
        ${this._metric('最终剩余回合', `${r.finalStatuses?.[0]?.remainingTurns || 0}`)}
      </div>
      <div class="chart-card"><div class="panel-title">每回合伤害 / 累计</div>
        ${svgLine(r.ticks.map((t) => ({ x: t.turn, y: t.amount })), { width: 420, height: 170, color: '#f97316', label: 'dot per turn' })}
      </div>
      <div class="chart-card"><div class="panel-title">生命变化</div>
        ${svgLine(r.ticks.map((t) => ({ x: t.turn, y: t.hp })), { width: 420, height: 170, color: '#38bdf8', label: 'target hp' })}
      </div>
      <div class="chart-card">${this._table(['回合', '层数', '剩余', '本回合伤害', '累计', '生命'], r.ticks.map((t) => [t.turn, t.stacks, t.remainingTurns, formatNum(t.amount, 0), formatNum(t.total, 0), formatNum(t.hp, 0)]))}</div>
      <div class="hint">可对比：立即引爆 / 继续叠层 / 高层数短持续 / 低层数长持续；修改层数、持续回合或倍率即可复现。</div>`;
    footer.textContent = `DoT：${r.statusId}，stacks=${this.dotStacks}，duration=${this.dotDuration}，总伤害=${formatNum(r.total, 0)}`;
  }

  _renderHeal(left, center, right, footer) {
    const healSkills = [...this.skills.active, ...this.skills.ultimate].filter((s) => (s.healAtkMultiplier || 0) > 0 || (s.healMaxHpRatio || 0) > 0);
    const r = runHeal({
      caster: this.attackerStats,
      target: this.targetStats,
      skill: this.effective,
      seed: Number(this.seed) || 1,
      targetHp: this.targetHpValue(),
      missingHp: Number(this.targetHpValue()) * 0.5,
    });
    left.innerHTML = `${this._attackerPanel()}
      <div class="panel-block"><div class="panel-title">治疗参数</div>
        <div class="hint">当前技能：${esc(this.effective?.name || '—')}；无治疗字段时可选择治疗技能。</div>
        <label class="field"><span>缺失生命</span><input data-cfg="targetHp" type="number" value="${this.targetHpValue()}"></label>
      </div>
      <button class="btn primary wide" data-action="run">重新计算</button>`;
    right.innerHTML = this._targetPanel();
    center.innerHTML = `
      <div class="result-head"><h2>治疗</h2><span class="pill">真实 calcHeal</span></div>
      <div class="metrics">
        ${this._metric('理论治疗', formatNum(r.result.amount, 0))}
        ${this._metric('有效治疗', formatNum(r.effective, 0))}
        ${this._metric('过量治疗', formatNum(r.overheal, 0))}
        ${this._metric('治疗效率', formatPct(r.efficiency))}
        ${this._metric('治疗暴击', r.result.isCrit ? '是' : '否')}
      </div>
      <div class="chart-card"><div class="panel-title">治疗拆分</div>
        ${this._table(['项', '值'], [
          ['施法者治疗攻击', formatNum(r.result.breakdown?.healAtk || 0, 0)],
          ['攻击倍率部分', formatNum(r.result.breakdown?.fromAtk || 0, 1)],
          ['目标生命比例部分', formatNum(r.result.breakdown?.fromMaxHp || 0, 1)],
          ['治疗强度', formatPct((r.result.breakdown?.powerMul || 1) - 1)],
          ['暴击倍率', `×${r.result.breakdown?.critMul || 1}`],
        ])}
      </div>
      <div class="chat-card hint">治疗效率 = 有效治疗 / 理论治疗；理论为 0 时按 0 安全处理。持续治疗请在完整战斗或 DoT 面板观察 HoT。</div>`;
    footer.textContent = `治疗：${this.effective?.name || '—'}，有效 ${formatNum(r.effective, 0)} / 理论 ${formatNum(r.result.amount, 0)}`;
  }

  _renderShield(left, center, right, footer) {
    const r = runShield({ caster: this.attackerStats, target: this.targetStats, skill: this.effective });
    const hits = [];
    let hp = this.targetHpValue();
    let sh = r.cappedAmount;
    const atk = Number(this.targetStats.atk) || 500;
    for (let i = 1; i <= 8; i++) {
      const incoming = Math.max(1, Math.round(atk * 1.2));
      const absorbed = Math.min(sh, incoming);
      const loss = Math.min(hp, incoming - absorbed);
      sh -= absorbed;
      hp = Math.max(0, hp - loss);
      hits.push({ i, incoming, absorbed, loss, shield: sh, hp });
      if (hp <= 0) break;
    }
    left.innerHTML = `${this._attackerPanel()}<div class="panel-block"><div class="panel-title">护盾参数</div>
      <div class="hint">护盾量取自技能 shield 效果，使用真实 calcShieldAmount；上限为目标最大生命（游戏规则）。</div>
      <div class="stat-row"><span>护盾强度</span><b>${formatPct(this.attackerStats.shieldPower || 0)}</b></div>
    </div>`;
    right.innerHTML = this._targetPanel();
    center.innerHTML = `
      <div class="result-head"><h2>护盾与承伤</h2><span class="pill">真实护盾公式</span></div>
      <div class="metrics">
        ${this._metric('初始护盾', formatNum(r.cappedAmount, 0))}
        ${this._metric('护盾强度', formatPct(r.shieldPower))}
        ${this._metric('上限', formatNum(r.cap, 0))}
        ${this._metric('承伤次数', `${hits.length}`)}
      </div>
      <div class="chart-card"><div class="panel-title">生命 / 护盾堆叠</div>
        ${svgLine(hits.map((h) => ({ x: h.i, y: h.shield })), { width: 420, height: 150, color: '#38bdf8', label: 'shield' })}
      </div>
      <div class="chart-card">${this._table(['受击', '伤害', '护盾吸收', '生命损失', '剩余护盾', '剩余生命'], hits.map((h) => [h.i, h.incoming, h.absorbed, h.loss, formatNum(h.shield, 0), formatNum(h.hp, 0)]))}</div>
      <div class="hint">当前为 1.2×目标物攻的固定受击模拟；减伤上限/护盾上限均读取真实规则。</div>`;
    footer.textContent = `护盾：${formatNum(r.cappedAmount, 0)}（强度 ${formatPct(r.shieldPower)}）`;
  }

  _renderStatus(left, center, right, footer) {
    const statuses = getStatusOptions();
    const cfg = getStatusConfig(this.statusId);
    const theoretical = theoreticalStatusChance(this.statusId, this.attackerStats, this.targetStats, this.statusBaseChance === '' ? null : Number(this.statusBaseChance));
    const durationTheory = theoreticalControlDuration(this.statusId, Number(this.statusDuration) || cfg?.duration || 1, this.attackerStats, this.targetStats);
    const r = simulateStatusApply({
      statusId: this.statusId,
      baseChance: this.statusBaseChance === '' ? null : Number(this.statusBaseChance),
      duration: this.statusDuration === '' ? null : Number(this.statusDuration),
      casterStats: this.attackerStats,
      targetStats: this.targetStats,
      immunities: this.statusImmunity ? [this.statusImmunity] : [],
      iterations: Math.max(1, Number(this.statusIterations) || 1),
      seed: Number(this.seed) || 1,
      timelineTurns: 8,
    });
    left.innerHTML = `<div class="panel-block"><div class="panel-title">状态配置</div>
      <label class="field"><span>状态</span><select data-cfg="statusId">${statuses.map((s) => `<option value="${s.id}" ${s.id === this.statusId ? 'selected' : ''}>${esc(s.name)}（${s.category}）</option>`).join('')}</select></label>
      <div class="grid-2">
        <label class="field"><span>基础概率覆盖</span><input data-cfg="statusBaseChance" type="number" step="0.05" placeholder="${cfg?.baseChance ?? 1}" value="${this.statusBaseChance}"></label>
        <label class="field"><span>持续回合覆盖</span><input data-cfg="statusDuration" type="number" min="1" placeholder="${cfg?.duration ?? 1}" value="${this.statusDuration}"></label>
        <label class="field"><span>模拟次数</span><select data-cfg="statusIterations">${[100, 1000, 10000].map((n) => `<option ${n === this.statusIterations ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="field"><span>免疫状态 ID</span><input data-cfg="statusImmunity" placeholder="如 freeze" value="${this.statusImmunity}"></label>
      </div>
    </div>${this._attackerPanel()}`;
    right.innerHTML = this._targetPanel();
    center.innerHTML = `
      <div class="result-head"><h2>异常状态 · ${esc(cfg?.name || this.statusId)}</h2><span class="pill">${esc(cfg?.category || '')}</span></div>
      <div class="metrics">
        ${this._metric('理论概率', formatPct(theoretical.finalChance), `无抗性 ${formatPct(theoretical.rawNoResist)}`)}
        ${this._metric('实测成功', formatPct(r.successRate), `${r.success}/${r.iterations}`)}
        ${this._metric('抵抗', formatPct(r.resistRate))}
        ${this._metric('免疫', formatPct(r.immuneRate))}
        ${this._metric('平均持续', `${r.avgDuration.toFixed(2)} 回合`, `理论 ${durationTheory}`)}
      </div>
      <div class="chart-card"><div class="panel-title">理论 vs 实测</div>
        ${svgBars([{ label: '理论', value: theoretical.finalChance * 100, color: '#38bdf8' }, { label: '实测', value: r.successRate * 100, color: '#4ade80' }, { label: '抵抗', value: r.resistRate * 100, color: '#f59e0b' }], { width: 360, height: 140, label: 'status chance' })}
      </div>
      <div class="chart-card"><div class="panel-title">示例时间轴</div>
        ${r.timelines.length ? `<div class="timeline">${r.timelines[0].timeline.map((t) => `<span class="tl-turn ${t.skip ? 'skip' : ''}" title="${esc(t.statuses.join(','))}">T${t.turn}<b>${t.skip ? '跳过' : '行动'}</b></span>`).join('')}</div>` : '<div class="empty">无时间轴</div>'}
      </div>
      <div class="chart-card">${this._table(['结果', '次数', '占比'], [
        ['成功', r.success, formatPct(r.successRate)],
        ['抵抗', r.resisted, formatPct(r.resistRate)],
        ['免疫', r.immune, formatPct(r.immuneRate)],
        ['失败掷骰', r.failed, formatPct(r.failRate)],
      ])}</div>
      <div class="hint">时间轴使用真实 StatusSystem 逐回合 processTurnEnd；硬控成功后会施加 1 回合控制保护，防止无限控制。</div>`;
    footer.textContent = `状态：${this.statusId}，实测 ${formatPct(r.successRate)} vs 理论 ${formatPct(theoretical.finalChance)}，seed=${this.seed}`;
  }

  _renderModifier(left, center, right, footer) {
    const statuses = getStatusOptions().filter((s) => s.category === 'buff' || s.category === 'debuff');
    const r = simulateModifiers({
      statusIds: this.modifierStatuses,
      casterStats: this.attackerStats,
      targetStats: this.targetStats,
      seed: Number(this.seed) || 1,
      damageSkill: this.effective,
    });
    left.innerHTML = `<div class="panel-block"><div class="panel-title">状态组合</div>
      <div class="chips">${statuses.map((s) => `<button class="chip ${this.modifierStatuses.includes(s.id) ? 'active' : ''}" data-toggle-status="${s.id}">${esc(s.name)}</button>`).join('')}</div>
      <div class="hint">点击切换增益/减益；使用真实 StatusSystem 叠加与上限截断。</div>
    </div>${this._attackerPanel()}`;
    right.innerHTML = this._targetPanel();
    const mods = Object.entries(r.modifiers).filter(([k, v]) => typeof v === 'number' && v !== 0);
    center.innerHTML = `
      <div class="result-head"><h2>增益 / 减益</h2><span class="pill">真实状态修正</span></div>
      <div class="metrics">
        ${this._metric('生效状态', `${r.statuses.length}`)}
        ${this._metric('基础伤害', formatNum(r.baselineDamage || 0, 0))}
        ${this._metric('修正后伤害', formatNum(r.modifiedDamage || 0, 0))}
        ${this._metric('伤害变化', `${(r.damageDelta || 0) >= 0 ? '+' : ''}${formatNum(r.damageDelta || 0, 0)}`)}
      </div>
      <div class="chart-card"><div class="panel-title">有效修正</div>
        ${this._table(['修正', '值'], mods.map(([k, v]) => [k, formatPct(v)]))}
      </div>
      <div class="chart-card"><div class="panel-title">属性变化</div>
        ${this._table(['属性', '基础', '修正后'], ['atk', 'magicAtk', 'def', 'magicDef', 'critRate', 'dmgReduction'].map((k) => [k, formatNum(r.baseStats[k] || 0, 2), formatNum(r.modifiedStats[k] || 0, 2)]))}
      </div>`;
    footer.textContent = `状态修正：${this.modifierStatuses.join(', ') || '无'}`;
  }

  _renderResource(left, center, right, footer) {
    const chars = getCharacterOptions();
    const r = simulateResources({
      characterId: this.characterId,
      actions: this.resourceActions.split(',').map((x) => x.trim()).filter(Boolean),
      seed: Number(this.seed) || 1,
    });
    left.innerHTML = `<div class="panel-block"><div class="panel-title">资源循环</div>
      <label class="field"><span>角色</span><select data-cfg="characterId">${chars.map((c) => `<option value="${c.id}" ${c.id === this.characterId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>行动序列（逗号分隔）</span><input data-cfg="resourceActions" value="${esc(this.resourceActions)}" placeholder="basic,skill:0,skill:1,ultimate"></label>
      <div class="hint">资源：${esc(r.config?.name || '无')}（0..${r.config?.max ?? 0}）；EP 0..100。使用真实 gain/consume API。</div>
      <button class="btn primary wide" data-action="run">重新计算</button>
    </div>`;
    right.innerHTML = `<div class="panel-block"><div class="panel-title">当前角色资源</div>
      <div class="stat-row"><span>职业资源</span><b>${esc(r.config?.name || '—')}</b></div>
      <div class="stat-row"><span>上限</span><b>${r.config?.max ?? 0}</b></div>
      <div class="stat-row"><span>EP 上限</span><b>100</b></div></div>`;
    center.innerHTML = `
      <div class="result-head"><h2>职业资源与 EP</h2><span class="pill">真实 BattleEffects</span></div>
      <div class="metrics">
        ${this._metric('最终资源', `${r.final.resource}/${r.config?.max ?? 0}`)}
        ${this._metric('最终 EP', `${r.final.ep}/100`)}
        ${this._metric('行动数', `${r.rows.length}`)}
      </div>
      <div class="chart-card"><div class="panel-title">资源阶梯</div>
        ${svgLine(r.rows.map((x, i) => ({ x: i + 1, y: x.after.resource })), { width: 420, height: 150, color: '#38bdf8', label: 'resource' })}
      </div>
      <div class="chart-card"><div class="panel-title">EP 阶梯</div>
        ${svgLine(r.rows.map((x, i) => ({ x: i + 1, y: x.after.ep })), { width: 420, height: 150, color: '#f59e0b', label: 'ep' })}
      </div>
      <div class="chart-card">${this._table(['行动', '资源', 'EP', '说明'], r.rows.map((x) => [esc(x.action), `${x.before.resource}→${x.after.resource}`, `${x.before.ep}→${x.after.ep}`, esc(x.note)]))}</div>
      <div class="hint">检查：资源不为负、不超过上限、EP 不超过 100；技能资源不足会显示释放失败原因。</div>`;
    footer.textContent = `资源：${r.characterId}，final=${r.final.resource}/${r.config?.max ?? 0}，EP=${r.final.ep}`;
  }

  _renderCharacter(left, center, right, footer) {
    const snap = heroSnapshot(this.engine, this.hero);
    const stats = snap.stats || {};
    const nodes = snap.tree || [];
    const skillOptions = [...this.skills.active, ...this.skills.ultimate];
    left.innerHTML = `<div class="panel-block"><div class="panel-title">角色</div>
      <label class="field"><span>角色</span><select data-cfg="characterId">${CHARACTER_LIST.map((c) => `<option value="${c.id}" ${c.id === this.characterId ? 'selected' : ''}>${esc(c.name)}（${esc(c.roleLabel || c.role)}）</option>`).join('')}</select></label>
      <label class="field"><span>等级</span><input data-cfg="level" type="number" min="1" max="999" value="${this.level}"></label>
      <div class="hint">${esc(snap.character?.description || '')}</div>
      <div class="stat-row"><span>职业资源</span><b>${esc(snap.character?.resourceConfig?.name || '—')}</b></div>
      <div class="stat-row"><span>伤害类型</span><b>${esc(snap.character?.damageType || '—')}</b></div>
    </div>
    <div class="panel-block"><div class="panel-title">技能等级</div>
      ${skillOptions.map((s) => `<label class="field inline"><span>${esc(s.name)}</span><input data-skill-level="${s.id}" type="number" min="1" max="10" value="${snap.hero.skillLevels?.[s.id] || 1}"></label>`).join('')}
    </div>`;
    right.innerHTML = `<div class="panel-block"><div class="panel-title">核心被动</div>
      <div class="passive-card"><b>${esc(snap.passive?.name || '—')}</b><p>${esc(snap.passive?.desc || '')}</p></div>
      <div class="hint">技能树节点：${nodes.length} 个；实际加点受点数/前置限制。</div>
    </div>`;
    center.innerHTML = `
      <div class="result-head"><h2>${esc(snap.character?.name || '')}</h2><span class="pill">Lv.${this.level}</span></div>
      <div class="metrics">
        ${this._metric('最大生命', formatNum(stats.maxHp, 0))}
        ${this._metric('物攻', formatNum(stats.atk, 0))}
        ${this._metric('法伤', formatNum(stats.magicAtk, 0))}
        ${this._metric('物抗', formatNum(stats.def, 0))}
        ${this._metric('魔抗', formatNum(stats.magicDef, 0))}
        ${this._metric('EP 上限', '100')}
      </div>
      <div class="chart-card"><div class="panel-title">技能树（前 60 节点，开发者强制加点）</div>
        <div class="tree-list">${nodes.slice(0, 60).map((n) => {
          const rank = snap.hero.talentRanks?.[n.id] || 0;
          const max = n.maxRank || 5;
          return `<div class="tree-node"><b>${esc(n.name || n.id)}</b><small>${esc(n.branch || '')} · ${esc(n.tier ? 'T' + n.tier : '')}</small>
            <div class="tree-actions"><button class="mini" data-talent-node="${n.id}" data-delta="-1">−</button><span>${rank}/${max}</span><button class="mini" data-talent-node="${n.id}" data-delta="1">+</button></div></div>`;
        }).join('')}</div>
        <div class="hint">强制加点仅作用于隔离测试实例，不写正式存档；正式限制仍由真实引擎决定。</div>
      </div>
      <div class="chart-card"><div class="panel-title">当前装备（只读）</div>
        ${this._table(['槽位', '装备', '强化'], Object.entries(snap.hero.equipment || {}).map(([slot, item]) => [slot, esc(item?.name || '—'), item?.enhanceLevel ? '+' + item.enhanceLevel : '—']))}
      </div>
      <div class="chart-card"><div class="panel-title">技能列表</div>
        ${this._table(['技能', '类型', 'Lv', '冷却', '倍率'], skillOptions.map((s) => [esc(s.name), s.type, snap.hero.skillLevels?.[s.id] || 1, s.cooldownTurns, s.damageMultiplier]))}
      </div>`;
    footer.textContent = `角色：${snap.character?.name || this.characterId}，Lv.${this.level}，树节点 ${nodes.length}`;
  }

  _renderBattle(left, center, right, footer) {
    const r = this.lastBattle;
    left.innerHTML = `<div class="panel-block"><div class="panel-title">完整战斗</div>
      <label class="field"><span>出战角色（留空=默认队伍）</span><select data-cfg="battleCharacter"><option value="">默认 4 人队伍</option>${CHARACTER_LIST.map((c) => `<option value="${c.id}" ${c.id === this.battleCharacter ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>关卡</span><input data-cfg="battleStage" type="number" min="1" value="${this.battleStage}"></label>
      <label class="field"><span>最大行动数</span><input data-cfg="battleMaxActions" type="number" min="1" max="500" value="${this.battleMaxActions}"></label>
      <div class="grid-2">${this._seedField()}</div>
      <div class="battle-controls">
        <button class="btn primary" data-action="start-battle">开始</button>
        <button class="btn" data-action="step-battle">单步 +5</button>
        <button class="btn" data-action="step-battle-1">+1</button>
        <button class="btn" data-action="stop-battle">停止</button>
      </div>
      <button class="btn primary wide" data-action="run-battle">运行至上限</button>
      <div class="hint">使用隔离 GameEngine + 真实 CombatSystem；开始后可单步推进。不启动正式循环、不写存档。</div>
    </div>`;
    right.innerHTML = `<div class="panel-block"><div class="panel-title">战斗状态</div>
      ${r ? `<div class="stat-row"><span>模拟时长</span><b>${r.seconds.toFixed(2)}s</b></div>
      <div class="stat-row"><span>行动数</span><b>${r.turns}</b></div>
      <div class="stat-row"><span>回合</span><b>${r.round}</b></div>
      <div class="stat-row"><span>会话</span><b>${this.battleSession ? '进行中' : '已结束'}</b></div>` : '<div class="hint">尚未运行</div>'}
    </div>`;
    center.innerHTML = `
      <div class="result-head"><h2>完整战斗模拟</h2><span class="pill">真实 CombatSystem</span></div>
      ${r ? `
      <div class="metrics">
        ${this._metric('行动数', `${r.turns}`)}
        ${this._metric('英雄存活', `${r.heroes.filter((h) => h.alive).length}/${r.heroes.length}`)}
        ${this._metric('日志事件', `${r.records.length}`)}
        ${this._metric('模拟时长', `${r.seconds.toFixed(1)}s`)}
      </div>
      <div class="chart-card"><div class="panel-title">英雄状态</div>
        ${this._table(['角色', 'HP', 'EP', '资源', '护盾'], r.heroes.map((h) => [esc(h.name), `${formatNum(h.hp, 0)}/${formatNum(h.maxHp, 0)}`, h.ep, h.resource, formatNum(h.shield, 0)]))}
      </div>
      <div class="chart-card"><div class="panel-title">统计</div>
        ${this._table(['角色', '伤害', '治疗', '承伤'], r.meters.map((m) => [esc(m.id), formatNum(m.damage, 0), formatNum(m.healing, 0), formatNum(m.taken, 0)]))}
      </div>
      <div class="chart-card"><div class="panel-title">最近事件</div><div class="log-lines">${r.logText.split('\n').slice(-50).map((line) => `<div>${esc(line)}</div>`).join('')}</div></div>
      ` : '<div class="empty">点击左侧“运行战斗”开始；结果会写入底部战斗日志。</div>'}`;
    footer.textContent = r ? `战斗：${r.turns} 行动，${r.records.length} 事件，seed=${this.seed}` : '完整战斗：未运行';
    if (r) this._renderLogLines(r.logText);
  }

  _renderCompare(left, center, right, footer) {
    const runA = this._compareSide(this.compareA);
    const runB = this._compareSide(this.compareB);
    const side = (key, data, label) => {
      const skills = getCharacterSkills(data.characterId).filter((s) => s.type !== 'passive');
      return `<div class="panel-block"><div class="panel-title">方案 ${label}</div>
      <label class="field"><span>角色</span><select data-compare="${key}.characterId">${CHARACTER_LIST.map((c) => `<option value="${c.id}" ${c.id === data.characterId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>等级</span><input data-compare="${key}.level" type="number" value="${data.level}"></label>
      <label class="field"><span>技能</span><select data-compare="${key}.skillId">${skills.map((s) => `<option value="${s.id}" ${s.id === data.skillId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      <div class="stat-row"><span>期望伤害</span><b>${formatNum((key === 'A' ? runA : runB).expected, 1)}</b></div></div>`;
    };
    left.innerHTML = side('A', this.compareA, 'A') + `<button class="btn primary wide" data-action="run-compare">对比</button>`;
    right.innerHTML = side('B', this.compareB, 'B');
    center.innerHTML = `
      <div class="result-head"><h2>A/B 对比</h2><span class="pill">同种子 ${this.seed}</span></div>
      <div class="metrics">
        ${this._metric('A 期望', formatNum(runA.expected, 1))}
        ${this._metric('B 期望', formatNum(runB.expected, 1))}
        ${this._metric('差值', `${(runB.expected - runA.expected >= 0 ? '+' : '')}${formatNum(runB.expected - runA.expected, 1)}`)}
        ${this._metric('百分比', `${runA.expected ? (((runB.expected / runA.expected) - 1) * 100).toFixed(1) : '—'}%`)}
      </div>
      <div class="chart-card"><div class="panel-title">A/B</div>
        ${svgBars([{ label: 'A', value: runA.expected, color: '#38bdf8' }, { label: 'B', value: runB.expected, color: '#f59e0b' }], { width: 360, height: 150, label: 'compare' })}
      </div>
      <div class="hint">A/B 使用同一目标与随机种子；不同技能会改变随机数消耗顺序，不保证逐事件对应。职业强度需结合治疗/承伤/控制指标，不能只看直接伤害。</div>`;
    footer.textContent = `A：${runA.skill?.name || '普攻'} ${formatNum(runA.expected, 1)} | B：${runB.skill?.name || '普攻'} ${formatNum(runB.expected, 1)}`;
  }

  _compareSide(cfg) {
    const { engine, hero } = createCharacterEngine(cfg.characterId, cfg.level, this.seed);
    const skills = getCharacterSkills(cfg.characterId).filter((s) => s.type !== 'passive');
    const skill = cfg.skillId ? skills.find((s) => s.id === cfg.skillId) : skills[0];
    const eff = effectiveSkill(hero, skill);
    const stats = engine.stats.getHeroStats(hero.id);
    return runDamage({
      attacker: stats,
      target: this.targetStats,
      skill: eff,
      seed: this.seed,
      trials: Math.min(1000, this.trials),
      targetHp: this.targetHpValue(),
      shield: this.targetShield,
    });
  }

  _renderCurve(left, center, right, footer) {
    const scan = scanAttribute({
      statId: this.curveStat,
      from: Number(this.curveFrom),
      to: Number(this.curveTo),
      step: Number(this.curveStep),
      attacker: this.attackerStats,
      target: this.targetStats,
      skill: this._currentSkillWithOverride(),
      seed: Number(this.seed) || 1,
      trials: Math.max(1, Number(this.curveTrials) || 1),
    });
    const heatRange = (id) => {
      if (id === 'critDmg') return [1.5, 3, 0.3];
      if (['critRate', 'armorPen', 'effectHit', 'effectResist', 'controlPower', 'controlResist', 'dotDamageBonus', 'dotDamageReduction', 'shieldPower', 'healPower', 'cdr'].includes(id)) return [0, 0.75, 0.15];
      return [0, 2000, 200];
    };
    const [xFrom, xTo, xStep] = heatRange(this.heatX);
    const [yFrom, yTo, yStep] = heatRange(this.heatY);
    const heat = scanHeatmap({
      xStat: this.heatX,
      yStat: this.heatY,
      xFrom, xTo, xStep,
      yFrom, yTo, yStep,
      attacker: this.attackerStats,
      target: this.targetStats,
      skill: this._currentSkillWithOverride(),
      seed: Number(this.seed) || 1,
      trials: 50,
    });
    left.innerHTML = `<div class="panel-block"><div class="panel-title">单属性扫描</div>
      <label class="field"><span>属性</span><select data-cfg="curveStat">${ATTR_OPTIONS.map((id) => `<option value="${id}" ${id === this.curveStat ? 'selected' : ''}>${esc(COMBAT_STAT_LIST.find((s) => s.id === id)?.name || id)}（${id}）</option>`).join('')}</select></label>
      <div class="grid-2">
        <label class="field"><span>起始</span><input data-cfg="curveFrom" type="number" value="${this.curveFrom}"></label>
        <label class="field"><span>结束</span><input data-cfg="curveTo" type="number" value="${this.curveTo}"></label>
        <label class="field"><span>步长</span><input data-cfg="curveStep" type="number" value="${this.curveStep}"></label>
        <label class="field"><span>采样次数</span><input data-cfg="curveTrials" type="number" value="${this.curveTrials}"></label>
      </div>
      <button class="btn primary wide" data-action="run-curve">扫描</button>
      <div class="panel-title" style="margin-top:8px">双变量热力图</div>
      <div class="grid-2">
        <label class="field"><span>X 轴</span><select data-cfg="heatX">${ATTR_OPTIONS.map((id) => `<option value="${id}" ${id === this.heatX ? 'selected' : ''}>${id}</option>`).join('')}</select></label>
        <label class="field"><span>Y 轴</span><select data-cfg="heatY">${ATTR_OPTIONS.map((id) => `<option value="${id}" ${id === this.heatY ? 'selected' : ''}>${id}</option>`).join('')}</select></label>
      </div>
    </div>`;
    right.innerHTML = this._targetPanel();
    const rows = scan.points.map((p, i) => {
      const prev = i > 0 ? scan.points[i - 1].y : null;
      return [formatNum(p.x, 2), formatNum(p.y, 1), prev === null ? '—' : formatNum(p.y - prev, 1)];
    });
    center.innerHTML = `
      <div class="result-head"><h2>属性曲线 · ${esc(this.curveStat)}</h2><span class="pill">边际收益</span></div>
      <div class="chart-card"><div class="panel-title">${esc(this.curveStat)} → 平均伤害</div>${svgLine(scan.points, { width: 440, height: 180, color: '#38bdf8', label: this.curveStat })}</div>
      <div class="chart-card"><div class="panel-title">二变量热力图（${esc(this.heatX)} × ${esc(this.heatY)}）</div>
        <div class="heatmap">${heat.cells.map((c) => `<span class="heat-cell" style="background:${heatColor(c.value, heat.max)}" title="${esc(this.heatX)}=${formatNum(c.x, 2)} / ${esc(this.heatY)}=${formatNum(c.y, 2)} → ${formatNum(c.value, 1)}"></span>`).join('')}</div>
        <div class="heat-legend"><span>低</span><i></i><span>高</span></div>
      </div>`;
    footer.textContent = `曲线：${this.curveStat}，${scan.points.length} 点，热力图 ${heat.xs.length}×${heat.ys.length}（${this.heatX} × ${this.heatY}）`;
  }

  _renderLog(left, center, right, footer) {
    const records = this.lastBattle?.records || [];
    const types = [...new Set(records.map((r) => r.eventType))];
    const filter = this.logFilter || '';
    const rows = records.filter((r) => !filter || r.eventType.includes(filter)).slice(-300);
    left.innerHTML = `<div class="panel-block"><div class="panel-title">过滤</div>
      <label class="field"><span>事件类型</span><select data-cfg="logFilter"><option value="">全部</option>${types.map((t) => `<option ${t === filter ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <div class="hint">记录来自隔离战斗的 EventBus；未运行完整战斗时为空。</div>
      <button class="btn wide" data-action="export-log">导出 TXT</button>
      <button class="btn wide" data-action="export-log-csv">导出 CSV</button>
    </div>`;
    right.innerHTML = `<div class="panel-block"><div class="panel-title">统计</div><div class="stat-row"><span>事件总数</span><b>${records.length}</b></div><div class="stat-row"><span>显示</span><b>${rows.length}</b></div></div>`;
    center.innerHTML = `<div class="result-head"><h2>战斗事件日志</h2><span class="pill">${records.length} 条</span></div>
      <div class="table-wrap"><table class="lab-table"><thead><tr><th>行动</th><th>事件</th><th>摘要</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r.actionIndex}</td><td>${esc(r.eventType)}</td><td>${esc(JSON.stringify(r.payload).slice(0, 220))}</td></tr>`).join('')}</tbody></table></div>`;
    footer.textContent = `日志：${records.length} 事件（最近 ${rows.length} 条）`;
  }

  _renderLogLines(text) {
    const el = this.root.querySelector('#lab-log');
    if (el) el.textContent = (text || '').split('\n').slice(-80).join('\n');
  }

  _onClick(e) {
    const tab = e.target.closest('[data-module]');
    if (tab) {
      this.module = tab.dataset.module;
      this.render();
      this.runCurrent();
      return;
    }
    const set = e.target.closest('[data-set]');
    if (set) {
      this[set.dataset.set] = set.dataset.value;
      this.render();
      this.runCurrent();
      return;
    }
    const toggle = e.target.closest('[data-toggle-status]');
    if (toggle) {
      const id = toggle.dataset.toggleStatus;
      this.modifierStatuses = this.modifierStatuses.includes(id)
        ? this.modifierStatuses.filter((x) => x !== id)
        : [...this.modifierStatuses, id];
      this.render();
      this.runCurrent();
      return;
    }
    const talent = e.target.closest('[data-talent-node]');
    if (talent) {
      const nodeId = talent.dataset.talentNode;
      const delta = Number(talent.dataset.delta) || 0;
      const cur = this.hero.talentRanks?.[nodeId] || 0;
      setTalentRank(this.engine, this.hero, nodeId, Math.max(0, cur + delta));
      this.render();
      this.runCurrent();
      return;
    }
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'run' || action === 'run-curve' || action === 'run-compare') {
      this.runCurrent();
    } else if (action === 'run-battle') {
      this.runBattleNow();
    } else if (action === 'start-battle') {
      this.startBattleSession();
    } else if (action === 'step-battle') {
      this.stepBattleSession(5);
    } else if (action === 'step-battle-1') {
      this.stepBattleSession(1);
    } else if (action === 'stop-battle') {
      this.stopBattleSession();
    } else if (action === 'save-preset') {
      const name = this.root.querySelector('#preset-name')?.value?.trim();
      try {
        this.presets.save(name, this._configSnapshot());
        alert(`已保存预设：${name}`);
      } catch (err) { alert(err.message); }
    } else if (action === 'load-preset') {
      const name = this.root.querySelector('#preset-name')?.value?.trim();
      const p = this.presets.load(name);
      if (!p) return alert('找不到该预设');
      this._applyConfig(p.data);
    } else if (action === 'export-preset') {
      const name = this.root.querySelector('#preset-name')?.value?.trim();
      const text = this.presets.exportJSON(name);
      this._download(`combat-lab-preset-${name || 'config'}.json`, text, 'application/json');
    } else if (action === 'import-preset') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          const rec = this.presets.importJSON(text);
          this._applyConfig(rec.data);
        } catch (err) { alert(err.message); }
      };
      input.click();
    } else if (action === 'reset-cfg') {
      if (confirm('恢复 Combat Lab 默认参数？不会影响正式存档。')) {
        this._applyConfig({ module: 'damage', seed: 20261211, trials: 1000, characterId: 'shield_knight', level: 30 });
      }
    } else if (action === 'export-result') {
      this._exportResult();
    } else if (action === 'export-log') {
      this._download(`combat-lab-log-${Date.now()}.txt`, this.lastBattle?.logText || '', 'text/plain');
    } else if (action === 'export-log-csv') {
      this._exportLogCsv();
    }
  }

  _onChange(e) {
    const el = e.target;
    const compare = el.dataset.compare;
    if (compare) {
      const [side, field] = compare.split('.');
      const key = side === 'A' ? 'compareA' : 'compareB';
      this[key][field] = field === 'level' ? Number(el.value) : el.value;
      this.render();
      this.runCurrent();
      return;
    }
    const cfg = el.dataset.cfg;
    const custom = el.dataset.custom;
    const skillLevel = el.dataset.skillLevel;
    if (cfg) {
      if (['seed', 'trials', 'level', 'hits', 'dotStacks', 'dotDuration', 'dotTurns', 'statusIterations', 'battleStage', 'battleMaxActions', 'curveFrom', 'curveTo', 'curveStep', 'curveTrials', 'targetHp', 'targetShield'].includes(cfg)) {
        this[cfg] = Number(el.value);
      } else {
        this[cfg] = el.value;
      }
      if (cfg === 'characterId') {
        this._reloadCharacter(el.value, this.level);
      } else if (cfg === 'level') {
        this._reloadCharacter(this.characterId, Number(el.value));
      } else if (cfg === 'seed') {
        this._reloadCharacter(this.characterId, this.level);
      } else if (cfg === 'targetMode' || cfg === 'targetStage' || cfg === 'targetClass') {
        // 重新计算目标
      } else if (cfg === 'targetDef' || cfg === 'targetMagicDef' || cfg === 'targetEffectResist' || cfg === 'targetControlResist') {
        this.targetOverrides[cfg.replace('target', '').replace('Def', 'def').replace('Magic', 'magic').replace('Effect', 'effect').replace('Control', 'control')] = el.value;
        if (cfg === 'targetDef') this.targetOverrides.def = Number(el.value);
        if (cfg === 'targetMagicDef') this.targetOverrides.magicDef = Number(el.value);
        if (cfg === 'targetEffectResist') this.targetOverrides.effectResist = Number(el.value);
        if (cfg === 'targetControlResist') this.targetOverrides.controlResist = Number(el.value);
      }
      this.render();
      this.runCurrent();
      return;
    }
    if (custom) {
      this.customAttacker[custom] = Number(el.value);
      this.render();
      this.runCurrent();
      return;
    }
    if (skillLevel) {
      updateSkillLevel(this.engine, this.hero, skillLevel, Number(el.value));
      this.render();
      this.runCurrent();
    }
  }

  _onInput(e) {
    const cfg = e.target.dataset.cfg;
    if (!cfg) return;
    if (['seed', 'trials', 'level', 'targetHp', 'battleStage', 'battleMaxActions'].includes(cfg)) return;
  }

  _configSnapshot() {
    return {
      module: this.module,
      seed: this.seed,
      trials: this.trials,
      characterId: this.characterId,
      level: this.level,
      attackerMode: this.attackerMode,
      targetMode: this.targetMode,
      targetStage: this.targetStage,
      targetClass: this.targetClass,
      targetCharacter: this.targetCharacter,
      targetHp: this.targetHp,
      targetShield: this.targetShield,
      customAttacker: this.customAttacker,
      targetOverrides: this.targetOverrides,
      skillId: this.skillId,
      skillMultiplier: this.skillMultiplier,
      hits: this.hits,
      dotStatus: this.dotStatus,
      dotStacks: this.dotStacks,
      dotDuration: this.dotDuration,
      dotTurns: this.dotTurns,
      dotMultiplier: this.dotMultiplier,
      statusId: this.statusId,
      statusBaseChance: this.statusBaseChance,
      statusDuration: this.statusDuration,
      statusIterations: this.statusIterations,
      statusImmunity: this.statusImmunity,
      modifierStatuses: this.modifierStatuses,
      resourceActions: this.resourceActions,
      battleMaxActions: this.battleMaxActions,
      battleStage: this.battleStage,
      battleCharacter: this.battleCharacter,
      curveStat: this.curveStat,
      curveFrom: this.curveFrom,
      curveTo: this.curveTo,
      curveStep: this.curveStep,
      compareA: this.compareA,
      compareB: this.compareB,
    };
  }

  _applyConfig(data) {
    if (!data || typeof data !== 'object') return;
    for (const [k, v] of Object.entries(data)) {
      if (k in this) this[k] = deepClone(v);
    }
    this._reloadCharacter(this.characterId, this.level);
    this.render();
    this.runCurrent();
  }

  runCurrent() {
    this.render();
  }

  runBattleNow() {
    this.lastBattle = runBattle({
      characterId: this.battleCharacter || null,
      stage: Number(this.battleStage) || 30,
      seed: Number(this.seed) || 1,
      maxActions: Number(this.battleMaxActions) || 40,
    });
    this.battleSession = null;
    this.render();
  }

  startBattleSession() {
    const engine = this.battleCharacter
      ? createCharacterEngine(this.battleCharacter, 50, Number(this.seed) || 1).engine
      : createEngine(Number(this.seed) || 1);
    engine.startBattle({ stageId: Number(this.battleStage) || 30, forceEliteSquad: false });
    const recorder = new CombatRecorder(engine.bus);
    recorder.start(engine.combat.battleContext?.battleId || 'lab');
    this.battleSession = {
      engine,
      recorder,
      startTurn: engine.combat.turnCount || 0,
      seconds: 0,
    };
    this.lastBattle = this._snapshotBattle();
    this.render();
  }

  stepBattleSession(actions = 5) {
    if (!this.battleSession) return this.startBattleSession();
    const { engine, startTurn } = this.battleSession;
    let guard = 0;
    while (guard < 5000) {
      engine.combat.update(engine.state, 0.25);
      this.battleSession.seconds += 0.25;
      guard++;
      const after = engine.combat.turnCount || 0;
      if (after - startTurn >= actions) break;
      if (this.battleSession.seconds > 600) break;
    }
    this.lastBattle = this._snapshotBattle();
    this.render();
  }

  stopBattleSession() {
    if (this.battleSession?.recorder) this.battleSession.recorder.stop();
    this.battleSession = null;
    this.render();
  }

  _snapshotBattle() {
    if (!this.battleSession) return this.lastBattle;
    const { engine, recorder, startTurn, seconds } = this.battleSession;
    const heroes = engine.state.roster.map((h) => {
      const st = engine.stats.getHeroStats(h.id) || {};
      const rt = engine.combat.heroRuntime[h.id] || {};
      return { id: h.id, name: h.name, characterId: h.characterId, hp: h.hp, maxHp: st.maxHp, alive: h.alive, ep: rt.ep || 0, resource: rt.resource || 0, shield: rt.shield || 0 };
    });
    return {
      mode: 'battle',
      seconds,
      turns: (engine.combat.turnCount || 0) - startTurn,
      round: engine.combat.round || 1,
      heroes,
      enemies: (engine.combat.enemies || []).map((e) => ({ uid: e.uid, name: e.name, hp: e.hp, maxHp: e.maxHp, alive: e.alive })),
      meters: Object.entries(engine.combat.heroMeters || {}).map(([id, m]) => ({ id, ...m })),
      records: recorder.records,
      logText: recorder.toText(),
    };
  }

  _exportLogCsv() {
    const records = this.lastBattle?.records || [];
    const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = ['actionIndex,eventType,payload'];
    for (const r of records) lines.push([r.actionIndex, escCsv(r.eventType), escCsv(JSON.stringify(r.payload))].join(','));
    this._download(`combat-lab-events-${Date.now()}.csv`, '\uFEFF' + lines.join('\r\n'), 'text/csv');
  }

  _exportResult() {
    const payload = {
      gameVersion: GAME_VERSION,
      module: this.module,
      generatedAt: new Date().toISOString(),
      seed: this.seed,
      trials: this.trials,
      config: this._configSnapshot(),
      result: this.result || this.lastBattle || null,
      complete: true,
    };
    this._download(`combat-lab-${this.module}-${Date.now()}.json`, JSON.stringify(payload, null, 2), 'application/json');
  }

  _download(filename, text, mime = 'text/plain') {
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
