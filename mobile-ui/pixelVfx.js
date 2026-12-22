/**
 * ============================================================================
 * PixelFX 技能像素特效引擎桥接层（基于 patch-gg/pixelfx，MIT License）
 * ----------------------------------------------------------------------------
 * - 为全职业 113 个技能 + 敌方技能 + 普攻/防御/蓄力/消耗品配置专属像素特效与调色板
 * - 原生适配手机端上下双九宫格：弹道/射线/挥砍支持竖向自动瞄准、纯垂直 90°、横向原版
 * - 支持不反转发射方向的真左右镜像（angle + π & flip）与技能详情弹窗实时切换预览
 * - BattlePixelVfxStage：战场透明像素画布叠加层（空闲 0 耗电，弹道真实飞行+命中火花）
 * - SkillPreviewPlayer：技能详情二级弹窗实时循环预览器（旋转包围盒自适应零裁切）
 * ============================================================================
 */

import { clearFrame, composite, createFrame, createFx } from '../assets/pixelfx/core/fx.js';
import { PAL } from '../assets/pixelfx/core/color.js';
import * as shieldBash from '../assets/pixelfx/fx/melee/shield-bash.js';

/** 自动判定特效的定向类型：projectile（飞行弹道）/ beam（定向射线）/ slash（定向挥砍）/ burst（原地爆发/光环） */
const PROJECTILE_FX = new Set([
  'projectiles/arrow',
  'projectiles/laser-bolt',
  'projectiles/plasma-shot',
  'projectiles/energy-disc',
  'projectiles/magic-missile',
  'projectiles/bullet-tracer',
  'projectiles/homing-missile',
  'projectiles/rocket',
  'projectiles/cannonball',
  'fire/fireball',
  'ice/ice-lance',
  'water/water-orb',
  'arcane/arcane-missiles',
]);

const BEAM_FX = new Set([
  'arcane/arcane-beam',
  'fire/fire-breath',
  'fire/flamethrower',
  'ice/frost-breath',
  'ice/ice-spikes',
  'nature/thorns',
  'shadow/life-steal',
  'shadow/soul-drain',
  'water/water-jet',
  'lightning/chain-lightning',
]);

const SLASH_FX = new Set([
  'melee/sword-slash',
  'melee/double-slash',
  'melee/heavy-cleave',
  'melee/thrust',
  'melee/spear-sweep',
  'melee/dagger-flurry',
  'melee/claw-swipe',
  'melee/scythe-reap',
  'melee/hammer-smash',
  'melee/shield-bash',
  'melee/uppercut',
  'melee/whip-crack',
]);

/** 面向前方的护盾/格挡弧面特效（在手机竖屏战场需朝向敌方：我方朝上 -90°，敌方朝下 +90°） */
const GUARD_FX = new Set([
  'impacts/shield-block',
]);

export function getFxMotionKind(fxPath) {
  if (PROJECTILE_FX.has(fxPath)) return 'projectile';
  if (BEAM_FX.has(fxPath)) return 'beam';
  if (SLASH_FX.has(fxPath)) return 'slash';
  if (GUARD_FX.has(fxPath)) return 'guard';
  return 'burst';
}

export function isDirectionalFx(fxPath) {
  const kind = getFxMotionKind(fxPath);
  return kind === 'projectile' || kind === 'beam' || kind === 'slash' || kind === 'guard';
}

/** 缓存每个 PixelFX 模块在局部坐标系下的真实可见像素质心 (vcx, vcy) 与包围盒，避免因 meta.size 留白导致偏移 */
const _visualCenterCache = new WeakMap();
let _probeFrame = null;
let _probeRgba = null;

function getFxVisualCenter(mod) {
  if (!mod) return { lcx: 0, lcy: 0, visW: 64, visH: 64 };
  const cached = _visualCenterCache.get(mod);
  if (cached) return cached;

  const meta = mod.meta || {};
  const [mw, mh] = meta.size || [96, 96];
  const [ox, oy] = meta.origin || [mw / 2, mh / 2];
  const fallback = { lcx: mw / 2 - ox, lcy: mh / 2 - oy, visW: mw, visH: mh };

  try {
    const W = 220;
    const H = 220;
    const cx = 110;
    const cy = 110;
    if (!_probeFrame) {
      _probeFrame = createFrame(W, H);
      _probeRgba = new Uint8ClampedArray(W * H * 4);
    }
    const fx = createFx(mod, { x: cx, y: cy, seed: 12 });
    const dur = Math.min(0.9, meta.duration || 0.7);
    const steps = 6;
    let minX = W;
    let maxX = -1;
    let minY = H;
    let maxY = -1;
    let sumX = 0;
    let sumY = 0;
    let count = 0;

    for (let i = 1; i <= steps; i++) {
      clearFrame(_probeFrame);
      fx.update(dur / steps);
      fx.draw(_probeFrame, 'back');
      fx.draw(_probeFrame, 'front');
      composite(_probeFrame, _probeRgba, null, 1.0);
      for (let y = 0; y < H; y += 2) {
        const row = y * W;
        for (let x = 0; x < W; x += 2) {
          if (_probeRgba[(row + x) * 4 + 3] > 28) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            sumX += x;
            sumY += y;
            count++;
          }
        }
      }
    }

    if (count > 4) {
      const lcx = sumX / count - cx;
      const lcy = sumY / count - cy;
      const visW = Math.max(24, Math.min(mw, maxX - minX + 12));
      const visH = Math.max(24, Math.min(mh, maxY - minY + 12));
      const res = { lcx, lcy, visW, visH };
      _visualCenterCache.set(mod, res);
      return res;
    }
  } catch {
    // fallback to meta bounds
  }

  _visualCenterCache.set(mod, fallback);
  return fallback;
}

/**
 * 计算旋转 + 镜像后将特效【真实可见像素质心】对齐到 (destX, destY) 所需的 (x, y, flip, angle)
 * 数学原理：在 Painter 中 toX = tx + lx*fx*cos(a) - ly*sin(a), toY = ty + lx*fx*sin(a) + ly*cos(a)
 * 当沿方向角 theta 发射并启用「左右镜像」时，采用 angle = theta + π 且 flip = true：
 * 发射轴仍严格指向 theta，而垂直于发射轴的横截面（左右纹理/弧线）完整镜像！
 */
export function resolveOrientedPlacement(mod, destX, destY, { angle = 0, mirror = false, anchorAtOrigin = false } = {}) {
  const meta = mod?.meta || {};
  const [mw, mh] = meta.size || [96, 96];

  const finalAngle = mirror && angle !== 0 ? angle + Math.PI : angle;
  const flip = Boolean(mirror);
  const fx = flip ? -1 : 1;
  const cs = Math.cos(finalAngle);
  const sn = Math.sin(finalAngle);

  if (anchorAtOrigin) {
    return { x: Math.round(destX), y: Math.round(destY), flip, angle: finalAngle, outW: mw, outH: mh };
  }

  const { lcx, lcy } = getFxVisualCenter(mod);
  const rotCx = lcx * fx * cs - lcy * sn;
  const rotCy = lcx * fx * sn + lcy * cs;
  const outW = Math.max(24, Math.ceil(Math.abs(mw * cs) + Math.abs(mh * sn)));
  const outH = Math.max(24, Math.ceil(Math.abs(mw * sn) + Math.abs(mh * cs)));

  return {
    x: Math.round(destX - rotCx),
    y: Math.round(destY - rotCy),
    flip,
    angle: finalAngle,
    outW,
    outH,
  };
}

