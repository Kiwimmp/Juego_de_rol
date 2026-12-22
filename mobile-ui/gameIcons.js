import { gearById } from '../src/data/gear.js';
/**
 * ============================================================================
 * 统一 Game-icons.net 矢量图标引擎 (CC BY 3.0)
 * ----------------------------------------------------------------------------
 * 所有界面（战斗技能栏 / 英雄立绘技能槽 / 技能图标仓库 / 技能详情弹卡 /
 * 分支技能树节点 / 敌方行动意图 / Buff&Debuff / 底部导航与全局菜单）
 * 统一从此模块取用同一套正版 Game-icons.net 矢量图标，确保视觉语言 100% 一致。
 *
 * 图标来源：https://game-icons.net/ (CC BY 3.0 — Lorc, Delapouite, sbed, Skoll)
 * ============================================================================
 */

import { GAME_ICON_PATHS } from './gameIconsData.js';

/**
 * 113 个技能的精确 Game-icons 映射表：{ key, color, roleTag }
 */
export const SKILL_ICON_MAP = {
  // ==================== V8.0 12 固定角色全部 108 技能图标 ====================
  // 1. 圣盾骑士
  sk_passive: { key: 'shield', color: '#60a5fa', roleTag: '核心被动' },
  sk_a1: { key: 'shield_bash', color: '#3b82f6', roleTag: '盾击眩晕' },
  sk_a2: { key: 'taunt', color: '#f59e0b', roleTag: '强制挑衅' },
  sk_a3: { key: 'castle', color: '#38bdf8', roleTag: '自身护盾' },
  sk_a4: { key: 'shield_reflect', color: '#60a5fa', roleTag: '伤害分担' },
  sk_a5: { key: 'shield', color: '#0ea5e9', roleTag: '队友护盾' },
  sk_iron: { key: 'shield_reflect', color: '#ffbb71', roleTag: '格挡反击' },
  sk_i1: { key: 'shield', color: '#ffbb71', roleTag: '格挡' },
  sk_i2: { key: 'stomp', color: '#ffbb71', roleTag: '失衡' },
  sk_i3: { key: 'war_horn', color: '#ffbb71', roleTag: '群嘲' },
  sk_i4: { key: 'castle', color: '#ffbb71', roleTag: '群体反击' },
  sk_oath: { key: 'heart', color: '#76dfce', roleTag: '誓约链接' },
  sk_g1: { key: 'angel_wings', color: '#76dfce', roleTag: '转移净化' },
  sk_g2: { key: 'hero_helm', color: '#76dfce', roleTag: '代受' },
  sk_g3: { key: 'heal', color: '#76dfce', roleTag: '生命共享' },
  sk_g4: { key: 'crown', color: '#76dfce', roleTag: '绝对守护' },
  sk_light: { key: 'holy', color: '#ffdd85', roleTag: '圣光循环' },
  sk_l2: { key: 'droplet', color: '#ffdd85', roleTag: '净化治疗' },
  sk_l3: { key: 'aura', color: '#ffdd85', roleTag: '护盾复制' },
  sk_l4: { key: 'sunbeams', color: '#ffdd85', roleTag: '圣光裁决' },
  // 2. 狂战守卫
  bg_passive: { key: 'blood_sword', color: '#ef4444', roleTag: '核心被动' },
  bg_a1: { key: 'axe', color: '#ef4444', roleTag: '重斩攒怒' },
  bg_a2: { key: 'taunt', color: '#f97316', roleTag: '前排战吼' },
  bg_a3: { key: 'crossed_swords', color: '#f43f5e', roleTag: '血怒反击' },
  bg_a4: { key: 'heart', color: '#10b981', roleTag: '耗怒回血' },
  bg_a5: { key: 'buff_up', color: '#f97316', roleTag: '狂暴姿态' },
  bg_a6: { key: 'shield', color: '#fb923c', roleTag: '不屈护盾' },
  bg_u1: { key: 'cleave', color: '#fbbf24', roleTag: '终极群斩' },
  bg_u2: { key: 'blood_sword', color: '#fbbf24', roleTag: '终极重生' },
  // 3. 暗影刺客
  sa_execution: { key: 'execute', color: '#fb7185', roleTag: '连环暗杀' },
  sa_breach: { key: 'broken_shield', color: '#fb923c', roleTag: '洞察破绽' },
  sa_hunt: { key: 'daggers', color: '#c084fc', roleTag: '如影随形' },
  sa_d2: { key: 'backstab', color: '#fb7185', roleTag: '封喉' },
  sa_d3: { key: 'execute', color: '#f43f5e', roleTag: '残月刃' },
  sa_b2: { key: 'broken_shield', color: '#fb923c', roleTag: '裂甲横扫' },
  sa_b3: { key: 'dagger', color: '#fdba74', roleTag: '断筋' },
  sa_h1: { key: 'bullseye', color: '#d8b4fe', roleTag: '撒网' },
  sa_h2: { key: 'dagger', color: '#a78bfa', roleTag: '追踪飞刃' },
  sa_h3: { key: 'backstab', color: '#818cf8', roleTag: '猎影突进' },
  sa_h4: { key: 'daggers', color: '#9333ea', roleTag: '夜幕围猎' },
  sa_passive: { key: 'dagger', color: '#a855f7', roleTag: '核心被动' },
  sa_a1: { key: 'daggers', color: '#c084fc', roleTag: '突袭攒杀' },
  sa_a2: { key: 'bullseye', color: '#e879f9', roleTag: '致命准备' },
  sa_a3: { key: 'backstab', color: '#a855f7', roleTag: '切后背刺' },
  sa_a4: { key: 'skull', color: '#818cf8', roleTag: '暗影隐匿' },
  sa_a5: { key: 'broken_shield', color: '#f43f5e', roleTag: '穿甲打击' },
  sa_a6: { key: 'execute', color: '#dc2626', roleTag: '满杀爆发' },
  sa_u1: { key: 'execute', color: '#fbbf24', roleTag: '残血斩杀' },
  sa_u2: { key: 'backstab', color: '#fbbf24', roleTag: '切后穿甲' },
  // 4. 连击武者
  cf_passive: { key: 'fist', color: '#10b981', roleTag: '核心被动' },
  cf_a1: { key: 'buff_up', color: '#34d399', roleTag: '蓄势攒气' },
  cf_a2: { key: 'crossed_swords', color: '#10b981', roleTag: '三段连击' },
  cf_a3: { key: 'broken_shield', color: '#f59e0b', roleTag: '四段破甲' },
  cf_a4: { key: 'tornado', color: '#22c55e', roleTag: '六段疾风' },
  cf_a5: { key: 'spear', color: '#38bdf8', roleTag: '同列贯穿' },
  cf_a6: { key: 'lightning', color: '#34d399', roleTag: '极限蓄力' },
  cf_u1: { key: 'whirlwind', color: '#fbbf24', roleTag: '终极百裂' },
  cf_u2: { key: 'fist', color: '#fbbf24', roleTag: '终极八连' },
  // 5. 冰霜法师
  fm_passive: { key: 'frost', color: '#38bdf8', roleTag: '核心被动' },
  fm_a1: { key: 'ice_bolt', color: '#38bdf8', roleTag: '冰刺攒寒' },
  fm_a2: { key: 'frost', color: '#0ea5e9', roleTag: '全体降攻' },
  fm_a3: { key: 'ice_bolt', color: '#60a5fa', roleTag: '魔穿穿刺' },
  fm_a4: { key: 'shockwave', color: '#7dd3fc', roleTag: '寒能爆裂' },
  fm_a5: { key: 'shield', color: '#38bdf8', roleTag: '寒冰护盾' },
  fm_a6: { key: 'taunt', color: '#818cf8', roleTag: '极寒压制' },
  fm_u1: { key: 'frost', color: '#fbbf24', roleTag: '终极零度' },
  fm_u2: { key: 'ice_bolt', color: '#fbbf24', roleTag: '终极冰棺' },
  // 6. 烈焰法师
  flm_passive: { key: 'fire', color: '#f97316', roleTag: '核心被动' },
  flm_a1: { key: 'fire', color: '#f97316', roleTag: '火球攒热' },
  flm_a2: { key: 'fire_wave', color: '#ef4444', roleTag: '烈焰攒热' },
  flm_a3: { key: 'aoe', color: '#f97316', roleTag: '全体风暴' },
  flm_a4: { key: 'stars', color: '#fb923c', roleTag: '蓄热增伤' },
  flm_a5: { key: 'meteor', color: '#dc2626', roleTag: '蓄热爆炎' },
  flm_a6: { key: 'fire_wave', color: '#ea580c', roleTag: '横排狱火' },
  flm_u1: { key: 'meteor', color: '#fbbf24', roleTag: '终极火雨' },
  flm_u2: { key: 'fire', color: '#fbbf24', roleTag: '终极焚天' },
  // 7. 雷霆法师
  tm_passive: { key: 'lightning', color: '#eab308', roleTag: '核心被动' },
  tm_a1: { key: 'lightning', color: '#facc15', roleTag: '雷击攒荷' },
  tm_a2: { key: 'lightning_storm', color: '#eab308', roleTag: '连锁弹射' },
  tm_a3: { key: 'shockwave', color: '#f59e0b', roleTag: '电磁冲击' },
  tm_a4: { key: 'stars', color: '#fde047', roleTag: '电流充能' },
  tm_a5: { key: 'lightning_storm', color: '#f97316', roleTag: '超载追加' },
  tm_a6: { key: 'aoe', color: '#eab308', roleTag: '全体破魔' },
  tm_u1: { key: 'lightning_storm', color: '#fbbf24', roleTag: '终极天雷' },
  tm_u2: { key: 'lightning', color: '#fbbf24', roleTag: '终极审判' },
  // 8. 潮汐法师
  tdm_passive: { key: 'droplet', color: '#06b6d4', roleTag: '核心被动' },
  tdm_a1: { key: 'droplet', color: '#22d3ee', roleTag: '水弹循环' },
  tdm_a2: { key: 'whirlwind', color: '#06b6d4', roleTag: '全体巨浪' },
  tdm_a3: { key: 'arcane', color: '#38bdf8', roleTag: '同列贯穿' },
  tdm_a4: { key: 'heal', color: '#10b981', roleTag: '全队清泉' },
  tdm_a5: { key: 'shield', color: '#22d3ee', roleTag: '潮汐护盾' },
  tdm_a6: { key: 'tornado', color: '#0ea5e9', roleTag: '漩涡易伤' },
  tdm_u1: { key: 'aoe', color: '#fbbf24', roleTag: '终极海神' },
  tdm_u2: { key: 'shield_reflect', color: '#fbbf24', roleTag: '终极攻盾' },
  // 9. 生命祭司
  lp_passive: { key: 'heal', color: '#22c55e', roleTag: '核心被动' },
  lp_a1: { key: 'heal', color: '#22c55e', roleTag: '单体治疗' },
  lp_a2: { key: 'heart', color: '#4ade80', roleTag: '持续治疗' },
  lp_a3: { key: 'aura', color: '#10b981', roleTag: '生机扩散' },
  lp_a4: { key: 'stars', color: '#34d399', roleTag: '提前绽放' },
  lp_a5: { key: 'shield', color: '#22c55e', roleTag: '自然庇护' },
  lp_a6: { key: 'sunbeams', color: '#86efac', roleTag: '延长续疗' },
  lp_u1: { key: 'aura', color: '#fbbf24', roleTag: '终极生命树' },
  lp_u2: { key: 'heal', color: '#fbbf24', roleTag: '终极复苏' },
  // 10. 圣光主教
  hb_passive: { key: 'sunbeams', color: '#facc15', roleTag: '核心被动' },
  hb_a1: { key: 'heal', color: '#fde047', roleTag: '单体圣光' },
  hb_a2: { key: 'sunbeams', color: '#facc15', roleTag: '高额急救' },
  hb_a3: { key: 'aura', color: '#eab308', roleTag: '群体祷言' },
  hb_a4: { key: 'shield', color: '#f59e0b', roleTag: '圣光守护' },
  hb_a5: { key: 'heart', color: '#10b981', roleTag: '紧急救援' },
  hb_a6: { key: 'stars', color: '#38bdf8', roleTag: '战地复活' },
  hb_u1: { key: 'sunbeams', color: '#fbbf24', roleTag: '终极神迹' },
  hb_u2: { key: 'shield_reflect', color: '#fbbf24', roleTag: '终极免死' },
  // 11. 诅咒术士
  cw_passive: { key: 'skull', color: '#c084fc', roleTag: '核心被动' },
  cw_a1: { key: 'skull', color: '#a855f7', roleTag: '虚弱降攻' },
  cw_a2: { key: 'broken_shield', color: '#c084fc', roleTag: '双抗侵蚀' },
  cw_a3: { key: 'taunt', color: '#818cf8', roleTag: '灵魂降伤' },
  cw_a4: { key: 'bullseye', color: '#e879f9', roleTag: '破灭易伤' },
  cw_a5: { key: 'arcane', color: '#a855f7', roleTag: '暗蚀削盾' },
  cw_a6: { key: 'plague', color: '#d946ef', roleTag: '诅咒扩散' },
  cw_u1: { key: 'aoe', color: '#fbbf24', roleTag: '终极深渊' },
  cw_u2: { key: 'skull', color: '#fbbf24', roleTag: '终极崩解' },
  // 12. 战歌吟游者
  wb_passive: { key: 'lyre', color: '#14b8a6', roleTag: '核心被动' },
  wb_a1: { key: 'lyre', color: '#14b8a6', roleTag: '全队战歌' },
  wb_a2: { key: 'shield', color: '#2dd4bf', roleTag: '全队守护' },
  wb_a3: { key: 'bullseye', color: '#f59e0b', roleTag: '单体暴击' },
  wb_a4: { key: 'stars', color: '#38bdf8', roleTag: '能量回响' },
  wb_a5: { key: 'buff_up', color: '#5eead4', roleTag: '战斗节拍' },
  wb_a6: { key: 'sword', color: '#f97316', roleTag: '胜利序曲' },
  wb_u1: { key: 'lyre', color: '#fbbf24', roleTag: '终极交响' },
  wb_u2: { key: 'aura', color: '#fbbf24', roleTag: '终极乐章' },

  // ---- 勇者 (novice) ----
  nov_slash: { key: 'sword', color: '#60a5fa', roleTag: '单体输出' },
  nov_taunt_guard: { key: 'shield_bash', color: '#38bdf8', roleTag: '守护嘲讽' },
  nov_pierce_shot: { key: 'bow', color: '#34d399', roleTag: '后排毒箭' },
  nov_ember_bolt: { key: 'fire', color: '#f97316', roleTag: '前排破甲' },
  nov_battle_hymn: { key: 'lyre', color: '#10b981', roleTag: '治疗护盾' },
  nov_sweep: { key: 'whirlwind', color: '#f59e0b', roleTag: '群体攻击' },
  nov_guard_strike: { key: 'shield_bash', color: '#38bdf8', roleTag: '攻防一体' },
  nov_first_aid: { key: 'heal', color: '#10b981', roleTag: '治疗回复' },
  nov_p_resolve: { key: 'heart', color: '#a855f7', roleTag: '个人被动' },
  nov_p_swift: { key: 'lightning', color: '#38bdf8', roleTag: '个人被动' },
  nov_p_bond: { key: 'aura', color: '#eab308', roleTag: '全队光环' },

  // ---- 坦克 (tank) ----
  tank_fortress_vow: { key: 'castle', color: '#38bdf8', roleTag: '群体护盾' },
  tank_aegis_pulse: { key: 'shield_reflect', color: '#60a5fa', roleTag: '护盾守护' },
  tank_titan_bulwark: { key: 'shield', color: '#0ea5e9', roleTag: '终极壁垒' },
  tank_shield_slam: { key: 'shield_bash', color: '#3b82f6', roleTag: '嘲讽控制' },
  tank_iron_recovery: { key: 'heart', color: '#10b981', roleTag: '自我复苏' },
  tank_bastion_crush: { key: 'fist', color: '#60a5fa', roleTag: '防御重击' },
  tank_shockwave: { key: 'shockwave', color: '#f59e0b', roleTag: '群体震荡' },
  tank_earthshatter: { key: 'broken_shield', color: '#f97316', roleTag: '前排破甲' },
  tank_dread_domain: { key: 'taunt', color: '#a855f7', roleTag: '群体威压' },
  tank_p_aegis_aura: { key: 'shield_reflect', color: '#eab308', roleTag: '全队光环' },
  tank_p_phalanx: { key: 'castle', color: '#eab308', roleTag: '全队光环' },
  tank_p_adamant: { key: 'shield', color: '#38bdf8', roleTag: '个人被动' },
  tank_p_regen: { key: 'heart', color: '#22c55e', roleTag: '个人被动' },
  tank_p_sunder: { key: 'broken_shield', color: '#f97316', roleTag: '全队光环' },
  tank_p_intimidate: { key: 'taunt', color: '#c084fc', roleTag: '全队光环' },

  // ---- 战士 (warrior) ----
  war_whirlwind: { key: 'whirlwind', color: '#f97316', roleTag: '群体攻击' },
  war_blood_cleave: { key: 'blood_sword', color: '#f43f5e', roleTag: '吸血打击' },
  war_sunder: { key: 'broken_shield', color: '#f59e0b', roleTag: '破甲重击' },
  war_front_breaker: { key: 'axe', color: '#ef4444', roleTag: '前排劈斩' },
  war_execute: { key: 'execute', color: '#dc2626', roleTag: '斩杀爆发' },
  war_crimson_nova: { key: 'aoe', color: '#f43f5e', roleTag: '血怒震爆' },
  war_vampiric_fury: { key: 'blood_sword', color: '#fb7185', roleTag: '多段吸血' },
  war_sky_splitter: { key: 'cleave', color: '#f97316', roleTag: '终极群斩' },
  war_dread_charge: { key: 'stomp', color: '#ef4444', roleTag: '崩阵践踏' },
  war_p_bloodlust: { key: 'blood_sword', color: '#f43f5e', roleTag: '个人被动' },
  war_p_battle_hardened: { key: 'hero_helm', color: '#a855f7', roleTag: '个人被动' },
  war_p_berserk_edge: { key: 'axe', color: '#f97316', roleTag: '个人被动' },
  war_p_war_banner: { key: 'aura', color: '#eab308', roleTag: '全队光环' },
  war_p_breaker: { key: 'broken_shield', color: '#f59e0b', roleTag: '全队光环' },
  war_p_momentum: { key: 'buff_up', color: '#eab308', roleTag: '全队光环' },

  // ---- 刺客 (assassin) ----
  asn_shadow_step: { key: 'backstab', color: '#a855f7', roleTag: '切后突袭' },
  asn_twin_fang: { key: 'daggers', color: '#e879f9', roleTag: '双刃连刺' },
  asn_venom_cut: { key: 'poison', color: '#22c55e', roleTag: '淬毒持续' },
  asn_blade_fan: { key: 'shuriken', color: '#c084fc', roleTag: '群体飞刃' },
  asn_siphon_blade: { key: 'blood_sword', color: '#f43f5e', roleTag: '吸血瞬杀' },
  asn_phantom_slash: { key: 'crossed_swords', color: '#d946ef', roleTag: '幻影连斩' },
  asn_death_mark: { key: 'skull', color: '#ef4444', roleTag: '斩杀印记' },
  asn_nightmare_dance: { key: 'shuriken', color: '#a855f7', roleTag: '终极千刃' },
  asn_plague_burst: { key: 'plague', color: '#4ade80', roleTag: '瘟疫群毒' },
  asn_p_lethal: { key: 'dagger', color: '#f43f5e', roleTag: '个人被动' },
  asn_p_shadow_haste: { key: 'backstab', color: '#c084fc', roleTag: '个人被动' },
  asn_p_leech: { key: 'blood_sword', color: '#fb7185', roleTag: '个人被动' },
  asn_p_ambush_aura: { key: 'skull', color: '#eab308', roleTag: '全队光环' },
  asn_p_venom: { key: 'poison', color: '#22c55e', roleTag: '个人被动' },
  asn_p_chronic: { key: 'plague', color: '#4ade80', roleTag: '个人被动' },

  // ---- 射手 (archer) ----
  arc_rapid_volley: { key: 'bow', color: '#34d399', roleTag: '多段连射' },
  arc_piercing_arrow: { key: 'bow', color: '#10b981', roleTag: '穿透狙击' },
  arc_arrow_rain: { key: 'volley', color: '#22c55e', roleTag: '群体箭雨' },
  arc_headshot: { key: 'bullseye', color: '#f59e0b', roleTag: '精准爆头' },
  arc_wind_pierce: { key: 'tornado', color: '#38bdf8', roleTag: '前排贯穿' },
  arc_gale_barrage: { key: 'quiver', color: '#34d399', roleTag: '多段齐射' },
  arc_sniper_shot: { key: 'bullseye', color: '#ef4444', roleTag: '终极狙杀' },
  arc_tempest_storm: { key: 'volley', color: '#10b981', roleTag: '风暴万箭' },
  arc_skyfall: { key: 'volley', color: '#38bdf8', roleTag: '天降箭幕' },
  arc_p_eagle_eye: { key: 'bullseye', color: '#f59e0b', roleTag: '个人被动' },
  arc_p_quickdraw: { key: 'bow', color: '#34d399', roleTag: '个人被动' },
  arc_p_steady_aim: { key: 'quiver', color: '#10b981', roleTag: '个人被动' },
  arc_p_wind_aura: { key: 'tornado', color: '#eab308', roleTag: '全队光环' },
  arc_p_rainmaster: { key: 'volley', color: '#22c55e', roleTag: '全队光环' },
  arc_p_quiver: { key: 'quiver', color: '#38bdf8', roleTag: '全队光环' },

  // ---- 法师 (mage) ----
  mag_arcane_nova: { key: 'arcane', color: '#818cf8', roleTag: '奥术群伤' },
  mag_meteor_lance: { key: 'meteor', color: '#f97316', roleTag: '星陨射线' },
  mag_frost_burst: { key: 'frost', color: '#38bdf8', roleTag: '极寒爆裂' },
  mag_chain_lightning: { key: 'lightning_storm', color: '#facc15', roleTag: '雷霆链击' },
  mag_void_lance: { key: 'arcane', color: '#a855f7', roleTag: '虚空穿刺' },
  mag_solar_flare: { key: 'fire', color: '#f97316', roleTag: '烈阳焚天' },
  mag_arcane_disintegrate: { key: 'lightning', color: '#818cf8', roleTag: '奥术解离' },
  mag_cataclysm: { key: 'meteor', color: '#ef4444', roleTag: '末日星陨' },
  mag_flame_wave: { key: 'fire_wave', color: '#f97316', roleTag: '前排焰浪' },
  mag_p_arcane_focus: { key: 'arcane', color: '#818cf8', roleTag: '个人被动' },
  mag_p_mana_surge: { key: 'passive', color: '#38bdf8', roleTag: '个人被动' },
  mag_p_elemental_mastery: { key: 'stars', color: '#c084fc', roleTag: '个人被动' },
  mag_p_wisdom_aura: { key: 'aura', color: '#eab308', roleTag: '全队光环' },
  mag_p_pyro: { key: 'fire', color: '#f97316', roleTag: '个人被动' },
  mag_p_permafrost: { key: 'frost', color: '#38bdf8', roleTag: '全队光环' },
  mag_p_shatter: { key: 'ice_bolt', color: '#60a5fa', roleTag: '全队光环' },

  // ---- 牧师 (priest) ----
  pri_holy_mend: { key: 'heal', color: '#10b981', roleTag: '单体治疗' },
  pri_divine_sanctuary: { key: 'sunbeams', color: '#38bdf8', roleTag: '群体庇护' },
  pri_smite: { key: 'holy', color: '#facc15', roleTag: '神圣惩击' },
  pri_flash_heal: { key: 'heal', color: '#34d399', roleTag: '瞬发急救' },
  pri_holy_nova: { key: 'angel_wings', color: '#fde047', roleTag: '圣光群伤' },
  pri_prayer_renewal: { key: 'sunbeams', color: '#22c55e', roleTag: '群体治疗' },
  pri_angelic_touch: { key: 'angel_wings', color: '#34d399', roleTag: '天使治愈' },
  pri_miracle: { key: 'sunbeams', color: '#facc15', roleTag: '神迹群疗' },
  pri_judgement_day: { key: 'holy', color: '#f59e0b', roleTag: '末日审判' },
  pri_p_grace_aura: { key: 'angel_wings', color: '#eab308', roleTag: '全队光环' },
  pri_p_devotion: { key: 'holy', color: '#fde047', roleTag: '个人被动' },
  pri_p_sanctified: { key: 'shield_reflect', color: '#38bdf8', roleTag: '个人被动' },
  pri_p_blessed_shield: { key: 'shield', color: '#eab308', roleTag: '全队光环' },
  pri_p_mercy: { key: 'heart', color: '#34d399', roleTag: '个人被动' },
  pri_p_judgement: { key: 'sunbeams', color: '#f59e0b', roleTag: '全队光环' },

  // ---- 辅助 (support) ----
  sup_war_hymn: { key: 'war_horn', color: '#f59e0b', roleTag: '破阵乐章' },
  sup_soothing_ballad: { key: 'lyre', color: '#10b981', roleTag: '群体治愈' },
  sup_sonic_bolt: { key: 'sound_waves', color: '#06b6d4', roleTag: '后排音刃' },
  sup_rally_chord: { key: 'buff_up', color: '#38bdf8', roleTag: '鼓舞护盾' },
  sup_dissonance: { key: 'sound_waves', color: '#a855f7', roleTag: '前排破甲' },
  sup_symphony_heal: { key: 'lyre', color: '#34d399', roleTag: '群体交响' },
  sup_crescendo: { key: 'war_horn', color: '#f97316', roleTag: '狂想高潮' },
  sup_heroic_finale: { key: 'crown', color: '#facc15', roleTag: '史诗终章' },
  sup_harvest_waltz: { key: 'farm_wheat', color: '#22c55e', roleTag: '丰收圆舞' },
  sup_aegis_chorus: { key: 'shield_reflect', color: '#38bdf8', roleTag: '圣盾合唱' },
  sup_p_war_anthem: { key: 'war_horn', color: '#eab308', roleTag: '全队光环' },
  sup_p_guardian_march: { key: 'shield', color: '#38bdf8', roleTag: '全队光环' },
  sup_p_fortune_tune: { key: 'shop_coins', color: '#facc15', roleTag: '全队光环' },
  sup_p_crit_symphony: { key: 'lyre', color: '#f97316', roleTag: '全队光环' },
  sup_p_ward: { key: 'shield_reflect', color: '#06b6d4', roleTag: '全队光环' },
  sup_p_harvest: { key: 'farm_wheat', color: '#4ade80', roleTag: '全队光环' },
};

