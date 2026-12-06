import { Events } from '../core/EventBus.js';
import { CONSUMABLES } from '../data/consumables.js';

/**
 * 局外消耗品系统（战斗中主动使用）
 * - 药水：全队回复 25% 最大生命
 * - 炸弹：全体敌人受到其最大生命 12% 的真实伤害
 * - 陷阱：全体敌人攻击 -30%，持续 5 个行动回合
 */
export class ConsumableSystem {
  constructor(bus, party, stats, combat) {
    this.bus = bus;
    this.party = party;
    this.stats = stats;
    this.combat = combat;
  }

  canUse(state, type) {
    const cfg = CONSUMABLES[type];
    if (!cfg) return { ok: false, reason: '无效道具' };
    if ((state.consumables?.[type] || 0) <= 0) return { ok: false, reason: `没有${cfg.name}` };
    const hasEnemy = (this.combat.enemies || []).some((e) => e.alive);
    if (!hasEnemy) return { ok: false, reason: '当前没有可战斗的敌人' };
    return { ok: true, cfg };
  }

  use(state, type) {
    const check = this.canUse(state, type);
    if (!check.ok) return check;

    const cfg = check.cfg;
    const effect = { healed: 0, damage: 0, trapped: 0 };

    if (type === 'potion') {
      for (const m of this.party.getActiveMembers(state)) {
        if (!m.hero.alive) continue;
        const st = this.stats.getHeroStats(m.hero.id);
        if (!st) continue;
        const before = m.hero.hp;
        m.hero.hp = Math.min(st.maxHp, m.hero.hp + st.maxHp * 0.25);
        effect.healed += Math.max(0, Math.round(m.hero.hp - before));
      }
    } else if (type === 'bomb') {
      for (const enemy of this.combat.enemies) {
        if (!enemy.alive) continue;
        const dmg = Math.max(1, Math.round(enemy.maxHp * 0.12));
        enemy.hp = Math.max(0, enemy.hp - dmg);
        effect.damage += dmg;
        state.statsTracker.totalDamageDealt += dmg;
        if (enemy.hp <= 0) this.combat._handleEnemyKilled(state, enemy);
      }
    } else if (type === 'trap') {
      for (const enemy of this.combat.enemies) {
        if (!enemy.alive) continue;
        enemy.atkDownPct = Math.max(enemy.atkDownPct || 0, 0.3);
        enemy.atkDownTimer = Math.max(enemy.atkDownTimer || 0, 5);
        effect.trapped++;
      }
    }

    state.consumables[type] -= 1;
    this.bus.emit(Events.CONSUMABLE_USED, { type, cfg, effect });

    // 炸弹可能清场：补一次波次判定
    if (type === 'bomb') this.combat._checkWaveCleared(state);
    return { ok: true, type, cfg, effect, remaining: state.consumables[type] };
  }
}
