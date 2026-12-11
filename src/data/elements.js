/**
 * ============================================================================
 * 放置 RPG V8.0 —— 元素系统底层接口 (ELEMENT_CONFIG & resolveElementReaction)
 * ----------------------------------------------------------------------------
 * - 定义 5 种元素标签：none / ice / fire / lightning / water，与伤害类型 (physical / magic) 正交独立；
 * - V8.0 不正式启用元素反应（ELEMENT_CONFIG.reactionsEnabled === false），也不引入元素抗性伤害公式；
 * - 预留 resolveElementReaction() 统一接口，在 reactionsEnabled === false 时严格零副作用：
 *   不产生额外伤害、不消耗元素附着、不生成新状态、不改动资源与统计。
 * ============================================================================
 */

export const ELEMENTS = Object.freeze({
  none: Object.freeze({
    id: 'none',
    name: '无元素',
    color: '#cbd5e1',
    icon: '⚪',
    auraStatusId: null,
  }),
  ice: Object.freeze({
    id: 'ice',
    name: '冰霜',
    color: '#38bdf8',
    icon: '❄️',
    auraStatusId: 'frost',
  }),
  fire: Object.freeze({
    id: 'fire',
    name: '烈焰',
    color: '#fb923c',
    icon: '🔥',
    auraStatusId: 'burn',
  }),
  lightning: Object.freeze({
    id: 'lightning',
    name: '雷霆',
    color: '#facc15',
    icon: '⚡',
    auraStatusId: null,
  }),
  water: Object.freeze({
    id: 'water',
    name: '潮汐',
    color: '#2dd4bf',
    icon: '💧',
    auraStatusId: 'wet',
  }),
});

export const ELEMENT_IDS = Object.freeze(Object.keys(ELEMENTS));

/**
 * V8.0 元素反应全局开关：默认严格关闭（false）。
 * 未来独立元素反应版本再启用反应公式与附着消耗规则。
 */
export const ELEMENT_CONFIG = {
  reactionsEnabled: false,
};

export function isValidElement(elementId) {
  return Boolean(elementId && ELEMENTS[elementId]);
}

export function getElementConfig(elementId) {
  return ELEMENTS[elementId] || ELEMENTS.none;
}

/**
 * 预留元素反应处理接口（V8.0 关闭态严格无副作用）
 * @param {object} params
 * @param {object|null} params.source 施法者/攻击者上下文
 * @param {object|null} params.target 受击目标上下文
 * @param {string} params.incomingElement 传入元素 ID ('none'|'ice'|'fire'|'lightning'|'water')
 * @param {object} [params.actionContext] 行动上下文
 * @returns {{
 *   triggered: boolean,
 *   reactionId: string|null,
 *   incomingElement: string,
 *   bonusDamage: number,
 *   consumedAuras: string[],
 *   appliedStatuses: string[],
 *   reason: string
 * }}
 */
export function resolveElementReaction({ source = null, target = null, incomingElement = 'none', actionContext = null } = {}) {
  const el = isValidElement(incomingElement) ? incomingElement : 'none';
  if (!ELEMENT_CONFIG.reactionsEnabled) {
    return {
      triggered: false,
      reactionId: null,
      incomingElement: el,
      bonusDamage: 0,
      consumedAuras: [],
      appliedStatuses: [],
      reason: 'reactions_disabled',
    };
  }
  if (!source || !target || el === 'none') {
    return {
      triggered: false,
      reactionId: null,
      incomingElement: el,
      bonusDamage: 0,
      consumedAuras: [],
      appliedStatuses: [],
      reason: 'no_reaction_candidate',
    };
  }
  // 未来版本在此扩展融化/蒸发/感电/冻结等反应逻辑，V8.0 不实现实际反应公式
  return {
    triggered: false,
    reactionId: null,
    incomingElement: el,
    bonusDamage: 0,
    consumedAuras: [],
    appliedStatuses: [],
    reason: 'not_implemented_in_v8',
  };
}