/**
 * 渲染正版 Game-icons.net SVG（512×512，自动继承 currentColor）
 */
export const ATTRIBUTE_ICON_MAP = {
  str: { key: 'crossed_swords', color: '#f87171', label: '力量' },
  vit: { key: 'heart', color: '#4ade80', label: '体质' },
  end: { key: 'shield', color: '#60a5fa', label: '坚韧' },
  agi: { key: 'tornado', color: '#22d3ee', label: '敏捷' },
  per: { key: 'bullseye', color: '#fbbf24', label: '感知' },
  spi: { key: 'arcane', color: '#c084fc', label: '精神' },
};

/** 属性图标（六维，Game-icons.net 同风格） */
export function renderAttributeIcon(id, cls = 'attr-ico') {
  const m = ATTRIBUTE_ICON_MAP[id] || { key: 'arcane', color: '#94a3b8' };
  return `<span class="attr-icon" style="color:${m.color}">${renderGameIcon(m.key, cls)}</span>`;
}

export function renderGameIcon(key, cls = 'gi-svg') {
  const body = GAME_ICON_PATHS[key] || GAME_ICON_PATHS.arcane || '';
  return `<svg class="${cls}" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">${body}</svg>`;
}

/**
 * 统一解析任意技能的图标 key、主题色、定位标签与 SVG 片段
 */