/** 全部 113 个游戏技能的专属 pixelfx 映射（fx = category/name，pal = PAL 键名，place = target|aoe|caster） */
export const SKILL_VFX_MAP = {
  // ==================== V8.0 12 固定角色全部 108 技能特效（100% 实机存在的 PixelFX 模块与调色板） ====================
  // 1. 圣盾骑士 (shield_knight)
  sk_passive: { fx: 'holy/divine-shield', pal: 'water', place: 'caster', label: '不屈之心' },
  sk_a1: { fx: 'melee/shield-bash', place: 'target', label: '盾牌打击' },
  sk_a2: { fx: 'status/rage', pal: 'gold', place: 'caster', label: '强制挑衅' },
  sk_a3: { fx: 'impacts/shield-block', pal: 'metal', place: 'caster', label: '钢铁壁垒' },
  sk_a4: { fx: 'holy/blessing', pal: 'water', place: 'target', label: '骑士庇护' },
  sk_a5: { fx: 'holy/divine-shield', pal: 'holy', place: 'target', label: '圣盾祝福' },
  sk_l2: { fx: 'holy/heal', pal: 'heal', place: 'caster', label: '圣光灌注' },
  sk_l3: { fx: 'scifi/force-field', pal: 'gold', place: 'aoe', label: '圣盾共鸣' },
  sk_i1: { fx:'impacts/shield-block',pal:'metal',place:'caster',label:'盾墙架势' },
  sk_i2: { fx:'melee/shield-bash',place:'target',label:'震地猛击' },
  sk_i3: { fx:'status/rage',pal:'gold',place:'aoe',label:'挑战怒吼' },
  sk_i4: { fx:'scifi/force-field',pal:'gold',place:'caster',label:'不动要塞' },
  sk_g1: { fx:'holy/blessing',pal:'water',place:'target',label:'誓约转移' },
  sk_g2: { fx:'holy/divine-shield',pal:'water',place:'target',label:'挺身而出' },
  sk_g3: { fx:'holy/heal',pal:'heal',place:'target',label:'生命共享' },
  sk_l4: { fx:'holy/holy-pillar',pal:'gold',place:'aoe',label:'圣光裁决' },
  sk_g4: { fx: 'holy/holy-pillar', pal: 'gold', place: 'aoe', label: '绝对守护' },

  // 2. 狂战守卫 (berserker_guard)
  bg_passive: { fx: 'status/rage', pal: 'blood', place: 'caster', label: '狂怒之血' },
  bg_a1: { fx: 'melee/heavy-cleave', pal: 'blood', place: 'target', label: '狂战重斩' },
  bg_a2: { fx: 'impacts/ground-slam', pal: 'fire', place: 'aoe', label: '战吼震撼' },
  bg_a3: { fx: 'impacts/parry', pal: 'blood', place: 'caster', label: '血怒反击' },
  bg_a4: { fx: 'shadow/life-steal', pal: 'blood', place: 'caster', label: '鲜血汲取' },
  bg_a5: { fx: 'fire/fire-ring', pal: 'blood', place: 'caster', label: '狂暴姿态' },
  bg_a6: { fx: 'impacts/shield-block', pal: 'ember', place: 'caster', label: '不屈战意' },
  bg_u1: { fx: 'melee/spin-slash', pal: 'lava', place: 'aoe', label: '战神降临' },
  bg_u2: { fx: 'holy/heal', pal: 'blood', place: 'caster', label: '浴血重生' },

  // 3. 暗影刺客 (shadow_assassin)
  sa_execution: { fx: 'shadow/eclipse', pal: 'blood', place: 'target', label: '连环暗杀' },
  sa_breach: { fx: 'melee/heavy-cleave', pal: 'blood', place: 'target', label: '洞察破绽' },
  sa_hunt: { fx: 'melee/double-slash', pal: 'night', place: 'target', label: '如影随形' },
  sa_d2: { fx: 'melee/thrust', pal: 'shadow', place: 'target', label: '封喉' },
  sa_d3: { fx: 'melee/scythe-reap', pal: 'shadow', place: 'target', label: '残月刃' },
  sa_b2: { fx: 'melee/heavy-cleave', pal: 'blood', place: 'target', label: '裂甲横扫' },
  sa_b3: { fx: 'melee/thrust', pal: 'shadow', place: 'target', label: '断筋' },
  sa_h1: { fx: 'shadow/eclipse', pal: 'blood', place: 'target', label: '撒网' },
  sa_h2: { fx: 'melee/sword-slash', pal: 'shadow', place: 'target', label: '追踪飞刃' },
  sa_h3: { fx: 'melee/double-slash', pal: 'night', place: 'target', label: '猎影突进' },
  sa_h4: { fx: 'shadow/eclipse', pal: 'blood', place: 'target', label: '夜幕围猎' },
  sa_passive: { fx: 'shadow/shadow-flames', pal: 'shadow', place: 'caster', label: '猎杀本能' },
  sa_a1: { fx: 'melee/sword-slash', pal: 'shadow', place: 'target', label: '暗影突袭' },
  sa_a2: { fx: 'arcane/spell-charge', pal: 'shadow', place: 'caster', label: '致命准备' },
  sa_a3: { fx: 'melee/thrust', pal: 'shadow', place: 'target', label: '暗影背刺' },
  sa_a4: { fx: 'arcane/blink-out', pal: 'night', place: 'caster', label: '暗影隐匿' },
  sa_a5: { fx: 'melee/heavy-cleave', pal: 'blood', place: 'target', label: '破绽打击' },
  sa_a6: { fx: 'melee/scythe-reap', pal: 'shadow', place: 'target', label: '瞬狱杀' },
  sa_u1: { fx: 'shadow/eclipse', pal: 'blood', place: 'target', label: '死亡宣判' },
  sa_u2: { fx: 'melee/double-slash', pal: 'night', place: 'target', label: '无影绝杀' },

  // 4. 连击武者 (combo_fighter)
  cf_passive: { fx: 'status/haste', pal: 'heal', place: 'caster', label: '蓄势而发' },
  cf_a1: { fx: 'arcane/spell-charge', pal: 'heal', place: 'caster', label: '蓄势' },
  cf_a2: { fx: 'melee/dagger-flurry', pal: 'metal', place: 'target', label: '三连击' },
  cf_a3: { fx: 'melee/uppercut', pal: 'ember', place: 'target', label: '破甲拳' },
  cf_a4: { fx: 'melee/dagger-flurry', pal: 'gold', place: 'target', label: '疾风连打' },
  cf_a5: { fx: 'melee/spear-sweep', pal: 'ice', place: 'aoe', label: '贯穿连击' },
  cf_a6: { fx: 'arcane/mana-burst', pal: 'gold', place: 'caster', label: '极限蓄力' },
  cf_u1: { fx: 'melee/dagger-flurry', pal: 'fire', place: 'target', label: '百裂奥义' },
  cf_u2: { fx: 'melee/spin-slash', pal: 'gold', place: 'target', label: '武神乱舞' },

  // 5. 冰霜法师 (frost_mage)
  fm_passive: { fx: 'ice/snowflake-burst', pal: 'ice', place: 'caster', label: '极寒积蓄' },
  fm_a1: { fx: 'ice/ice-lance', pal: 'ice', place: 'target', label: '冰刺' },
  fm_a2: { fx: 'ice/frost-nova', pal: 'ice', place: 'aoe', label: '寒霜领域' },
  fm_a3: { fx: 'ice/ice-spikes', pal: 'ice', place: 'target', label: '冰晶穿刺' },
  fm_a4: { fx: 'ice/ice-shatter', pal: 'ice', place: 'target', label: '冰晶爆裂' },
  fm_a5: { fx: 'ice/ice-crystal', pal: 'ice', place: 'target', label: '冰墙' },
  fm_a6: { fx: 'ice/freeze', pal: 'ice', place: 'target', label: '极寒锁链' },
  fm_u1: { fx: 'ice/blizzard-vortex', pal: 'ice', place: 'aoe', label: '绝对零度' },
  fm_u2: { fx: 'ice/icicle-fall', pal: 'ice', place: 'target', label: '永恒冰棺' },

  // 6. 烈焰法师 (flame_mage)
  flm_passive: { fx: 'fire/spirit-flame', pal: 'fire', place: 'caster', label: '永燃之火' },
  flm_a1: { fx: 'fire/fireball', pal: 'fire', place: 'target', label: '火球术' },
  flm_a2: { fx: 'fire/fireball', pal: 'lava', place: 'target', label: '烈焰冲击' },
  flm_a3: { fx: 'fire/fire-tornado', pal: 'fire', place: 'aoe', label: '火焰风暴' },
  flm_a4: { fx: 'fire/fire-ring', pal: 'fire', place: 'caster', label: '烈焰蓄积' },
  flm_a5: { fx: 'explosions/big-explosion', pal: 'lava', place: 'target', label: '爆炎术' },
  flm_a6: { fx: 'fire/flamethrower', pal: 'fire', place: 'aoe', label: '地狱之火' },
  flm_u1: { fx: 'fire/meteor', pal: 'fire', place: 'aoe', label: '流星火雨' },
  flm_u2: { fx: 'fire/flame-pillar', pal: 'lava', place: 'target', label: '焚天爆裂' },

  // 7. 雷霆法师 (thunder_mage)
  tm_passive: { fx: 'lightning/charge-up', pal: 'electric', place: 'caster', label: '超载电荷' },
  tm_a1: { fx: 'lightning/lightning-strike', pal: 'electric', place: 'target', label: '雷击' },
  tm_a2: { fx: 'lightning/chain-lightning', pal: 'electric', place: 'aoe', label: '连锁闪电' },
  tm_a3: { fx: 'lightning/ball-lightning', pal: 'volt', place: 'target', label: '电磁冲击' },
  tm_a4: { fx: 'lightning/electrified', pal: 'volt', place: 'caster', label: '电流充能' },
  tm_a5: { fx: 'lightning/thunderclap', pal: 'electric', place: 'target', label: '超载雷击' },
  tm_a6: { fx: 'lightning/storm-cloud', pal: 'electric', place: 'aoe', label: '雷暴领域' },
  tm_u1: { fx: 'lightning/chain-lightning', pal: 'volt', place: 'aoe', label: '天雷降世' },
  tm_u2: { fx: 'lightning/lightning-strike', pal: 'volt', place: 'target', label: '审判之雷' },

  // 8. 潮汐法师 (tide_mage)
  tdm_passive: { fx: 'water/bubbles', pal: 'water', place: 'caster', label: '潮汐循环' },
  tdm_a1: { fx: 'water/water-orb', pal: 'water', place: 'target', label: '水弹' },
  tdm_a2: { fx: 'water/wave-crash', pal: 'water', place: 'aoe', label: '巨浪' },
  tdm_a3: { fx: 'water/water-jet', pal: 'water', place: 'aoe', label: '水流贯穿' },
  tdm_a4: { fx: 'water/fountain', pal: 'heal', place: 'aoe', label: '净化之泉' },
  tdm_a5: { fx: 'holy/divine-shield', pal: 'water', place: 'target', label: '潮汐护盾' },
  tdm_a6: { fx: 'water/whirlpool', pal: 'water', place: 'aoe', label: '深海漩涡' },
  tdm_u1: { fx: 'water/geyser', pal: 'water', place: 'aoe', label: '海神之怒' },
  tdm_u2: { fx: 'water/waterfall', pal: 'water', place: 'aoe', label: '无尽潮汐' },

  // 9. 生命祭司 (life_priest)
  lp_passive: { fx: 'nature/healing-bloom', pal: 'heal', place: 'caster', label: '生命循环' },
  lp_a1: { fx: 'holy/heal', pal: 'heal', place: 'target', label: '生命之触' },
  lp_a2: { fx: 'nature/healing-bloom', pal: 'heal', place: 'target', label: '自然祝福' },
  lp_a3: { fx: 'nature/leaf-storm', pal: 'heal', place: 'aoe', label: '生机扩散' },
  lp_a4: { fx: 'holy/blessing', pal: 'leaf', place: 'target', label: '生命绽放' },
  lp_a5: { fx: 'nature/thorns', pal: 'heal', place: 'target', label: '自然庇护' },
  lp_a6: { fx: 'holy/heal-aoe', pal: 'heal', place: 'aoe', label: '生生不息' },
  lp_u1: { fx: 'holy/heal-aoe', pal: 'leaf', place: 'aoe', label: '生命之树' },
  lp_u2: { fx: 'holy/sunburst', pal: 'heal', place: 'aoe', label: '万物复苏' },

  // 10. 圣光主教 (holy_bishop)
  hb_passive: { fx: 'holy/halo', pal: 'holy', place: 'caster', label: '神圣庇护' },
  hb_a1: { fx: 'holy/heal', pal: 'holy', place: 'target', label: '圣光术' },
  hb_a2: { fx: 'holy/holy-pillar', pal: 'gold', place: 'target', label: '神圣治愈' },
  hb_a3: { fx: 'holy/heal-aoe', pal: 'holy', place: 'aoe', label: '群体祷言' },
  hb_a4: { fx: 'holy/divine-shield', pal: 'holy', place: 'target', label: '圣光守护' },
  hb_a5: { fx: 'holy/feather-burst', pal: 'holy', place: 'target', label: '紧急救援' },
  hb_a6: { fx: 'holy/resurrection', pal: 'gold', place: 'target', label: '复活术' },
  hb_u1: { fx: 'holy/sunburst', pal: 'gold', place: 'aoe', label: '神迹降临' },
  hb_u2: { fx: 'holy/blessing', pal: 'gold', place: 'target', label: '圣光奇迹' },

  // 11. 诅咒术士 (curse_warlock)
  cw_passive: { fx: 'shadow/curse', pal: 'shadow', place: 'caster', label: '诅咒共鸣' },
  cw_a1: { fx: 'shadow/curse', pal: 'shadow', place: 'target', label: '虚弱诅咒' },
  cw_a2: { fx: 'shadow/hex-sigil', pal: 'night', place: 'target', label: '防御侵蚀' },
  cw_a3: { fx: 'shadow/grasping-hands', pal: 'shadow', place: 'target', label: '灵魂枷锁' },
  cw_a4: { fx: 'arcane/rune-circle', pal: 'shadow', place: 'target', label: '破灭印记' },
  cw_a5: { fx: 'shadow/void-orb', pal: 'night', place: 'target', label: '黑暗侵袭' },
  cw_a6: { fx: 'shadow/dark-explosion', pal: 'shadow', place: 'aoe', label: '诅咒扩散' },
  cw_u1: { fx: 'shadow/black-hole', pal: 'night', place: 'aoe', label: '深渊降临' },
  cw_u2: { fx: 'shadow/soul-drain', pal: 'shadow', place: 'target', label: '灵魂崩解' },

  // 12. 战歌吟游者 (war_bard)
  wb_passive: { fx: 'holy/halo', pal: 'water', place: 'caster', label: '旋律共鸣' },
  wb_a1: { fx: 'holy/blessing', pal: 'fire', place: 'aoe', label: '激昂战歌' },
  wb_a2: { fx: 'holy/divine-shield', pal: 'water', place: 'aoe', label: '守护旋律' },
  wb_a3: { fx: 'holy/sunburst', pal: 'gold', place: 'target', label: '英勇乐章' },
  wb_a4: { fx: 'arcane/spell-charge', pal: 'water', place: 'target', label: '回响之曲' },
  wb_a5: { fx: 'status/haste', pal: 'water', place: 'target', label: '战斗节拍' },
  wb_a6: { fx: 'arcane/mana-burst', pal: 'gold', place: 'target', label: '胜利序曲' },
  wb_u1: { fx: 'holy/feather-burst', pal: 'gold', place: 'aoe', label: '英雄交响曲' },
  wb_u2: { fx: 'arcane/magic-circle-cast', pal: 'gold', place: 'aoe', label: '永恒乐章' },

  // ==================== 勇者 (novice: 11) ====================
  nov_slash: { fx: 'melee/sword-slash', pal: 'metal', place: 'target', label: '剑气斜斩' },
  nov_taunt_guard: { fx: 'holy/divine-shield', pal: 'water', place: 'caster', label: '守护盾壁嘲讽' },
  nov_pierce_shot: { fx: 'projectiles/arrow', pal: 'poison', place: 'target', label: '穿隙毒箭狙击' },
  nov_ember_bolt: { fx: 'fire/fireball', pal: 'fire', place: 'aoe', label: '余烬破甲火球' },
  nov_battle_hymn: { fx: 'holy/blessing', pal: 'heal', place: 'target', label: '战地鼓舞护盾' },
  nov_sweep: { fx: 'melee/spin-slash', pal: 'gold', place: 'aoe', label: '回旋斩波' },
  nov_guard_strike: { fx: 'melee/thrust', pal: 'ice', place: 'target', label: '盾锋突刺' },
  nov_first_aid: { fx: 'holy/heal', pal: 'heal', place: 'target', label: '战地急救光环' },
  nov_p_resolve: { fx: 'holy/halo', pal: 'gold', place: 'caster', label: '勇者信念光轮' },
  nov_p_swift: { fx: 'status/haste', pal: 'ice', place: 'caster', label: '灵巧迅捷气场' },
  nov_p_bond: { fx: 'holy/blessing', pal: 'holy', place: 'caster', label: '同伴庇佑祝福' },

  // ==================== 坦克 (tank: 15) ====================
  tank_fortress_vow: { fx: 'holy/divine-shield', pal: 'holy', place: 'aoe', label: '全体圣盾壁垒' },
  tank_aegis_pulse: { fx: 'holy/heal', pal: 'water', place: 'target', label: '圣盾回复脉动' },
  tank_titan_bulwark: { fx: 'scifi/force-field', pal: 'gold', place: 'aoe', label: '泰坦全队力场' },
  tank_shield_slam: { fx: 'melee/hammer-smash', pal: 'metal', place: 'target', label: '重盾猛击' },
  tank_iron_recovery: { fx: 'impacts/shield-block', pal: 'heal', place: 'target', label: '钢铁吸血反震' },
  tank_bastion_crush: { fx: 'impacts/ground-slam', pal: 'earth', place: 'target', label: '堡垒重碾嘲讽' },
  tank_shockwave: { fx: 'nature/quake', pal: 'stone', place: 'aoe', label: '震荡地裂盾波' },
  tank_earthshatter: { fx: 'nature/earth-spike', pal: 'earth', place: 'aoe', label: '裂地岩刺重压' },
  tank_dread_domain: { fx: 'shadow/hex-sigil', pal: 'shadow', place: 'aoe', label: '战栗威压法阵' },
  tank_p_aegis_aura: { fx: 'holy/divine-shield', pal: 'gold', place: 'caster', label: '神盾常驻光环' },
  tank_p_phalanx: { fx: 'arcane/rune-circle', pal: 'stone', place: 'caster', label: '不动明王法阵' },
  tank_p_adamant: { fx: 'impacts/parry', pal: 'metal', place: 'caster', label: '金刚铁壁护体' },
  tank_p_regen: { fx: 'nature/healing-bloom', pal: 'heal', place: 'caster', label: '不屈再生脉动' },
  tank_p_sunder: { fx: 'impacts/blunt-hit', pal: 'ember', place: 'caster', label: '破甲重击专精' },
  tank_p_intimidate: { fx: 'status/rage', pal: 'blood', place: 'caster', label: '战栗威压气场' },

  // ==================== 战士 (warrior: 15) ====================
  war_whirlwind: { fx: 'melee/spin-slash', pal: 'fire', place: 'aoe', label: '烈焰旋风横扫' },
  war_blood_cleave: { fx: 'melee/heavy-cleave', pal: 'blood', place: 'target', label: '嗜血重劈斩' },
  war_sunder: { fx: 'melee/double-slash', pal: 'ember', place: 'target', label: '破甲双连斩' },
  war_front_breaker: { fx: 'melee/spear-sweep', pal: 'lava', place: 'aoe', label: '断阵重斧横劈' },
  war_execute: { fx: 'melee/scythe-reap', pal: 'blood', place: 'target', label: '处决血镰终结' },
  war_crimson_nova: { fx: 'fire/fire-ring', pal: 'blood', place: 'aoe', label: '血怒赤炎震爆' },
  war_vampiric_fury: { fx: 'shadow/life-steal', pal: 'blood', place: 'target', label: '狂血连斩汲取' },
  war_sky_splitter: { fx: 'melee/heavy-cleave', pal: 'lava', place: 'aoe', label: '裂空霸斩冲击' },
  war_dread_charge: { fx: 'impacts/ground-slam', pal: 'fire', place: 'aoe', label: '崩阵烈焰践踏' },
  war_p_bloodlust: { fx: 'status/bleeding', pal: 'blood', place: 'caster', label: '狂热血统沸腾' },
  war_p_battle_hardened: { fx: 'fire/spirit-flame', pal: 'ember', place: 'caster', label: '百战不屈护炎' },
  war_p_berserk_edge: { fx: 'impacts/crit-hit', pal: 'fire', place: 'caster', label: '无双暴击锋芒' },
  war_p_war_banner: { fx: 'holy/sunburst', pal: 'fire', place: 'caster', label: '战神战意旗帜' },
  war_p_breaker: { fx: 'impacts/heavy-landing', pal: 'lava', place: 'caster', label: '破阵裂甲之力' },
  war_p_momentum: { fx: 'status/haste', pal: 'fire', place: 'caster', label: '乘胜追击疾风' },

  // ==================== 刺客 (assassin: 15) ====================
  asn_shadow_step: { fx: 'melee/dagger-flurry', pal: 'shadow', place: 'target', label: '暗影背刺连闪' },
  asn_twin_fang: { fx: 'melee/double-slash', pal: 'neon', place: 'target', label: '双刃交叉连刺' },
  asn_venom_cut: { fx: 'nature/acid-splash', pal: 'poison', place: 'target', label: '淬毒割喉飞溅' },
  asn_blade_fan: { fx: 'melee/spin-slash', pal: 'shadow', place: 'aoe', label: '暗刃回旋风暴' },
  asn_siphon_blade: { fx: 'shadow/soul-drain', pal: 'blood', place: 'target', label: '饮血瞬杀汲魂' },
  asn_phantom_slash: { fx: 'melee/double-slash', pal: 'shadow', place: 'target', label: '幻影十字绝斩' },
  asn_death_mark: { fx: 'shadow/curse', pal: 'blood', place: 'target', label: '死神诅咒印记' },
  asn_nightmare_dance: { fx: 'shadow/dark-explosion', pal: 'shadow', place: 'aoe', label: '永夜千刃暗爆' },
  asn_plague_burst: { fx: 'nature/poison-cloud', pal: 'poison', place: 'aoe', label: '瘟疫毒云爆发' },
  asn_p_lethal: { fx: 'impacts/crit-hit', pal: 'blood', place: 'caster', label: '致命要害锁定' },
  asn_p_shadow_haste: { fx: 'arcane/blink-out', pal: 'shadow', place: 'caster', label: '影步残影疾行' },
  asn_p_leech: { fx: 'shadow/life-steal', pal: 'shadow', place: 'caster', label: '暗影生命汲取' },
  asn_p_ambush_aura: { fx: 'shadow/shadow-flames', pal: 'shadow', place: 'caster', label: '猎杀暗炎直觉' },
  asn_p_venom: { fx: 'status/poisoned', pal: 'poison', place: 'caster', label: '剧毒淬刃专精' },
  asn_p_chronic: { fx: 'nature/toxic-puddle', pal: 'poison', place: 'caster', label: '慢性腐毒蔓延' },

  // ==================== 弓手 (archer: 15) ====================
  arc_rapid_volley: { fx: 'projectiles/arrow', pal: 'leaf', place: 'target', label: '疾风连射箭矢' },
  arc_piercing_arrow: { fx: 'projectiles/laser-bolt', pal: 'gold', place: 'target', label: '穿云破甲光箭' },
  arc_arrow_rain: { fx: 'arcane/star-fall', pal: 'leaf', place: 'aoe', label: '漫天星落箭雨' },
  arc_headshot: { fx: 'impacts/crit-hit', pal: 'gold', place: 'target', label: '精准爆头暴击' },
  arc_wind_pierce: { fx: 'nature/tornado', pal: 'leaf', place: 'aoe', label: '飓风贯穿龙卷' },
  arc_gale_barrage: { fx: 'arcane/arcane-missiles', pal: 'leaf', place: 'target', label: '苍穹疾风齐射' },
  arc_sniper_shot: { fx: 'projectiles/plasma-shot', pal: 'gold', place: 'target', label: '星辰狙击穿星' },
  arc_tempest_storm: { fx: 'nature/leaf-storm', pal: 'leaf', place: 'aoe', label: '风暴万箭狂岚' },
  arc_skyfall: { fx: 'arcane/star-fall', pal: 'gold', place: 'aoe', label: '天降黄金箭幕' },
  arc_p_eagle_eye: { fx: 'scifi/scanner', pal: 'gold', place: 'caster', label: '鹰眼弱点锁定' },
  arc_p_quickdraw: { fx: 'status/haste', pal: 'leaf', place: 'caster', label: '迅捷拉弦疾影' },
  arc_p_steady_aim: { fx: 'pickups/power-star', pal: 'gold', place: 'caster', label: '稳固凝神瞄准' },
  arc_p_wind_aura: { fx: 'weather/falling-leaves', pal: 'leaf', place: 'caster', label: '疾风行军光环' },
  arc_p_rainmaster: { fx: 'weather/shooting-stars', pal: 'gold', place: 'caster', label: '箭雨宗师星轨' },
  arc_p_quiver: { fx: 'projectiles/energy-disc', pal: 'leaf', place: 'caster', label: '破空附魔箭袋' },

  // ==================== 法师 (mage: 16) ====================
  mag_arcane_nova: { fx: 'arcane/mana-burst', pal: 'arcane', place: 'aoe', label: '奥术新星魔爆' },
  mag_meteor_lance: { fx: 'fire/fireball', pal: 'arcane', place: 'target', label: '星陨烈焰射线' },
  mag_frost_burst: { fx: 'ice/frost-nova', pal: 'ice', place: 'aoe', label: '极寒冰环爆裂' },
  mag_chain_lightning: { fx: 'lightning/chain-lightning', pal: 'electric', place: 'aoe', label: '雷霆连锁电弧' },
  mag_void_lance: { fx: 'shadow/void-orb', pal: 'shadow', place: 'target', label: '虚空暗球穿刺' },
  mag_solar_flare: { fx: 'fire/flame-pillar', pal: 'fire', place: 'aoe', label: '烈阳焚天炎柱' },
  mag_arcane_disintegrate: { fx: 'arcane/arcane-beam', pal: 'arcane', place: 'target', label: '奥术解离射线' },
  mag_cataclysm: { fx: 'fire/meteor', pal: 'lava', place: 'aoe', label: '末日天降星陨' },
  mag_flame_wave: { fx: 'fire/fire-breath', pal: 'fire', place: 'aoe', label: '炽烈焰浪喷涌' },
  mag_p_arcane_focus: { fx: 'arcane/spell-charge', pal: 'arcane', place: 'caster', label: '奥术洪流凝聚' },
  mag_p_mana_surge: { fx: 'arcane/arcane-orb', pal: 'arcane', place: 'caster', label: '法力涌动魔球' },
  mag_p_elemental_mastery: { fx: 'arcane/magic-circle-cast', pal: 'neon', place: 'caster', label: '元素主宰法阵' },
  mag_p_wisdom_aura: { fx: 'arcane/rune-circle', pal: 'arcane', place: 'caster', label: '秘法共鸣符阵' },
  mag_p_pyro: { fx: 'status/burning', pal: 'fire', place: 'caster', label: '烈焰元素专精' },
  mag_p_permafrost: { fx: 'ice/ice-crystal', pal: 'ice', place: 'caster', label: '永冻冰晶领域' },
  mag_p_shatter: { fx: 'ice/ice-shatter', pal: 'ice', place: 'caster', label: '碎冰寒晶迸裂' },

  // ==================== 牧师 (priest: 15) ====================
  pri_holy_mend: { fx: 'holy/heal', pal: 'holy', place: 'target', label: '圣光治愈柔光' },
  pri_divine_sanctuary: { fx: 'holy/heal-aoe', pal: 'holy', place: 'aoe', label: '神圣庇护光域' },
  pri_smite: { fx: 'holy/smite', pal: 'holy', place: 'target', label: '天降神圣惩击' },
  pri_flash_heal: { fx: 'holy/feather-burst', pal: 'heal', place: 'target', label: '瞬发圣羽急救' },
  pri_holy_nova: { fx: 'holy/sunburst', pal: 'holy', place: 'aoe', label: '圣光新星绽放' },
  pri_prayer_renewal: { fx: 'holy/blessing', pal: 'heal', place: 'aoe', label: '生命赞美圣歌' },
  pri_angelic_touch: { fx: 'holy/feather-burst', pal: 'holy', place: 'target', label: '天使之触圣羽' },
  pri_miracle: { fx: 'holy/resurrection', pal: 'holy', place: 'aoe', label: '神迹光柱降临' },
  pri_judgement_day: { fx: 'holy/holy-pillar', pal: 'gold', place: 'aoe', label: '末日圣光审判' },
  pri_p_grace_aura: { fx: 'holy/halo', pal: 'holy', place: 'caster', label: '恩典圣洁光环' },
  pri_p_devotion: { fx: 'holy/blessing', pal: 'gold', place: 'caster', label: '虔诚祈祷祝圣' },
  pri_p_sanctified: { fx: 'holy/divine-shield', pal: 'holy', place: 'caster', label: '圣洁护体微光' },
  pri_p_blessed_shield: { fx: 'holy/divine-shield', pal: 'gold', place: 'caster', label: '圣光壁垒全队' },
  pri_p_mercy: { fx: 'pickups/heart-pickup', pal: 'heal', place: 'caster', label: '慈悲仁心愈光' },
  pri_p_judgement: { fx: 'holy/smite', pal: 'gold', place: 'caster', label: '圣光审判印记' },

  // ==================== 辅助 / 诗人 (support: 16) ====================
  sup_war_hymn: { fx: 'arcane/rune-circle', pal: 'gold', place: 'aoe', label: '破阵金色乐章' },
  sup_soothing_ballad: { fx: 'nature/healing-bloom', pal: 'heal', place: 'aoe', label: '治愈花瓣夜曲' },
  sup_sonic_bolt: { fx: 'projectiles/energy-disc', pal: 'candy', place: 'target', label: '穿心音刃飞轮' },
  sup_rally_chord: { fx: 'holy/blessing', pal: 'gold', place: 'target', label: '鼓舞和弦圣辉' },
  sup_dissonance: { fx: 'lightning/thunderclap', pal: 'arcane', place: 'aoe', label: '破甲震荡和音' },
  sup_symphony_heal: { fx: 'holy/heal-aoe', pal: 'heal', place: 'aoe', label: '生命交响光波' },
  sup_crescendo: { fx: 'lightning/plasma-ball', pal: 'candy', place: 'aoe', label: '狂想高潮音波' },
  sup_heroic_finale: { fx: 'explosions/firework-burst', pal: 'gold', place: 'aoe', label: '史诗终章华彩' },
  sup_harvest_waltz: { fx: 'weather/cherry-blossoms', pal: 'candy', place: 'aoe', label: '丰收樱舞圆舞' },
  sup_aegis_chorus: { fx: 'holy/divine-shield', pal: 'gold', place: 'aoe', label: '圣盾全队合唱' },
  sup_p_war_anthem: { fx: 'status/rage', pal: 'gold', place: 'caster', label: '战神颂歌共鸣' },
  sup_p_guardian_march: { fx: 'holy/divine-shield', pal: 'water', place: 'caster', label: '守护进行曲幕' },
  sup_p_fortune_tune: { fx: 'pickups/coin-spin', pal: 'gold', place: 'caster', label: '丰饶幸运旋律' },
  sup_p_crit_symphony: { fx: 'ui/confetti', pal: 'candy', place: 'caster', label: '狂澜暴击协奏' },
  sup_p_ward: { fx: 'scifi/force-field', pal: 'water', place: 'caster', label: '守护和弦力场' },
  sup_p_harvest: { fx: 'pickups/collect-burst', pal: 'gold', place: 'caster', label: '丰收财宝微光' },
};

