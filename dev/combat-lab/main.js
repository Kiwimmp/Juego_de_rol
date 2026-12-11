/**
 * Combat Lab 入口
 */
import { CombatLab } from './CombatLab.js';

const root = document.getElementById('combat-lab');
if (root) {
  window.combatLab = new CombatLab(root);
}