export function resolveSkillVisual(sk, svgClass = 'gi-svg') {
  if (!sk) {
    return { key: 'arcane', color: '#94a3b8', roleTag: '技能', icon: renderGameIcon('arcane', svgClass) };
  }
  const mapped = SKILL_ICON_MAP[sk.id];
  if (mapped) {
    return { ...mapped, icon: renderGameIcon(mapped.key, svgClass) };
  }

  // 语义回退（兼容未来新技能或敌方技能）
  let key = 'sword';
  let color = '#60a5fa';
  let roleTag = '单体输出';

  if (sk.type === 'passive') {
    key = sk.scope === 'party' ? 'aura' : 'passive';
    color = sk.scope === 'party' ? '#eab308' : '#a855f7';
    roleTag = sk.scope === 'party' ? '全队光环' : '个人被动';
  } else if ((sk.shieldMaxHpRatio || 0) > 0 || (sk.shieldAtkMultiplier || 0) > 0) {
    key = 'shield';
    color = '#38bdf8';
    roleTag = '护盾守护';
  } else if ((sk.healAtkMultiplier || 0) > 0 || (sk.healMaxHpRatio || 0) > 0) {
    key = sk.targetType === 'all_allies' ? 'sunbeams' : 'heal';
    color = '#10b981';
    roleTag = '治疗回复';
  } else if ((sk.tauntSeconds || 0) > 0) {
    key = 'taunt';
    color = '#60a5fa';
    roleTag = '嘲讽控制';
  } else if ((sk.dotPctAtk || 0) > 0 || (sk.healBlockSeconds || 0) > 0) {
    key = 'poison';
    color = '#a855f7';
    roleTag = '持续/禁疗';
  } else if ((sk.executeBonus || 0) > 0) {
    key = 'execute';
    color = '#ef4444';
    roleTag = '斩杀爆发';
  } else if ((sk.defDownPct || 0) > 0 || (sk.atkDownPct || 0) > 0) {
    key = 'broken_shield';
    color = '#f97316';
    roleTag = '削弱破防';
  } else if ((sk.healRatio || 0) > 0) {
    key = 'blood_sword';
    color = '#f43f5e';
    roleTag = '吸血打击';
  } else if (sk.targetType === 'all_enemies' || sk.targetType === 'front_row' || sk.targetType === 'back_row') {
    const aoeMap = { mage: 'fire', archer: 'volley', warrior: 'whirlwind', tank: 'shockwave', assassin: 'shuriken', support: 'war_horn' };
    key = aoeMap[sk.classId] || 'aoe';
    color = '#f59e0b';
    roleTag = '群体攻击';
  } else {
    const clsMap = { assassin: 'dagger', archer: 'bow', mage: 'arcane', priest: 'holy', support: 'sound_waves', tank: 'shield_bash', warrior: 'axe' };
    key = clsMap[sk.classId] || 'sword';
    color = '#3b82f6';
    roleTag = '单体输出';
  }

  return { key, color, roleTag, icon: renderGameIcon(key, svgClass) };
}