/** 通用行动 / 消耗品 / 敌方技能兜底映射 */
export const ACTION_VFX_MAP = {
  hero_basic: { fx: 'impacts/hit-spark', pal: 'gold', place: 'target', label: '普攻火花' },
  enemy_basic: { fx: 'melee/claw-swipe', pal: 'blood', place: 'target', label: '敌方爪击' },
  crit_bonus: { fx: 'impacts/crit-hit', pal: 'fire', place: 'target', label: '暴击闪爆' },
  defend: { fx: 'impacts/shield-block', pal: 'water', place: 'caster', label: '防御格挡' },
  focus: { fx: 'lightning/charge-up', pal: 'gold', place: 'caster', label: '蓄力聚能' },
  item_heal_potion: { fx: 'holy/heal', pal: 'heal', place: 'aoe', label: '治疗药水' },
  item_fire_bomb: { fx: 'explosions/big-explosion', pal: 'fire', place: 'aoe', label: '烈焰炸弹' },
  item_frost_trap: { fx: 'ice/frost-nova', pal: 'ice', place: 'aoe', label: '冰霜陷阱' },
};

/** 根据技能 ID / 名称解析像素特效配置（覆盖全部我方技能 + 敌方技能 + 普攻/战术） */
export function getSkillVfxSpec(skillId, skillName = '', side = 'hero') {
  if (skillId && SKILL_VFX_MAP[skillId]) return SKILL_VFX_MAP[skillId];
  const nm = String(skillName || '');
  if (nm === '盾牌打击') return SKILL_VFX_MAP.sk_a1;
  if (/火|焰|炎|爆|燃|阳|熔/.test(nm)) return { fx: 'fire/fireball', pal: 'fire', place: 'target', label: '烈焰冲击' };
  if (/冰|霜|寒|冻|雪/.test(nm)) return { fx: 'ice/ice-lance', pal: 'ice', place: 'target', label: '寒冰冲击' };
  if (/雷|电|霆|闪/.test(nm)) return { fx: 'lightning/lightning-strike', pal: 'electric', place: 'target', label: '雷霆打击' };
  if (/毒|疫|酸|腐/.test(nm)) return { fx: 'nature/poison-cloud', pal: 'poison', place: 'target', label: '剧毒侵蚀' };
  if (/愈|疗|血|生|回|春/.test(nm)) return { fx: 'holy/heal', pal: 'heal', place: 'target', label: '生命回复' };
  if (/盾|护|壁|甲|防/.test(nm)) return { fx: 'holy/divine-shield', pal: 'water', place: 'caster', label: '护盾展开' };
  if (/暗|影|咒|死|虚|夜|冥/.test(nm)) return { fx: 'shadow/dark-explosion', pal: 'shadow', place: 'target', label: '暗影冲击' };
  if (/吼|咆|震|踏|裂|砸/.test(nm)) return { fx: 'impacts/ground-slam', pal: 'blood', place: 'aoe', label: '怒吼震荡' };
  if (/箭|射|狙|枪/.test(nm)) return { fx: 'projectiles/arrow', pal: 'ember', place: 'target', label: '远程穿刺' };
  return side === 'enemy'
    ? { fx: 'melee/claw-swipe', pal: 'blood', place: 'target', label: '敌方突袭' }
    : { fx: 'melee/sword-slash', pal: 'gold', place: 'target', label: '武器斩击' };
}

