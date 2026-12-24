# Juice & Game-Feel Changes Log

> **历史改动日志（v7.22.0，2026-12-09）**：保留当时的手感/音频/HUD 记录；当前系统与文档入口见 [README.md](README.md) 与 [docs/README.md](docs/README.md)。

## 2026-12-09 — v7.22.0 Major Game-Feel, Audio & HUD Accessibility Pass

### Files Added / Changed
- **Added**: `mobile-ui/juice.js` (frozen `FEEL_CONSTANTS`, `JuiceSettings`, `FlashLimiter`, `ArenaShaker`, `HitStopController`, `SoundEngine`, `triggerHaptic`, `HudCounterAnimator`)
- **Modified**: `mobile-ui/pixelVfx.js`, `mobile-ui/index.html`, `mobile-ui/mobile.css`, `mobile-ui/MobileUI.js`, `src/systems/CombatSystem.js`

### Constants Added (`FEEL_CONSTANTS` in `mobile-ui/juice.js`)
| Constant | Value | Purpose |
|---|---:|---|
| `SHAKE_DECAY_PER_SEC` | `2.4` | Real-time trauma decay speed |
| `SHAKE_MAX_OFFSET_X / Y` | `7.5 / 5.5` px | Max visual arena shake offset |
| `SHAKE_MAX_ROT_DEG` | `0.65` deg | Max subtle arena roll |
| `TRAUMA_SMALL / MEDIUM / LARGE / BOSS` | `0.16 / 0.34 / 0.72 / 0.9` | Tiered shake strength (scaled by `trauma²`) |
| `HIT_STOP_CRIT_MS / KILL_MS / BOSS_MS` | `48 / 68 / 105` ms | Real-time PixelFX impact freeze durations |
| `HIT_STOP_MIN_GAP_MS` | `220` ms | Minimum gap between freezes (prevents stutter at high speed) |
| `FLASH_MAX_PER_SEC` | `3` | WCAG 2.3.1 photosensitivity sliding-window flash cap |
| `SFX_IMPACT_PITCH_MIN / MAX` | `0.9 / 1.1` | Per-hit audio pitch variation |
| `SFX_UI_PITCH_MIN / MAX` | `0.96 / 1.05` | Per-click UI audio pitch variation |
| `STREAK_PITCH_STEP / MAX_STEPS` | `0.06 / 6` | Kill-streak combo pitch ladder |
| `COUNTUP_DURATION_MS` | `240` ms | HUD gold / EXP / DPS counter ease duration |

### User Toggles & How to Revert
All settings live in `🎛️ 挂机与战斗设置` (`#m-ov-pane-battlecfg`, persisted under `localStorage['idle_rpg_juice_settings_v1']`):
- `m-cfg-vfx`: Master visual FX toggle
- `m-cfg-sfx` & `m-cfg-sfx-vol`: Synthesized WebAudio SFX toggle + 0–100% volume slider
- `m-cfg-shake-scale`: Trauma screen shake intensity slider (0% = completely off)
- `m-cfg-hitstop`: Crit / Kill Hit-Stop toggle
- `m-cfg-flashes`: Edge flash toggle (capped ≤ 3/sec)
- `m-cfg-reduce-motion`: Reduce Motion master toggle (auto-reads OS `prefers-reduced-motion`; disables shake, hit-stop, and all looping CSS animations while keeping static end states)

To revert: toggle any option off in `🎛️ 挂机与战斗设置` (or enable `减弱动态效果`), or revert commit `v7.22.0` on `gem-test`.