/**
 * 为分支技能树节点选择匹配的 Game-icons 图标
 */
export function resolveTreeNodeVisual(node, skillsMap = null) {
  const firstSkillId = (node?.unlockSkills || [])[0];
  if (firstSkillId && skillsMap && skillsMap[firstSkillId]) {
    return resolveSkillVisual(skillsMap[firstSkillId], 'tree-node-svg');
  }
  const name = node?.name || '';
  if (node?.isCapstone) return { key: 'crown', color: '#facc15', icon: renderGameIcon('crown', 'tree-node-svg') };
  if (/火|焰|焚/.test(name)) return { key: 'fire', color: '#f97316', icon: renderGameIcon('fire', 'tree-node-svg') };
  if (/冰|霜|冻/.test(name)) return { key: 'frost', color: '#38bdf8', icon: renderGameIcon('frost', 'tree-node-svg') };
  if (/毒|瘟/.test(name)) return { key: 'poison', color: '#22c55e', icon: renderGameIcon('poison', 'tree-node-svg') };
  if (/盾|壁|守|铁/.test(name)) return { key: 'shield', color: '#38bdf8', icon: renderGameIcon('shield', 'tree-node-svg') };
  if (/光|圣|疗|愈/.test(name)) return { key: 'sunbeams', color: '#fde047', icon: renderGameIcon('sunbeams', 'tree-node-svg') };
  if (/箭|狙|弓|风/.test(name)) return { key: 'bow', color: '#34d399', icon: renderGameIcon('bow', 'tree-node-svg') };
  if (/歌|乐|弦|音/.test(name)) return { key: 'lyre', color: '#06b6d4', icon: renderGameIcon('lyre', 'tree-node-svg') };
  if (/血|狂|斩|斧/.test(name)) return { key: 'axe', color: '#ef4444', icon: renderGameIcon('axe', 'tree-node-svg') };
  if (/影|刺|刃|暗/.test(name)) return { key: 'daggers', color: '#c084fc', icon: renderGameIcon('daggers', 'tree-node-svg') };
  return { key: 'stars', color: '#93c5fd', icon: renderGameIcon('stars', 'tree-node-svg') };
}

