// Spice loop and 2026 Solar-Eclipse Cinematic HUD. DOM only, zero render-path risk.
// Preserves all HUD DOM IDs (#spice-hud, #spice-count, #spice-time, #spice-speed,
// #spice-nav, #spice-msg) and zero per-frame DOM writes unless values change.

const SPAWN_YAW = 2.4;

const HUD_CSS = `
#spice-hud {
  position: fixed; inset: 0; pointer-events: none; z-index: 60;
  font-family: "Segoe UI", "Inter", ui-sans-serif, system-ui, sans-serif;
  color: #fff5e1;
  user-select: none;
  opacity: 1;
  visibility: visible;
  transition: opacity 320ms ease, visibility 320ms ease;
}
#spice-hud.menu-hidden {
  opacity: 0;
  pointer-events: none;
  visibility: hidden;
}
body.menu-open #hint {
  opacity: 0 !important;
  pointer-events: none !important;
}

/* Subtle cinematic edge corona glow that warms softly at top worm speed */
#spice-hud .dune-vignette {
  position: fixed; inset: 0; pointer-events: none;
  background:
    radial-gradient(120% 70% at 50% 0%, rgba(16, 10, 4, 0.36) 0%, transparent 45%),
    radial-gradient(120% 55% at 50% 100%, rgba(6, 22, 26, 0.34) 0%, transparent 42%);
  opacity: 0.85;
}
#spice-hud .dune-surge {
  position: fixed; inset: 0; pointer-events: none;
  box-shadow: inset 0 0 96px rgba(242, 166, 66, 0.34);
  opacity: 0;
  transition: opacity 280ms ease, box-shadow 320ms ease;
}
#spice-hud .dune-surge.prescience {
  box-shadow:
    inset 0 0 124px rgba(255, 198, 78, 0.56),
    inset 0 0 42px rgba(255, 232, 160, 0.36);
}

/* ---- Top-left: Solar Eclipse Spice Ring ---- */
#spice-hud .hud-spice {
  position: absolute; top: 22px; left: 26px;
  display: flex; align-items: center; gap: 14px;
  padding: 6px 18px 6px 6px;
}
#spice-hud .hud-spice::before {
  content: ""; position: absolute; inset: -34px -54px -34px -44px; z-index: -1;
  background: radial-gradient(closest-side, rgba(8, 6, 4, 0.56) 0%, rgba(8, 6, 4, 0.24) 52%, rgba(8, 6, 4, 0) 100%);
  pointer-events: none;
}
#spice-hud .spice-orb {
  position: relative; width: 52px; height: 52px; flex-shrink: 0;
  border-radius: 50%;
  box-shadow:
    0 -3px 16px rgba(242, 166, 66, 0.38),
    0 4px 14px rgba(56, 172, 188, 0.28);
}
#spice-hud .spice-orb svg { width: 52px; height: 52px; overflow: visible; }
#spice-hud .spice-ring-bg {
  fill: rgba(8, 6, 4, 0.52);
  stroke: rgba(255, 224, 166, 0.22);
  stroke-width: 1;
}
#spice-hud .spice-ring-fill {
  fill: none;
  stroke: #f5b352;
  stroke-width: 1.8;
  stroke-linecap: round;
  transform: rotate(-90deg);
  transform-origin: 26px 26px;
  filter: drop-shadow(0 0 6px rgba(245, 179, 82, 0.85));
  transition: stroke-dashoffset 420ms cubic-bezier(0.22, 1, 0.36, 1);
}
#spice-hud .spice-orb-core {
  fill: #ffe8b8;
  filter: drop-shadow(0 0 7px rgba(255, 210, 120, 0.9));
}
#spice-hud .hud-label {
  font-size: 9px; font-weight: 400; letter-spacing: 0.42em;
  text-transform: uppercase; color: rgba(224, 192, 148, 0.82);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.9);
}
#spice-hud #spice-count {
  margin-top: 2px;
  font-size: 26px; font-weight: 200; letter-spacing: 0.14em;
  font-variant-numeric: tabular-nums;
  color: #fff6e6;
  text-shadow: 0 0 16px rgba(245, 179, 82, 0.35), 0 1px 10px rgba(0, 0, 0, 0.9);
  transition: color 250ms ease, text-shadow 250ms ease;
}
#spice-hud .spice-chain {
  margin-top: 2px;
  font-size: 9px; font-weight: 400; letter-spacing: 0.30em;
  text-transform: uppercase;
  color: #ffd07a;
  text-shadow: 0 0 12px rgba(245, 179, 82, 0.72), 0 1px 8px rgba(0, 0, 0, 0.95);
  min-height: 12px;
  opacity: 0;
  transition: opacity 260ms ease;
}
#spice-hud .spice-chain.show { opacity: 1; }
#spice-hud .spice-flare {
  position: absolute; left: 26px; top: 26px; width: 0; height: 1px;
  background: linear-gradient(90deg, transparent, #fff7e2 50%, transparent);
  box-shadow: 0 0 14px 2px rgba(255, 200, 108, 0.85);
  transform: translate(-50%, -50%);
  opacity: 0;
  transition: width 360ms ease, opacity 360ms ease;
}
#spice-hud .hud-spice.pulse .spice-flare { width: 150px; opacity: 1; }
#spice-hud .hud-spice.pulse #spice-count {
  color: #ffe3a3;
  text-shadow: 0 0 24px rgba(255, 196, 92, 0.95);
}

/* ---- Top-center: Eclipse Horizon Compass & Countdown ---- */
#spice-hud .hud-center {
  position: absolute; top: 18px; left: 50%; transform: translateX(-50%);
  text-align: center; min-width: 240px; padding: 6px 26px 8px;
}
#spice-hud .hud-center::before {
  content: ""; position: absolute; inset: -32px -72px -34px -72px; z-index: -1;
  background: radial-gradient(closest-side, rgba(8, 6, 4, 0.56) 0%, rgba(8, 6, 4, 0.22) 52%, rgba(8, 6, 4, 0) 100%);
  pointer-events: none;
}
#spice-hud .hud-hairline {
  width: 196px; height: 1px; margin: 5px auto;
  background: linear-gradient(90deg, transparent, rgba(245, 179, 82, 0.55) 50%, transparent);
  position: relative;
}
#spice-hud .hud-hairline::after {
  content: ""; position: absolute; left: 50%; top: 50%;
  width: 4px; height: 4px; border-radius: 50%;
  transform: translate(-50%, -50%);
  background: #ffe9be;
  box-shadow: 0 0 10px 2px rgba(245, 179, 82, 0.85);
}
#spice-hud #spice-time {
  font-size: 25px; font-weight: 200; letter-spacing: 0.24em; text-indent: 0.24em;
  font-variant-numeric: tabular-nums;
  color: #fff6e6;
  text-shadow: 0 0 16px rgba(245, 179, 82, 0.28), 0 1px 10px rgba(0, 0, 0, 0.92);
  transition: color 240ms ease;
}
#spice-hud #spice-nav {
  margin-top: 2px;
  font-size: 11px; font-weight: 400; letter-spacing: 0.30em; text-indent: 0.30em;
  text-transform: uppercase;
  color: #f6b65c;
  text-shadow: 0 0 14px rgba(242, 166, 66, 0.55), 0 1px 8px rgba(0, 0, 0, 0.92);
}
#spice-hud #spice-feat {
  margin-top: 7px;
  min-height: 15px;
  font-size: 10px; font-weight: 500; letter-spacing: 0.30em; text-indent: 0.30em;
  text-transform: uppercase;
  color: #ffe3a3;
  text-shadow: 0 0 16px rgba(245, 179, 82, 0.88), 0 1px 8px rgba(0, 0, 0, 0.96);
  opacity: 0;
  transform: translateY(-4px);
  transition: opacity 240ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  white-space: nowrap;
}
#spice-hud #spice-feat.show {
  opacity: 1;
  transform: translateY(0);
}

/* ---- Top-right: Velocity & Anamorphic Flare Gauge ---- */
#spice-hud .hud-vel {
  position: absolute; top: 20px; right: 26px;
  text-align: right; min-width: 190px; padding: 6px 6px 8px 24px;
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}
#spice-hud .hud-vel::before {
  content: ""; position: absolute; inset: -34px -44px -36px -60px; z-index: -1;
  background: radial-gradient(closest-side, rgba(8, 6, 4, 0.56) 0%, rgba(8, 6, 4, 0.24) 52%, rgba(8, 6, 4, 0) 100%);
  pointer-events: none;
}
body.ov-open #spice-hud .hud-vel {
  transform: translateX(-340px);
}
#spice-hud .vel-row {
  display: flex; align-items: baseline; justify-content: flex-end; gap: 8px;
}
#spice-hud #spice-speed {
  font-size: 32px; font-weight: 100; letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums; line-height: 1;
  color: #fff7e8;
  text-shadow: 0 0 18px rgba(245, 179, 82, 0.38), 0 1px 10px rgba(0, 0, 0, 0.92);
}
#spice-hud .vel-unit {
  font-size: 9px; letter-spacing: 0.34em; color: rgba(224, 192, 148, 0.8);
}
#spice-hud .vel-bar {
  position: relative; width: 168px; height: 1px; margin: 7px 0 6px auto;
  background: linear-gradient(90deg, transparent, rgba(255, 224, 166, 0.22));
}
#spice-hud .vel-bar-fill {
  position: absolute; right: 0; top: 0; height: 1px; width: 0%;
  background: linear-gradient(90deg, rgba(79, 170, 184, 0.6), #f2aa4c 55%, #fff8e6);
  box-shadow: 0 0 12px rgba(245, 179, 82, 0.85);
}
#spice-hud .vel-bar-fill::before {
  content: ""; position: absolute; left: -2px; top: 50%;
  width: 5px; height: 5px; border-radius: 50%;
  transform: translateY(-50%);
  background: #fff9ec;
  box-shadow: 0 0 10px 2px rgba(255, 212, 130, 0.9);
}
#spice-hud .vel-state {
  font-size: 9px; font-weight: 400; letter-spacing: 0.36em; text-transform: uppercase;
  color: rgba(126, 198, 208, 0.88);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.95);
  transition: color 240ms ease, text-shadow 240ms ease;
}
#spice-hud .vel-state.riding {
  color: #ffd588;
  text-shadow: 0 0 14px rgba(245, 179, 82, 0.78), 0 1px 8px rgba(0, 0, 0, 0.95);
}
#spice-hud .vel-meta {
  margin-top: 3px;
  font-size: 9px; letter-spacing: 0.24em; text-transform: uppercase;
  color: rgba(214, 186, 148, 0.68);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.92);
}

/* ---- 3D Projected Solar-Diamond Waypoint Pin ---- */
#spice-hud .spice-pin {
  position: fixed; left: 0; top: 0;
  transform: translate(-50%, -50%);
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  opacity: 0; transition: opacity 200ms ease;
  pointer-events: none;
}
#spice-hud .spice-pin.show { opacity: 1; }
#spice-hud .spice-pin-diamond {
  width: 11px; height: 11px;
  border: 1px solid rgba(255, 224, 152, 0.9);
  background: rgba(242, 166, 66, 0.22);
  transform: rotate(45deg);
  box-shadow: 0 0 14px rgba(245, 179, 82, 0.85), inset 0 0 6px rgba(255, 240, 196, 0.6);
}
#spice-hud .spice-pin-dist {
  font-size: 9px; font-weight: 400; letter-spacing: 0.24em;
  color: #ffe8b8;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.95), 0 0 12px rgba(245, 179, 82, 0.65);
}

/* ---- Bottom-center: Optical Ability Dock ---- */
#spice-hud .hud-abilities {
  position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%);
  display: flex; align-items: center; gap: 4px;
  padding: 7px 22px;
  background: linear-gradient(90deg, transparent 0%, rgba(8, 7, 5, 0.56) 10%, rgba(8, 7, 5, 0.56) 90%, transparent 100%);
}
#spice-hud .hud-abilities::before {
  content: ""; position: absolute; left: 10%; right: 10%; top: 0; height: 1px;
  background: linear-gradient(90deg, transparent, rgba(245, 179, 82, 0.42), transparent);
}
#spice-hud .hud-abilities::after {
  content: ""; position: absolute; left: 18%; right: 18%; bottom: 0; height: 1px;
  background: linear-gradient(90deg, transparent, rgba(79, 170, 184, 0.35), transparent);
}
#spice-hud .hud-kit-badge {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 72px;
  margin-right: 8px;
  padding: 3px 9px;
  border-radius: 2px;
  border: 1px solid rgba(79, 170, 184, 0.52);
  background: rgba(7, 30, 36, 0.72);
  font-size: 8.5px; font-weight: 500; letter-spacing: 0.28em; text-indent: 0.28em;
  text-transform: uppercase;
  color: #8de0ec;
  text-shadow: 0 0 10px rgba(79, 170, 184, 0.55);
  white-space: nowrap;
  transition: all 240ms ease;
}
#spice-hud .hud-kit-badge.riding {
  border-color: rgba(245, 179, 82, 0.72);
  background: rgba(42, 22, 6, 0.78);
  color: #ffe3a3;
  text-shadow: 0 0 12px rgba(245, 179, 82, 0.78);
  box-shadow: 0 0 14px rgba(245, 179, 82, 0.30);
}
#spice-hud .ab-slot {
  position: relative;
  display: flex; align-items: center; gap: 7px;
  padding: 4px 12px 6px;
  font-size: 9px; letter-spacing: 0.24em; text-transform: uppercase;
  color: rgba(226, 202, 168, 0.80);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.95);
  white-space: nowrap;
  transition: color 180ms ease, text-shadow 180ms ease, opacity 180ms ease;
}
#spice-hud .ab-slot:not(:last-child)::after {
  content: ""; position: absolute; right: 0; top: 22%; bottom: 26%; width: 1px;
  background: rgba(245, 179, 82, 0.22);
}
#spice-hud .ab-key {
  display: inline-grid; place-items: center;
  width: 17px; height: 17px; border-radius: 50%; flex-shrink: 0;
  border: 1px solid rgba(245, 179, 82, 0.42);
  font-size: 9px; letter-spacing: 0; font-weight: 400;
  color: #ffe6b6;
  background: rgba(14, 10, 6, 0.55);
  transition: all 180ms ease;
}
#spice-hud .ab-cd {
  position: absolute;
  left: 0; bottom: 0;
  height: 1.5px;
  width: 0%;
  background: linear-gradient(90deg, rgba(242, 170, 76, 0.42), #ffd88a, #fff8e6);
  box-shadow: 0 0 8px rgba(245, 179, 82, 0.65);
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms ease;
}
#spice-hud .ab-slot.cooldown {
  opacity: 0.46;
}
#spice-hud .ab-slot.cooldown .ab-cd {
  opacity: 0.95;
}
#spice-hud .ab-slot.active {
  opacity: 1;
  color: #fff8ea;
  text-shadow: 0 0 14px rgba(255, 198, 100, 0.92);
}
#spice-hud .ab-slot.active .ab-key {
  border-color: #fff3d6;
  background: rgba(242, 170, 76, 0.42);
  box-shadow: 0 0 14px 2px rgba(245, 179, 82, 0.85);
  color: #ffffff;
}
#spice-hud .ab-slot.active .ab-cd {
  opacity: 1;
  box-shadow: 0 0 12px 1px rgba(255, 206, 118, 0.95);
}

/* ---- Center Cinematic Event Banner ---- */
#spice-hud .hud-msg-wrap {
  position: absolute; top: 20%; left: 50%; transform: translateX(-50%);
  text-align: center; pointer-events: none;
  opacity: 0; transition: opacity 320ms ease;
}
#spice-hud .hud-msg-wrap.show { opacity: 1; }
#spice-hud .hud-msg-flare {
  width: 280px; height: 1px; margin: 8px auto;
  background: linear-gradient(90deg, transparent, rgba(255, 226, 166, 0.85) 50%, transparent);
  box-shadow: 0 0 14px rgba(245, 179, 82, 0.7);
}
#spice-hud #spice-msg {
  font-size: clamp(18px, 2.4vw, 30px);
  font-weight: 200;
  letter-spacing: 0.46em;
  text-indent: 0.46em;
  text-transform: uppercase;
  color: #fff6e2;
  text-shadow: 0 0 22px rgba(245, 179, 82, 0.78), 0 2px 14px rgba(0, 0, 0, 0.85);
}

/* ---- 2026 Solar-Eclipse End-of-Run Summary Card ---- */
#spice-hud .spice-summary {
  position: fixed; left: 50%; top: 50%;
  transform: translate(-50%, -48%);
  width: min(460px, 88vw);
  padding: 28px 32px 24px;
  text-align: center;
  background:
    radial-gradient(90% 50% at 50% 0%, rgba(214, 134, 42, 0.22), transparent 72%),
    radial-gradient(90% 50% at 50% 100%, rgba(28, 120, 134, 0.22), transparent 72%),
    rgba(8, 7, 5, 0.84);
  border-top: 1px solid rgba(245, 179, 82, 0.45);
  border-bottom: 1px solid rgba(79, 170, 184, 0.38);
  backdrop-filter: blur(12px);
  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.65);
  opacity: 0;
  transition: opacity 420ms ease, transform 420ms ease;
  pointer-events: none;
}
#spice-hud .spice-summary.show {
  opacity: 1;
  transform: translate(-50%, -50%);
}
#spice-hud .sum-title {
  font-size: 20px; font-weight: 200; letter-spacing: 0.42em; text-indent: 0.42em;
  text-transform: uppercase; color: #fff6e2;
  text-shadow: 0 0 18px rgba(245, 179, 82, 0.72);
}
#spice-hud .sum-grid {
  display: grid; grid-template-columns: 1fr 1fr; gap: 16px 20px;
  margin: 22px 0 20px;
}
#spice-hud .sum-stat-label {
  font-size: 9px; letter-spacing: 0.34em; text-transform: uppercase;
  color: rgba(214, 184, 144, 0.76);
}
#spice-hud .sum-stat-val {
  margin-top: 4px;
  font-size: 22px; font-weight: 200; letter-spacing: 0.14em;
  font-variant-numeric: tabular-nums;
  color: #fff6e6;
}
#spice-hud .sum-stat-wide {
  grid-column: 1 / -1;
  padding-top: 10px;
  border-top: 1px solid rgba(245, 179, 82, 0.20);
}
#spice-hud .sum-stat-wide .sum-stat-val {
  font-size: 26px;
  color: #ffe3a3;
  text-shadow: 0 0 18px rgba(245, 179, 82, 0.65);
}
#spice-hud .sum-foot {
  font-size: 10px; letter-spacing: 0.34em; text-transform: uppercase;
  color: #f6b65c;
  text-shadow: 0 0 12px rgba(245, 179, 82, 0.55);
}
`;