/** 懒加载缓存：每个 pixelfx 模块仅导入一次 */
const _modCache = new Map([['melee/shield-bash', Promise.resolve(shieldBash)]]);
export function loadPixelfxModule(fxPath) {
  if (_modCache.has(fxPath)) return _modCache.get(fxPath);
  const p = import(`../assets/pixelfx/fx/${fxPath}.js`).catch((err) => {
    console.warn(`[PixelVFX] Failed to load fx "${fxPath}":`, err);
    _modCache.delete(fxPath);
    return null;
  });
  _modCache.set(fxPath, p);
  return p;
}

/**
 * 战场透明像素特效叠加层控制器
 * - 内部采用低分辨率像素帧（~220px 宽），经 CSS image-rendering: pixelated 放大呈现纯正像素味
 * - 支持手机端上下双九宫格竖向弹道飞行（vertical_aim / vertical_90 / horizontal）与全局镜像翻转
 * - 空闲时自动停止 rAF，0 CPU/电耗
 */
export class BattlePixelVfxStage {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
    this.frame = null;
    this.imgData = null;
    this.w = 0;
    this.h = 0;
    this.active = [];
    this._raf = 0;
    this._lastTs = 0;
    this._seed = 1;
    this.maxConcurrent = 7;

    /** 方向模式：'vertical_aim'（竖向自动瞄准，手机默认）| 'vertical_90'（纯垂直90°）| 'horizontal'（横向原版） */
    this.orientation = 'vertical_aim';
    /** 是否启用水平镜像翻转 */
    this.mirror = false;
    /** 顿帧冻结标志（仅冻结像素特效推进，不阻断逻辑或输入） */
    this.frozen = false;
  }

  setFrozen(flag) {
    this.frozen = Boolean(flag);
  }

  setConfig({ orientation, mirror } = {}) {
    if (orientation) this.orientation = orientation;
    if (typeof mirror === 'boolean') this.mirror = mirror;
  }

  _ensureSize() {
    if (!this.canvas || !this.ctx) return false;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return false;
    const targetW = 220;
    const targetH = Math.max(120, Math.round((rect.height / rect.width) * targetW));
    if (this.w !== targetW || this.h !== targetH) {
      this.w = targetW;
      this.h = targetH;
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.frame = createFrame(targetW, targetH);
      this.imgData = this.ctx.createImageData(targetW, targetH);
    }
    return true;
  }

  /** 将 DOM 视口坐标转换为像素帧坐标 */
  domPointToFrame(clientX, clientY) {
    if (!this._ensureSize()) return null;
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * this.w,
      y: ((clientY - rect.top) / rect.height) * this.h,
    };
  }

  /** 计算定向特效的旋转角（弧度） */
  _resolveAngle(kind, side, fromPt, toPt) {
    if (kind === 'burst') return 0;
    if (this.orientation === 'horizontal') {
      return side === 'enemy' ? Math.PI : 0;
    }
    const verticalBase = side === 'enemy' ? Math.PI / 2 : -Math.PI / 2;
    if (kind === 'guard' || this.orientation === 'vertical_90' || !fromPt || !toPt) {
      return verticalBase;
    }
    const dx = toPt.x - fromPt.x;
    const dy = toPt.y - fromPt.y;
    if (Math.hypot(dx, dy) < 6) return verticalBase;
    const rawAngle = Math.atan2(dy, dx);
    if (kind === 'slash') {
      // 挥砍类温和跟随目标方位（在 ±32° 内偏移，保持砍击手势自然）
      let delta = rawAngle - verticalBase;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      return verticalBase + Math.max(-0.55, Math.min(0.55, delta));
    }
    return rawAngle;
  }

  /** 在像素帧指定目标点播放一个静态/原地/定向 pixelfx 特效 */
  async spawnAt(spec, fxX, fxY, opts = {}) {
    if (!spec?.fx || !this._ensureSize()) return;
    const mod = await loadPixelfxModule(spec.fx);
    if (!mod || !this._ensureSize()) return;

    const meta = mod.meta || {};
    const angle = opts.angle ?? 0;
    const mirror = opts.mirror ?? this.mirror;
    const placement = resolveOrientedPlacement(mod, fxX, fxY, {
      angle,
      mirror,
      anchorAtOrigin: Boolean(opts.anchorAtOrigin),
    });

    const fxOpts = {
      x: placement.x,
      y: placement.y,
      flip: placement.flip,
      angle: placement.angle,
      seed: (this._seed = (this._seed + 7) % 997),
      light: opts.light ?? 1.0,
    };
    if (spec.pal && PAL[spec.pal]) {
      fxOpts.palette = PAL[spec.pal];
    }

    try {
      const fx = createFx(mod, fxOpts);
      const isLoop = Boolean(meta.loop);
      const speedMul = Math.min(3.2, Math.max(0.5, opts.speedMul || 1.0));
      const maxLife = opts.maxLife ?? (isLoop ? 0.68 : Math.min(2.0, (meta.duration || 0.9) + 0.15));
      this.active.push({ fx, age: 0, maxLife, isLoop, speedMul, travel: null });
      if (this.active.length > this.maxConcurrent) this.active.shift();
      this._startLoop();
    } catch (err) {
      console.warn(`[PixelVFX] Error creating fx "${spec.fx}":`, err);
    }
  }

  /** 发射一枚竖向/瞄准飞行弹道（从起点沿飞行向量疾飞至目标点，命中瞬间触发受击火花） */
  async spawnProjectile(spec, fromPt, toPt, opts = {}) {
    if (!spec?.fx || !this._ensureSize()) return;
    const mod = await loadPixelfxModule(spec.fx);
    if (!mod || !this._ensureSize()) return;

    const side = opts.side || 'hero';
    const isHoriz = this.orientation === 'horizontal';
    const isStrict90 = this.orientation === 'vertical_90';

    // 计算飞行起止点
    let sx = fromPt ? fromPt.x : toPt.x;
    let sy = fromPt ? fromPt.y : toPt.y + (side === 'enemy' ? -90 : 90);
    if (isStrict90) {
      sx = toPt.x;
    } else if (isHoriz) {
      sx = side === 'enemy' ? toPt.x + 88 : toPt.x - 88;
      sy = toPt.y;
    }

    const angle = this._resolveAngle('projectile', side, { x: sx, y: sy }, toPt);
    const mirror = opts.mirror ?? this.mirror;
    const placement = resolveOrientedPlacement(mod, sx, sy, {
      angle,
      mirror,
      anchorAtOrigin: true, // 弹道局部 (0,0) 即弹头/箭尖！
    });

    const fxOpts = {
      x: sx,
      y: sy,
      flip: placement.flip,
      angle: placement.angle,
      seed: (this._seed = (this._seed + 11) % 997),
      light: opts.light ?? 1.05,
    };
    if (spec.pal && PAL[spec.pal]) fxOpts.palette = PAL[spec.pal];

    try {
      const fx = createFx(mod, fxOpts);
      const speedMul = Math.min(3.2, Math.max(0.5, opts.speedMul || 1.0));
      const travelDur = 0.32;
      this.active.push({
        fx,
        age: 0,
        maxLife: travelDur + 0.08,
        isLoop: Boolean(mod.meta?.loop),
        speedMul,
        travel: {
          sx,
          sy,
          ex: toPt.x,
          ey: toPt.y,
          dur: travelDur,
          impacted: false,
          onImpact: () => {
            const hitSpec = opts.isCrit ? ACTION_VFX_MAP.crit_bonus : ACTION_VFX_MAP.hero_basic;
            this.spawnAt(hitSpec, toPt.x, toPt.y, { speedMul, mirror });
          },
        },
      });
      if (this.active.length > this.maxConcurrent) this.active.shift();
      this._startLoop();
    } catch (err) {
      console.warn(`[PixelVFX] Error creating projectile "${spec.fx}":`, err);
    }
  }

  /** 播放一次回合动作对应的完整像素特效 */
  playTurn(e, getRectFn, timeScale = 1) {
    if (!this.canvas || !this._ensureSize()) return;
    const speedMul = timeScale >= 10 ? 1.6 : timeScale >= 5 ? 1.25 : timeScale >= 2 ? 0.9 : 0.68;
    const actions = Array.isArray(e.actions) ? e.actions : [];

    let spec = null;
    if (e.actionType === 'defend') {
      spec = ACTION_VFX_MAP.defend;
    } else if (e.actionType === 'focus') {
      spec = ACTION_VFX_MAP.focus;
    } else if (e.actionType === 'item') {
      if (/治疗|药/.test(e.skillName || '')) spec = ACTION_VFX_MAP.item_heal_potion;
      else if (/烈焰|炸弹/.test(e.skillName || '')) spec = ACTION_VFX_MAP.item_fire_bomb;
      else if (/减速|冰|霜/.test(e.skillName || '')) spec = ACTION_VFX_MAP.item_frost_trap;
      else spec = ACTION_VFX_MAP.item_heal_potion;
    } else if (e.actionType === 'skill' || e.actionType === 'ultimate') {
      spec = getSkillVfxSpec(e.skillId, e.skillName, e.side);
    } else {
      spec = e.side === 'enemy' ? ACTION_VFX_MAP.enemy_basic : ACTION_VFX_MAP.hero_basic;
    }

    const toCenter = (rect) =>
      rect ? this.domPointToFrame(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5) : null;
    const casterPt = toCenter(getRectFn(e.side, e.actorId));
    const kind = getFxMotionKind(spec.fx);

    const targetPts = [];
    for (const act of actions) {
      const pt = toCenter(getRectFn(act.targetSide, act.targetId));
      if (pt) targetPts.push({ pt, act });
    }

    // Shield bash includes its own flash. Resource gain on the caster is not a second hit.
    if (spec.fx === 'melee/shield-bash') {
      const target = targetPts.find(({act}) => act.kind === 'damage' && act.targetSide !== e.side);
      if (!target) return;
      const {pt, act} = target;
      const angle = this._resolveAngle(kind, e.side, casterPt, pt);
      this.spawnAt(spec, pt.x, pt.y, { angle, speedMul, anchorAtOrigin:true, light:act.isCrit ? 1.25 : 1 });
      return 1000 * shieldBash.contact / speedMul;
    }

    // 对所有承受直接伤害的目标叠加受击白光火花特效（敌我双方皆生效）
    const seenHitKeys = new Set();
    for (const { pt, act } of targetPts) {
      if (act.kind !== 'damage') continue;
      const key = `${act.targetSide}:${act.targetId}`;
      if (seenHitKeys.has(key)) continue;
      seenHitKeys.add(key);
      if ((act.amount || 0) > 0) {
        this.spawnAt(
          act.isCrit ? { fx: 'impacts/crit-hit', pal: 'gold' } : { fx: 'impacts/hit-flash', pal: 'holy' },
          pt.x,
          pt.y,
          { speedMul: Math.min(2.8, speedMul * 1.15), light: 1.15 }
        );
      } else if ((act.absorbed || 0) > 0) {
        const blockAngle = this._resolveAngle('guard', act.targetSide, null, null);
        this.spawnAt({ fx: 'impacts/shield-block', pal: 'water' }, pt.x, pt.y, { angle: blockAngle, speedMul });
      }
    }

    if (spec.place === 'caster') {
      if (casterPt) {
        const casterAngle = this._resolveAngle(kind, e.side, casterPt, targetPts[0]?.pt || null);
        this.spawnAt(spec, casterPt.x, casterPt.y, { angle: casterAngle, speedMul });
      }
      return;
    }

    // 1. 弹道类：从施法者竖向/瞄准飞行至目标卡片！
    if (kind === 'projectile' && targetPts.length > 0) {
      targetPts.slice(0, 2).forEach(({ pt, act }) => {
        this.spawnProjectile(spec, casterPt, pt, {
          side: e.side,
          speedMul,
          isCrit: Boolean(act.isCrit),
        });
      });
      return;
    }

    // 2. 射线/喷射类：居中放在施法者与目标连线中点并严格指向目标！
    if (kind === 'beam' && targetPts.length > 0) {
      const cx = targetPts.reduce((s, x) => s + x.pt.x, 0) / targetPts.length;
      const cy = targetPts.reduce((s, x) => s + x.pt.y, 0) / targetPts.length;
      const midX = casterPt ? (casterPt.x + cx) * 0.5 : cx;
      const midY = casterPt ? (casterPt.y + cy) * 0.5 : cy;
      const angle = this._resolveAngle('beam', e.side, casterPt, { x: cx, y: cy });
      this.spawnAt(spec, midX, midY, { angle, speedMul, light: 1.05 });
      return;
    }

    // 3. AOE 范围类：在受击目标质心爆发
    if (spec.place === 'aoe' || targetPts.length >= 3) {
      if (targetPts.length > 0) {
        const cx = targetPts.reduce((s, x) => s + x.pt.x, 0) / targetPts.length;
        const cy = targetPts.reduce((s, x) => s + x.pt.y, 0) / targetPts.length;
        const angle = this._resolveAngle(kind, e.side, casterPt, { x: cx, y: cy });
        this.spawnAt(spec, cx, cy, { angle, speedMul, light: 1.05 });
      } else if (casterPt) {
        this.spawnAt(spec, casterPt.x, casterPt.y, { speedMul });
      }
      return;
    }

    // 4. 单体挥砍 / 爆发
    if (targetPts.length > 0) {
      targetPts.slice(0, 2).forEach(({ pt, act }) => {
        const angle = this._resolveAngle(kind, e.side, casterPt, pt);
        this.spawnAt(spec, pt.x, pt.y, { angle, speedMul });
        if (act.isCrit && e.actionType === 'basic') {
          this.spawnAt(ACTION_VFX_MAP.crit_bonus, pt.x, pt.y, { speedMul });
        }
      });
    } else if (casterPt) {
      this.spawnAt(spec, casterPt.x, casterPt.y, { speedMul });
    }
  }

  clear() {
    this.active = [];
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
    if (this.ctx && this.w > 0 && this.h > 0) {
      this.ctx.clearRect(0, 0, this.w, this.h);
    }
  }

  _startLoop() {
    if (this._raf) return;
    this._lastTs = performance.now();
    const tick = (ts) => {
      const rawDt = Math.min(0.05, Math.max(0.004, (ts - this._lastTs) / 1000));
      this._lastTs = ts;

      // 顿帧期间保持当前冲击画面定格，松开后继续顺滑播放
      if (this.frozen) {
        if (this.active.length > 0) this._raf = requestAnimationFrame(tick);
        return;
      }

      clearFrame(this.frame);
      const next = [];
      for (const item of this.active) {
        const dt = rawDt * item.speedMul;
        item.age += dt;

        // 弹道轨迹推进（缓入加速命中，视觉干脆有力）
        if (item.travel) {
          const tr = item.travel;
          const u = Math.min(1, item.age / tr.dur);
          const eased = u * u * (2 - u);
          item.fx.options.x = Math.round(tr.sx + (tr.ex - tr.sx) * eased);
          item.fx.options.y = Math.round(tr.sy + (tr.ey - tr.sy) * eased);
          if (u >= 1 && !tr.impacted) {
            tr.impacted = true;
            item.fx.stop();
            if (tr.onImpact) tr.onImpact();
          }
        } else if (item.isLoop && item.age >= item.maxLife * 0.65) {
          item.fx.stop();
        }

        try {
          item.fx.update(dt);
          item.fx.draw(this.frame, 'back');
          item.fx.draw(this.frame, 'front');
        } catch {
          continue;
        }
        if (!item.fx.done() && item.age < item.maxLife + 0.35) {
          next.push(item);
        }
      }
      this.active = next;

      composite(this.frame, this.imgData.data, null, 1.0);
      this.ctx.putImageData(this.imgData, 0, 0);

      if (this.active.length > 0) {
        this._raf = requestAnimationFrame(tick);
      } else {
        this._raf = 0;
        this.ctx.clearRect(0, 0, this.w, this.h);
      }
    };
    this._raf = requestAnimationFrame(tick);
  }
}