/**
 * 武器正版 Game-icons.net 图标映射（与技能图标 100% 同风格、同色域发光徽章）
 */
export const WEAPON_ICON_MAP = {
  iron_sword: { key: 'wpn_iron_sword', color: '#9ca3af', label: '铁铸长剑' },
  hunter_blade: { key: 'wpn_hunter_blade', color: '#22c55e', label: '猎魔战刃' },
  rune_greatsword: { key: 'wpn_rune_greatsword', color: '#3b82f6', label: '符文重剑' },
  mithril_katana: { key: 'wpn_mithril_katana', color: '#a855f7', label: '秘银太刀' },
  dawn_greatsword: { key: 'wpn_dawn_greatsword', color: '#f59e0b', label: '破晓巨刃' },
  battle_axe: { key: 'wpn_battle_axe', color: '#ef4444', label: '狂战重斧' },
  twin_daggers: { key: 'wpn_twin_daggers', color: '#e879f9', label: '淬毒双匕' },
  elven_bow: { key: 'wpn_elven_bow', color: '#34d399', label: '精灵长弓' },
  arcane_staff: { key: 'wpn_arcane_staff', color: '#38bdf8', label: '星辉法杖' },
  holy_mace: { key: 'wpn_holy_mace', color: '#facc15', label: '圣光权杖' },
  crystal_wand: { key: 'wpn_crystal_wand', color: '#818cf8', label: '奥术魔杖' },
  halberd: { key: 'wpn_halberd', color: '#f97316', label: '战戟' },
  greatsword: { key: 'wpn_greatsword', color: '#60a5fa', label: '双手大剑' },
  shard_sword: { key: 'wpn_shard_sword', color: '#c084fc', label: '裂晶魔剑' },
};

