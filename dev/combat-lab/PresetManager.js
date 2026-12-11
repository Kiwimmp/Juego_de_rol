/**
 * Combat Lab 预设管理：独立 localStorage key，绝不复用正式存档。
 */
const STORAGE_KEY = 'idle_rpg_combat_lab_presets_v1';
const SCHEMA_VERSION = 1;
const GAME_VERSION = '8.0.2';

function safeParse(raw, fallback) {
  try { return JSON.parse(raw); } catch { return fallback; }
}

export class PresetManager {
  constructor(onChange = null) {
    this.onChange = onChange;
  }

  _read() {
    if (typeof localStorage === 'undefined') return [];
    const arr = safeParse(localStorage.getItem(STORAGE_KEY), []);
    return Array.isArray(arr) ? arr : [];
  }

  _write(list) {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    }
    this.onChange?.(this.list());
  }

  list() {
    return this._read();
  }

  save(name, data) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('预设名称不能为空');
    const list = this._read();
    const record = {
      schemaVersion: SCHEMA_VERSION,
      gameVersion: GAME_VERSION,
      name: clean,
      savedAt: new Date().toISOString(),
      data: this._sanitize(data),
    };
    const idx = list.findIndex((p) => p.name === clean);
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    this._write(list);
    return record;
  }

  load(name) {
    return this._read().find((p) => p.name === name) || null;
  }

  remove(name) {
    const list = this._read().filter((p) => p.name !== name);
    this._write(list);
  }

  duplicate(name, newName) {
    const p = this.load(name);
    if (!p) throw new Error('预设不存在');
    return this.save(newName, p.data);
  }

  exportJSON(name) {
    const p = this.load(name);
    if (!p) throw new Error('预设不存在');
    return JSON.stringify(p, null, 2);
  }

  importJSON(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new Error('JSON 解析失败'); }
    if (!parsed || typeof parsed !== 'object') throw new Error('预设格式无效');
    if (!parsed.name) throw new Error('缺少预设名称');
    if (parsed.schemaVersion !== SCHEMA_VERSION) throw new Error(`不支持的预设版本：${parsed.schemaVersion}`);
    if (!parsed.data || typeof parsed.data !== 'object') throw new Error('缺少预设数据');
    return this.save(parsed.name, parsed.data);
  }

  _sanitize(data) {
    // 仅保留可序列化字段，防止函数/原型污染；不做业务 ID 强校验（ID 由页面加载时校验）
    const clone = JSON.parse(JSON.stringify(data ?? {}));
    return clone;
  }
}

export { STORAGE_KEY, SCHEMA_VERSION, GAME_VERSION };