/**
 * 技能详情弹窗实时循环像素预览播放器
 * - 支持「竖向 (vertical)」与「横向 (horizontal)」及「镜像 (mirror)」实时切换
 * - 根据旋转后真实包围盒自适应画布尺寸，确保竖向箭矢/火球/射线零裁切完整居中
 */
export class SkillPreviewPlayer {
  constructor() {
    this._raf = 0;
    this._token = 0;
  }

  stop() {
    this._token += 1;
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  async play(canvasEl, spec, { vertical = true, mirror = false } = {}) {
    this.stop();
    if (!canvasEl || !spec?.fx) return;
    const token = this._token;
    const mod = await loadPixelfxModule(spec.fx);
    if (!mod || token !== this._token || !canvasEl.isConnected) return;

    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    const directional = isDirectionalFx(spec.fx);
    const angle = directional && vertical ? -Math.PI / 2 : 0;
    // 先算旋转后包围盒尺寸，再将中心对齐到画布正中
    const probe = resolveOrientedPlacement(mod, 0, 0, { angle, mirror });
    const cw = probe.outW;
    const ch = probe.outH;
    const placed = resolveOrientedPlacement(mod, cw / 2, ch / 2, { angle, mirror, anchorAtOrigin: mod === shieldBash });

    canvasEl.width = cw;
    canvasEl.height = ch;
    const frame = createFrame(cw, ch);
    const imgData = ctx.createImageData(cw, ch);

    let seed = 3;
    const makeFx = () => {
      const o = {
        x: placed.x,
        y: placed.y,
        flip: placed.flip,
        angle: placed.angle,
        seed: (seed = (seed + 5) % 97),
        light: 1.0,
      };
      if (spec.pal && PAL[spec.pal]) o.palette = PAL[spec.pal];
      return createFx(mod, o);
    };

    let fx = makeFx();
    let pauseLeft = 0;
    let lastTs = performance.now();

    const step = (ts) => {
      if (token !== this._token || !canvasEl.isConnected) return;
      const dt = Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000));
      lastTs = ts;

      if (pauseLeft > 0) {
        pauseLeft -= dt;
        if (pauseLeft <= 0) fx = makeFx();
      } else {
        try {
          fx.update(dt * 0.68);
          clearFrame(frame);
          fx.draw(frame, 'back');
          fx.draw(frame, 'front');
          composite(frame, imgData.data, null, 1.0);
          ctx.putImageData(imgData, 0, 0);
        } catch {
          return;
        }
        if (fx.done()) {
          pauseLeft = 0.32;
        }
      }
      this._raf = requestAnimationFrame(step);
    };
    this._raf = requestAnimationFrame(step);
  }
}