const WEAPON_BY_RARITY = {
  common: 'iron_sword',
  uncommon: 'hunter_blade',
  rare: 'rune_greatsword',
  epic: 'mithril_katana',
  legendary: 'dawn_greatsword',
};

const WEAPON_BY_CLASS = {
  warrior: 'battle_axe',
  assassin: 'twin_daggers',
  archer: 'elven_bow',
  mage: 'arcane_staff',
  priest: 'holy_mace',
  support: 'crystal_wand',
  tank: 'iron_sword',
  novice: 'iron_sword',
};

/**
 * 兼容旧存档的武器图标与品质色
 */
export function resolveWeaponVisual(item = null, heroClassId = null, svgClass = 'gi-wpn-svg') {
  let typeId = null;
  if (item?.weaponIcon && WEAPON_ICON_MAP[item.weaponIcon]) {
    typeId = item.weaponIcon;
  } else {
    const name = item?.name || '';
    if (/破晓/.test(name)) typeId = 'dawn_greatsword';
    else if (/秘银|太刀/.test(name)) typeId = 'mithril_katana';
    else if (/符文|重剑/.test(name)) typeId = 'rune_greatsword';
    else if (/猎魔|战刃/.test(name)) typeId = 'hunter_blade';
    else if (/铁铸|长剑/.test(name)) typeId = 'iron_sword';
    else if (/斧/.test(name)) typeId = 'battle_axe';
    else if (/匕|双刃/.test(name)) typeId = 'twin_daggers';
    else if (/弓/.test(name)) typeId = 'elven_bow';
    else if (/法杖/.test(name)) typeId = 'arcane_staff';
    else if (/魔杖/.test(name)) typeId = 'crystal_wand';
    else if (/权杖|圣锤/.test(name)) typeId = 'holy_mace';
    else if (/戟/.test(name)) typeId = 'halberd';
    else if (item?.rarity && WEAPON_BY_RARITY[item.rarity]) typeId = WEAPON_BY_RARITY[item.rarity];
    else if (heroClassId && WEAPON_BY_CLASS[heroClassId]) typeId = WEAPON_BY_CLASS[heroClassId];
    else typeId = 'iron_sword';
  }
  const meta = WEAPON_ICON_MAP[typeId] || WEAPON_ICON_MAP.iron_sword;
  const color = item?.color || meta.color;
  return {
    typeId,
    key: meta.key,
    color,
    label: meta.label,
    icon: equipmentImage(legacyWeapons[typeId] || "items/weapons/" + typeId, svgClass),
  };
}