const RING_CIRC = 2 * Math.PI * 21; // r=21 -> 131.947

/**
 * Pure placement helper (also exported for offline verification).
 * Picks a spice target point guaranteed outside every monument exclusion circle
 * and inside `maxRadius`. On `first === true`, aligns directly through the Gate Pylons
 * along the opening spawn sightline (`SPAWN_YAW = 2.4 rad`).
 */
export function pickClearSpiceTarget(px, pz, facing, first, exclusionZones = [], maxRadius = 210) {
  const isClear = (x, z) => {
    if (Math.hypot(x, z) > maxRadius) return false;
    for (let i = 0; i < exclusionZones.length; i++) {
      const ez = exclusionZones[i];
      const minD = (ez.r || 10) + 5.5;
      const dx = x - ez.x;
      const dz = z - ez.z;
      if (dx * dx + dz * dz < minD * minD) return false;
    }
    return true;
  };

  if (first) {
    // Scenic opening sightline: straight down the avenue framed by the colossal Gate Pylons (62 m)
    const fx = Math.sin(SPAWN_YAW);
    const fz = Math.cos(SPAWN_YAW);
    for (const d of [46, 78, 38, 62]) {
      const tx = px + fx * d;
      const tz = pz + fz * d;
      if (isClear(tx, tz)) return { x: tx, z: tz };
    }
  }

  const f = Number.isFinite(facing) ? facing : SPAWN_YAW;
  for (let attempt = 0; attempt < 32; attempt++) {
    const dist = 68 + Math.random() * 68;
    const spread = (Math.random() - 0.5) * (attempt < 16 ? 1.45 : Math.PI * 2);
    const a = f + spread;
    const tx = px + Math.sin(a) * dist;
    const tz = pz + Math.cos(a) * dist;
    if (isClear(tx, tz)) return { x: tx, z: tz };
  }

  // Fallback safe open dune ring
  return { x: Math.sin(SPAWN_YAW) * 56, z: Math.cos(SPAWN_YAW) * 56 };
}