function equipmentImage(path, cls) {
  return '<img class="' + cls + ' gear-sprite" src="../assets/pixel/' + path + '.png" alt="">';
}

// Older saves use weaponIcon or a rarity, without a template ID.
const legacyWeapons = {
  battle_axe:'gear/berserker_guard_1', twin_daggers:'gear/shadow_assassin_1',
  holy_mace:'gear/holy_bishop_1', crystal_wand:'gear/frost_mage_2',
  arcane_staff:'gear/thunder_mage_1', halberd:'gear/berserker_guard_3',
  shard_sword:'gear/shadow_assassin_2', greatsword:'items/weapons/rune_greatsword',
};
const legacyArmor = {
  eq_armor_empty:'plate_armor', eq_armor_leather:'hide_armor', eq_armor_mail:'mail_armor',
  eq_armor_plate:'plate_armor', eq_armor_rune:'robe_armor', eq_armor_dragon:'mail_armor',
  eq_helm_knight:'plate_helm', eq_helm_hood:'hide_helm', eq_helm_iron:'plate_helm',
  eq_helm_crest:'mail_helm', eq_helm_abyss:'robe_helm', eq_pants_cloth:'robe_pants',
  eq_pants_leather:'hide_pants', eq_pants_steel:'mail_pants', eq_pants_greaves:'plate_pants',
  eq_amulet_wood:'amulet_pendant',
};