export class SpiceGame {
  /**
   * @param {import("../character/controller.js").CharacterController} character
   * @param {{ exclusionZones?: Array<{x:number,z:number,r:number}>, audio?: any, beacon?: any, spray?: any, rig?: any, scene?: any, terrain?: any, spells?: any }} [opts]
   */
  constructor(character, opts = {}) {
    this.ch = character;
    this.exclusionZones = opts.exclusionZones || [];
    this.audio = opts.audio || null;
    this.beacon = opts.beacon || null;
    this.spray = opts.spray || null;
    this.rig = opts.rig || null;
    this.scene = opts.scene || null;
    this.terrain = opts.terrain || null;
    this.spells = opts.spells || null;

    let cycleSec = 120;
    if (typeof window !== "undefined" && window.location && window.location.search) {
      const q = new URLSearchParams(window.location.search).get("cycle");
      const n = q ? Number(q) : NaN;
      if (Number.isFinite(n) && n >= 5 && n <= 600) cycleSec = n;
    }
    this.cycleSec = cycleSec;
    this.count = 0; this.total = 12; this.timeLeft = cycleSec;
    this.started = false; this.done = false;
    this.combo = 0; this.maxCombo = 0; this.comboTimer = 0;
    this.ruinsSmashed = 0; this.peakKmh = 0; this.elapsed = 0;
    this.score = 0;
    this._menuOpen = false;
    this._featTimer = 0;
    this._hudTime = 0;
    this._prescienceOn = false;
    this._kitMode = "";
    this._slotNames = ["", "", "", "", ""];
    this._slotCdPct = [-1, -1, -1, -1, -1];
    this._slotActive = [false, false, false, false, false];
    this._slotCooldown = [false, false, false, false, false];
    this.target = { x: 0, z: 56 };
    this._place(true);

    if (typeof document !== "undefined") {
      const style = document.createElement("style");
      style.textContent = HUD_CSS;
      document.head.appendChild(style);

      const el = document.createElement("div");
      el.id = "spice-hud";
      el.innerHTML =
        '<div class="dune-vignette"></div>' +
        '<div class="dune-surge" id="dune-surge"></div>' +

        '<div class="spice-pin" id="spice-pin">' +
          '<div class="spice-pin-diamond"></div>' +
          '<div class="spice-pin-dist" id="spice-pin-dist"></div>' +
        '</div>' +

        '<div class="hud-spice" id="hud-spice">' +
          '<div class="spice-orb">' +
            '<div class="spice-flare"></div>' +
            '<svg viewBox="0 0 52 52">' +
              '<circle class="spice-ring-bg" cx="26" cy="26" r="21" />' +
              '<circle class="spice-ring-fill" id="spice-ring" cx="26" cy="26" r="21" ' +
                'stroke-dasharray="' + RING_CIRC.toFixed(2) + '" stroke-dashoffset="' + RING_CIRC.toFixed(2) + '" />' +
              '<circle class="spice-orb-core" cx="26" cy="5" r="2.2" />' +
            '</svg>' +
          '</div>' +
          '<div>' +
            '<div class="hud-label">SPICE</div>' +
            '<div id="spice-count">0 / 12</div>' +
            '<div class="spice-chain" id="spice-chain"></div>' +
          '</div>' +
        '</div>' +

        '<div class="hud-center">' +
          '<div class="hud-label">ECLIPSE CYCLE</div>' +
          '<div id="spice-time">2:00</div>' +
          '<div class="hud-hairline"></div>' +
          '<div id="spice-nav">spice ahead</div>' +
          '<div id="spice-feat"></div>' +
        '</div>' +

        '<div class="hud-vel">' +
          '<div class="vel-row"><div id="spice-speed">0</div><div class="vel-unit">KM/H</div></div>' +
          '<div class="vel-bar"><div class="vel-bar-fill" id="vel-bar-fill"></div></div>' +
          '<div class="vel-state" id="vel-state">ON FOOT</div>' +
          '<div class="vel-meta" id="vel-meta">R RESTART &middot; C GARB &middot; M SOUND</div>' +
        '</div>' +

        '<div class="hud-msg-wrap" id="hud-msg-wrap">' +
          '<div class="hud-msg-flare"></div>' +
          '<div id="spice-msg"></div>' +
          '<div class="hud-msg-flare"></div>' +
        '</div>' +

        '<div class="spice-summary" id="spice-summary">' +
          '<div class="sum-title" id="sum-title">ECLIPSE COMPLETE</div>' +
          '<div class="hud-hairline"></div>' +
          '<div class="sum-grid">' +
            '<div><div class="sum-stat-label">SPICE HARVESTED</div><div class="sum-stat-val" id="sum-spice">0 / 12</div></div>' +
            '<div><div class="sum-stat-label">PEAK SPEED</div><div class="sum-stat-val" id="sum-speed">0 KM/H</div></div>' +
            '<div><div class="sum-stat-label">RUINS SMASHED</div><div class="sum-stat-val" id="sum-ruins">0</div></div>' +
            '<div><div class="sum-stat-label">MAX CHAIN</div><div class="sum-stat-val" id="sum-chain">x0</div></div>' +
            '<div class="sum-stat-wide"><div class="sum-stat-label">STYLE SCORE</div><div class="sum-stat-val" id="sum-score">0</div></div>' +
          '</div>' +
          '<div class="sum-foot">PRESS R TO RIDE AGAIN</div>' +
        '</div>' +

        '<div class="hud-abilities" id="hud-abilities">' +
          '<div class="hud-kit-badge" id="hud-kit-badge">ON FOOT</div>' +
          '<div class="ab-slot" data-ab="1"><span class="ab-key">1</span><span class="ab-name">SAND DASH</span><span class="ab-cd"></span></div>' +
          '<div class="ab-slot" data-ab="2"><span class="ab-key">2</span><span class="ab-name">THUMPER</span><span class="ab-cd"></span></div>' +
          '<div class="ab-slot" data-ab="3"><span class="ab-key">3</span><span class="ab-name">SPICE GEYSER</span><span class="ab-cd"></span></div>' +
          '<div class="ab-slot" data-ab="4"><span class="ab-key">4</span><span class="ab-name">GLASS SPIRES</span><span class="ab-cd"></span></div>' +
          '<div class="ab-slot" data-ab="5"><span class="ab-key">5</span><span class="ab-name">KHAMSIN</span><span class="ab-cd"></span></div>' +
        '</div>';

      document.body.appendChild(el);
      this.elRoot = el;
      this.elSpice = el.querySelector("#hud-spice");
      this.elRing = el.querySelector("#spice-ring");
      this.elCount = el.querySelector("#spice-count");
      this.elChain = el.querySelector("#spice-chain");
      this.elTime = el.querySelector("#spice-time");
      this.elSpeed = el.querySelector("#spice-speed");
      this.elVelBar = el.querySelector("#vel-bar-fill");
      this.elVelState = el.querySelector("#vel-state");
      this.elVelMeta = el.querySelector("#vel-meta");
      this.elSurge = el.querySelector("#dune-surge");
      this.elNav = el.querySelector("#spice-nav");
      this.elFeat = el.querySelector("#spice-feat");
      this.elMsg = el.querySelector("#spice-msg");
      this.elMsgWrap = el.querySelector("#hud-msg-wrap");
      this.elPin = el.querySelector("#spice-pin");
      this.elPinDist = el.querySelector("#spice-pin-dist");
      this.elSummary = el.querySelector("#spice-summary");
      this.elSumTitle = el.querySelector("#sum-title");
      this.elSumSpice = el.querySelector("#sum-spice");
      this.elSumSpeed = el.querySelector("#sum-speed");
      this.elSumRuins = el.querySelector("#sum-ruins");
      this.elSumChain = el.querySelector("#sum-chain");
      this.elSumScore = el.querySelector("#sum-score");
      this.elKitBadge = el.querySelector("#hud-kit-badge");
      this.abSlots = {
        1: el.querySelector('[data-ab="1"]'),
        2: el.querySelector('[data-ab="2"]'),
        3: el.querySelector('[data-ab="3"]'),
        4: el.querySelector('[data-ab="4"]'),
        5: el.querySelector('[data-ab="5"]'),
      };
      this._abSlotArr = [
        this.abSlots[1], this.abSlots[2], this.abSlots[3], this.abSlots[4], this.abSlots[5],
      ];
      this._abNameArr = this._abSlotArr.map((s) => s ? s.querySelector(".ab-name") : null);
      this._abCdArr = this._abSlotArr.map((s) => s ? s.querySelector(".ab-cd") : null);
      this._abTimers = {};
      this._muted = false;
      this._wasRiding = false;
      this._msgTimer = 0;

      const bootGone = () => {
        const b = document.getElementById("boot");
        return !b || b.classList.contains("gone");
      };
      window.addEventListener("pointerdown", () => {
        if (bootGone() && !this._menuOpen) this.started = true;
      });
      window.addEventListener("keydown", (e) => {
        if (e.code === "KeyR" && !this._menuOpen) this.restart();
        if (e.code === "KeyM" && !e.repeat) {
          this._muted = !this._muted;
          if (this.elVelMeta) {
            this.elVelMeta.textContent = this._muted
              ? "R RESTART \u00b7 C GARB \u00b7 M MUTED"
              : "R RESTART \u00b7 C GARB \u00b7 M SOUND";
          }
        }
        if (bootGone() && !this._menuOpen && e.code !== "F1" && e.code !== "KeyM" && e.code !== "KeyC") {
          this.started = true;
        }
        if (!this.spells && !this._menuOpen) {
          const ab = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5 }[e.code];
          if (ab && this.abSlots[ab]) {
            if (!e.repeat && this.audio && this.audio.ability) this.audio.ability(ab);
            const slot = this.abSlots[ab];
            slot.classList.add("active");
            if (ab !== 2) {
              clearTimeout(this._abTimers[ab]);
              this._abTimers[ab] = setTimeout(() => slot.classList.remove("active"), 480);
            }
          }
        }
      });
      window.addEventListener("keyup", (e) => {
        if (!this.spells && e.code === "Digit2" && this.abSlots[2]) {
          this.abSlots[2].classList.remove("active");
        }
      });
    }
  }

  /** Toggle HUD & hint visibility cleanly while the Start Menu / Wardrobe is open. */
  setMenuOpen(open) {
    this._menuOpen = !!open;
    if (this.elRoot) {
      this.elRoot.classList.toggle("menu-hidden", this._menuOpen);
    }
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.toggle("menu-open", this._menuOpen);
    }
  }

  /** Award style points and pop a sleek golden feat toast below the compass. */
  addFeat(label, points = 0) {
    const pts = Number.isFinite(points) && points > 0 ? Math.round(points) : 0;
    if (pts > 0) this.score += pts;
    if (!this.elFeat) return;
    const text = pts > 0 ? ("+" + pts + " \u00b7 " + label) : String(label || "");
    if (!text) return;
    this.elFeat.textContent = text;
    this.elFeat.classList.add("show");
    clearTimeout(this._featTimer);
    this._featTimer = setTimeout(() => {
      if (this.elFeat) this.elFeat.classList.remove("show");
    }, 1600);
  }

  onRuinSmashed() {
    this.ruinsSmashed++;
    this.score += 80;
  }

  _flashMsg(text, ms = 1600) {
    if (!this.elMsg || !this.elMsgWrap) return;
    this.elMsg.textContent = text;
    this.elMsgWrap.classList.toggle("show", !!text);
    clearTimeout(this._msgTimer);
    if (text && ms > 0) {
      this._msgTimer = setTimeout(() => {
        if (!this.done) {
          this.elMsgWrap.classList.remove("show");
          this.elMsg.textContent = "";
        }
      }, ms);
    }
  }

  _showSummary(won) {
    if (!this.elSummary) return;
    this.elSumTitle.textContent = won ? "THE SPICE IS YOURS" : "ECLIPSE COMPLETE";
    this.elSumSpice.textContent = this.count + " / " + this.total;
    this.elSumSpeed.textContent = Math.round(this.peakKmh) + " KM/H";
    this.elSumRuins.textContent = String(this.ruinsSmashed);
    this.elSumChain.textContent = "x" + Math.max(1, this.maxCombo);
    if (this.elSumScore) this.elSumScore.textContent = Math.round(this.score).toLocaleString();
    this.elSummary.classList.add("show");
  }

  _place(first) {
    const ch = this.ch;
    const next = pickClearSpiceTarget(
      ch.position.x,
      ch.position.z,
      ch.facing,
      first,
      this.exclusionZones,
      210
    );
    this.target.x = next.x;
    this.target.z = next.z;
  }

  restart() {
    if (this.onRestart) this.onRestart();
    this.count = 0; this.timeLeft = this.cycleSec; this.done = false;
    this.combo = 0; this.maxCombo = 0; this.comboTimer = 0;
    this.ruinsSmashed = 0; this.peakKmh = 0; this.elapsed = 0;
    this.score = 0;
    this._wasRiding = false;
    clearTimeout(this._msgTimer);
    clearTimeout(this._featTimer);
    if (this.elMsg) this.elMsg.textContent = "";
    if (this.elMsgWrap) this.elMsgWrap.classList.remove("show");
    if (this.elFeat) { this.elFeat.textContent = ""; this.elFeat.classList.remove("show"); }
    if (this.elSummary) this.elSummary.classList.remove("show");
    if (this.elChain) { this.elChain.textContent = ""; this.elChain.classList.remove("show"); }
    if (this.elRing) this.elRing.style.strokeDashoffset = RING_CIRC.toFixed(2);
    if (this.beacon && this.beacon.reset) this.beacon.reset();
    this._place(true);
  }

  _updateWaypointPin(dist) {
    if (!this.elPin || !this.scene || this.done || dist < 13) {
      if (this.elPin && this._pinVisible) {
        this._pinVisible = false;
        this.elPin.classList.remove("show");
      }
      return;
    }
    const vp = this.scene.getTransformMatrix();
    const m = vp && vp.m;
    if (!m) return;
    const tx = this.target.x;
    const tz = this.target.z;
    const ty = (this.terrain ? this.terrain.heightAt(tx, tz) : 0) + 5.2;

    const cx = tx * m[0] + ty * m[4] + tz * m[8] + m[12];
    const cy = tx * m[1] + ty * m[5] + tz * m[9] + m[13];
    const cw = tx * m[3] + ty * m[7] + tz * m[11] + m[15];

    if (cw <= 0.1) {
      if (this._pinVisible) {
        this._pinVisible = false;
        this.elPin.classList.remove("show");
      }
      return;
    }

    const ndcX = cx / cw;
    const ndcY = cy / cw;
    if (Math.abs(ndcX) > 0.92 || Math.abs(ndcY) > 0.86) {
      if (this._pinVisible) {
        this._pinVisible = false;
        this.elPin.classList.remove("show");
      }
      return;
    }

    const sx = (ndcX * 0.5 + 0.5) * window.innerWidth;
    const sy = (0.5 - ndcY * 0.5) * window.innerHeight;
    this.elPin.style.left = sx.toFixed(1) + "px";
    this.elPin.style.top = sy.toFixed(1) + "px";
    const dTxt = Math.round(dist) + " M";
    if (dTxt !== this._pinDistTxt) {
      this._pinDistTxt = dTxt;
      this.elPinDist.textContent = dTxt;
    }
    if (!this._pinVisible) {
      this._pinVisible = true;
      this.elPin.classList.add("show");
    }
  }

  _syncAbilityDock() {
    if (!this.spells || !this.spells.getAbilityHUDState || !this._abSlotArr) return;
    const hud = this.spells.getAbilityHUDState();
    const modeKey = hud.riding ? "MAKER" : "ON FOOT";
    if (this.elKitBadge && modeKey !== this._kitMode) {
      this._kitMode = modeKey;
      this.elKitBadge.textContent = modeKey;
      this.elKitBadge.classList.toggle("riding", hud.riding);
    }
    const slots = hud.slots;
    for (let i = 0; i < 5; i++) {
      const s = slots[i];
      const slotEl = this._abSlotArr[i];
      const nameEl = this._abNameArr[i];
      const cdEl = this._abCdArr[i];
      if (!slotEl || !s) continue;

      if (nameEl && s.name !== this._slotNames[i]) {
        this._slotNames[i] = s.name;
        nameEl.textContent = s.name;
      }

      const onCd = !s.ready;
      if (onCd !== this._slotCooldown[i]) {
        this._slotCooldown[i] = onCd;
        slotEl.classList.toggle("cooldown", onCd);
      }

      const act = !!s.active;
      if (act !== this._slotActive[i]) {
        this._slotActive[i] = act;
        slotEl.classList.toggle("active", act);
      }

      const pct = Math.round(Math.min(1, Math.max(0, s.progress)) * 100);
      if (cdEl && pct !== this._slotCdPct[i]) {
        this._slotCdPct[i] = pct;
        cdEl.style.width = pct + "%";
      }
    }
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this._hudTime += dt;
    const ch = this.ch;
    if (!Number.isFinite(ch.position.x) || !Number.isFinite(ch.position.z)) return;

    if (this.started && !this.done) {
      this.elapsed += dt;
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0; this.done = true;
        this._flashMsg("", 0);
        this._showSummary(this.count >= this.total);
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        if (this.elChain) this.elChain.classList.remove("show");
      }
    }

    const prescience = !!(this.spells && this.spells.prescienceActive);
    const captureRadius = prescience ? 24.0 : 9.5;

    const dx = this.target.x - ch.position.x;
    const dz = this.target.z - ch.position.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (!this.done && dist < captureRadius) {
      const oldX = this.target.x;
      const oldZ = this.target.z;
      this.count++;
      this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
      this.comboTimer = 18.0;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.score += 100 * this.combo;
      ch.spiceBoost = 1.0;

      if (this.beacon && this.beacon.triggerCollect) {
        this.beacon.triggerCollect(oldX, oldZ, this.spray, this.rig);
      }
      if (this.audio && this.audio.spiceCollect) {
        this.audio.spiceCollect(this.combo);
      }
      if (this.elRing) {
        const frac = Math.min(1, this.count / this.total);
        this.elRing.style.strokeDashoffset = (RING_CIRC * (1 - frac)).toFixed(2);
      }
      if (this.elSpice) {
        this.elSpice.classList.add("pulse");
        setTimeout(() => this.elSpice.classList.remove("pulse"), 580);
      }
      if (this.elChain && this.combo >= 2) {
        this.elChain.textContent = "CHAIN x" + this.combo + " \u00b7 SURGE";
        this.elChain.classList.add("show");
      }
      if (this.count >= this.total) {
        this.done = true;
        this._flashMsg("THE SPICE IS YOURS", 1800);
        this._showSummary(true);
      } else {
        const suffix = this.combo >= 2 ? " \u00b7 CHAIN x" + this.combo : "";
        this._flashMsg("SPICE " + this.count + " / " + this.total + suffix, 1600);
        this._place(false);
      }
    }

    // Live riding state telemetry
    const em = Number.isFinite(ch.emerge) ? ch.emerge : 0;
    const ridingNow = em > 0.72;
    const stateTxt = ridingNow ? "RIDING THE MAKER" : (em > 0.08 ? "BREACHING" : "ON FOOT");
    if (this.elVelState && stateTxt !== this._stateTxt) {
      this._stateTxt = stateTxt;
      this.elVelState.textContent = stateTxt;
      this.elVelState.classList.toggle("riding", em > 0.08);
    }
    if (ridingNow && !this._wasRiding && !this.done && this.elMsg && !this.elMsg.textContent) {
      this._flashMsg("THE MAKER RISES", 1400);
    }
    this._wasRiding = ridingNow;

    const bearing = Math.atan2(dx, dz);
    let rel = bearing - ch.facing;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const arrow = Math.abs(rel) < 0.35 ? "\u25b2" : Math.abs(rel) > 2.79 ? "\u25bc" : rel > 0 ? "\u25b6" : "\u25c0";
    const navTxt = arrow + " spice " + Math.round(dist) + " m";
    if (this.elNav && navTxt !== this._navTxt) { this._navTxt = navTxt; this.elNav.textContent = navTxt; }

    const countTxt = this.count + " / " + this.total;
    if (this.elCount && countTxt !== this._countTxt) { this._countTxt = countTxt; this.elCount.textContent = countTxt; }

    const t = Math.max(0, Math.ceil(this.timeLeft));
    const timeTxt = Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
    if (this.elTime && timeTxt !== this._timeTxt) { this._timeTxt = timeTxt; this.elTime.textContent = timeTxt; }
    const urgent = t <= 20 && this.started && !this.done;
    if (this.elTime && urgent !== this._urgent) {
      this._urgent = urgent;
      this.elTime.style.color = urgent ? "#ff8844" : "#fff6e6";
    }

    const spdRaw = Number.isFinite(ch.speed) ? ch.speed : 0;
    const kmh = Math.round(spdRaw * 3.6);
    if (kmh > this.peakKmh) this.peakKmh = kmh;
    const spdTxt = String(kmh);
    if (this.elSpeed && spdTxt !== this._spdTxt) { this._spdTxt = spdTxt; this.elSpeed.textContent = spdTxt; }

    const pct = Math.min(100, Math.round((kmh / 86) * 100));
    if (this.elVelBar && pct !== this._velPct) {
      this._velPct = pct;
      this.elVelBar.style.width = pct + "%";
    }

    if (this.elSurge && prescience !== this._prescienceOn) {
      this._prescienceOn = prescience;
      this.elSurge.classList.toggle("prescience", prescience);
    }

    const boost = Number.isFinite(ch.spiceBoost) ? ch.spiceBoost : 0;
    const prescienceGlow = prescience ? (0.68 + 0.14 * Math.sin(this._hudTime * 5.2)) : 0;
    const surgeOp = Math.min(1, Math.max(prescienceGlow, Math.max(0, (kmh - 46) / 36) * 0.78 + boost * 0.55));
    const surgeBucket = Math.round(surgeOp * 20);
    if (this.elSurge && surgeBucket !== this._surgeBucket) {
      this._surgeBucket = surgeBucket;
      this.elSurge.style.opacity = surgeOp.toFixed(2);
    }

    this._syncAbilityDock();
    this._updateWaypointPin(dist);
  }
}