const EQUIP_SLOT_ICON_TIERS = {
  armor: {
    empty: 'eq_armor_empty',
    common: 'eq_armor_leather',
    uncommon: 'eq_armor_mail',
    rare: 'eq_armor_plate',
    epic: 'eq_armor_rune',
    legendary: 'eq_armor_dragon',
    defaultColor: '#60a5fa',
  },
  helm: {
    empty: 'eq_helm_knight',
    common: 'eq_helm_hood',
    uncommon: 'eq_helm_iron',
    rare: 'eq_helm_knight',
    epic: 'eq_helm_crest',
    legendary: 'eq_helm_abyss',
    defaultColor: '#93c5fd',
  },
  pants: {
    empty: 'eq_pants_cloth',
    common: 'eq_pants_cloth',
    uncommon: 'eq_pants_leather',
    rare: 'eq_pants_steel',
    epic: 'eq_pants_greaves',
    legendary: 'eq_pants_greaves',
    defaultColor: '#38bdf8',
  },
  ring: {
    empty: 'eq_ring_plain',
    common: 'eq_ring_plain',
    uncommon: 'eq_ring_plain',
    rare: 'eq_ring_gem',
    epic: 'eq_ring_fire',
    legendary: 'eq_ring_eternal',
    defaultColor: '#f59e0b',
  },
  amulet: {
    empty: 'eq_amulet_pendant',
    common: 'eq_amulet_wood',
    uncommon: 'eq_amulet_pendant',
    rare: 'eq_amulet_necklace',
    epic: 'eq_amulet_soul',
    legendary: 'eq_amulet_oracle',
    defaultColor: '#c084fc',
  },
};

/**
 * 统一解析六个装备部位的 LibreSprite 贴图
 */
export function resolveEquipVisual(slotId, item = null, heroClassId = null, svgClass = 'gi-wpn-svg') {
  const t = gearById[item?.templateId];
  if (t) {
    return { typeId:t.id, key:t.icon, color:item.color || '#93c5fd', label:t.name,
      icon:equipmentImage('gear/' + t.id, svgClass) };
  }
  if (slotId === 'weapon') {
    return resolveWeaponVisual(item, heroClassId, svgClass);
  }
  const tier = EQUIP_SLOT_ICON_TIERS[slotId] || EQUIP_SLOT_ICON_TIERS.armor;
  const key = item?.rarity && tier[item.rarity] ? tier[item.rarity] : item ? tier.rare : tier.empty;
  const color = item?.color || tier.defaultColor;
  return {
    typeId: `${slotId}_${item?.rarity || 'empty'}`,
    key,
    color,
    label: slotId,
    icon: equipmentImage('gear/' + (legacyArmor[key] || key.slice(3)), svgClass),
  };
}

/**
 * 批量水合静态 HTML 中带 data-gicon="<key>" 的容器为正版 Game-icons SVG
 */
export function hydrateStaticGameIcons(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  const nodes = root.querySelectorAll('[data-gicon]');
  let count = 0;
  nodes.forEach((el) => {
    const key = el.dataset.gicon;
    const cls = el.dataset.giconCls || 'gi-svg';
    if (key && GAME_ICON_PATHS[key]) {
      el.innerHTML = renderGameIcon(key, cls);
      count += 1;
    }
  });
  return count;
}
