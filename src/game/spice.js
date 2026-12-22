// Spice loop and 2026 Solar-Eclipse Cinematic HUD. DOM only, zero render-path risk.
// Preserves all HUD DOM IDs (#spice-hud, #spice-count, #spice-time, #spice-speed,
// #spice-nav, #spice-msg) and zero per-frame DOM writes unless values change.

const HUD_CSS = `
#spice-hud {
  position: fixed; inset: 0; pointer-events: none; z-index: 60;
  font-family: "Segoe UI", "Inter", ui-sans-serif, system-ui, sans-serif;
  color: #fff5e1;
  user-select: none;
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
  box-shadow: inset 0 0 90px rgba(242, 166, 66, 0.28);
  opacity: 0;
  transition: opacity 280ms ease;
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

/* ---- Bottom-center: Optical Ability Dock ---- */
#spice-hud .hud-abilities {
  position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%);
  display: flex; align-items: center; gap: 4px;
  padding: 7px 22px;
  background: linear-gradient(90deg, transparent 0%, rgba(8, 7, 5, 0.56) 14%, rgba(8, 7, 5, 0.56) 86%, transparent 100%);
}
#spice-hud .hud-abilities::before {
  content: ""; position: absolute; left: 10%; right: 10%; top: 0; height: 1px;
  background: linear-gradient(90deg, transparent, rgba(245, 179, 82, 0.42), transparent);
}
#spice-hud .hud-abilities::after {
  content: ""; position: absolute; left: 18%; right: 18%; bottom: 0; height: 1px;
  background: linear-gradient(90deg, transparent, rgba(79, 170, 184, 0.35), transparent);
}
#spice-hud .ab-slot {
  position: relative;
  display: flex; align-items: center; gap: 7px;
  padding: 3px 12px;
  font-size: 9px; letter-spacing: 0.26em; text-transform: uppercase;
  color: rgba(226, 202, 168, 0.76);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.95);
  transition: color 180ms ease, text-shadow 180ms ease;
}
#spice-hud .ab-slot:not(:last-child)::after {
  content: ""; position: absolute; right: 0; top: 25%; bottom: 25%; width: 1px;
  background: rgba(245, 179, 82, 0.22);
}
#spice-hud .ab-key {
  display: inline-grid; place-items: center;
  width: 17px; height: 17px; border-radius: 50%;
  border: 1px solid rgba(245, 179, 82, 0.42);
  font-size: 9px; letter-spacing: 0; font-weight: 400;
  color: #ffe6b6;
  background: rgba(14, 10, 6, 0.55);
  transition: all 180ms ease;
}
#spice-hud .ab-slot.active {
  color: #fff8ea;
  text-shadow: 0 0 14px rgba(255, 198, 100, 0.92);
}
#spice-hud .ab-slot.active .ab-key {
  border-color: #fff3d6;
  background: rgba(242, 170, 76, 0.42);
  box-shadow: 0 0 14px 2px rgba(245, 179, 82, 0.85);
  color: #ffffff;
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
`;

const RING_CIRC = 2 * Math.PI * 21; // r=21 -> 131.947

export class SpiceGame {
  constructor(character) {
    this.ch = character;
    this.count = 0; this.total = 12; this.timeLeft = 120;
    this.started = false; this.done = false;
    this.target = { x: 0, z: 60 };
    this._place(true);

    const style = document.createElement("style");
    style.textContent = HUD_CSS;
    document.head.appendChild(style);

    const el = document.createElement("div");
    el.id = "spice-hud";
    el.innerHTML =
      '<div class="dune-vignette"></div>' +
      '<div class="dune-surge" id="dune-surge"></div>' +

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
        '</div>' +
      '</div>' +

      '<div class="hud-center">' +
        '<div class="hud-label">ECLIPSE CYCLE</div>' +
        '<div id="spice-time">2:00</div>' +
        '<div class="hud-hairline"></div>' +
        '<div id="spice-nav">spice ahead</div>' +
      '</div>' +

      '<div class="hud-vel">' +
        '<div class="vel-row"><div id="spice-speed">0</div><div class="vel-unit">KM/H</div></div>' +
        '<div class="vel-bar"><div class="vel-bar-fill" id="vel-bar-fill"></div></div>' +
        '<div class="vel-state" id="vel-state">ON FOOT</div>' +
        '<div class="vel-meta" id="vel-meta">R RESTART &middot; M SOUND</div>' +
      '</div>' +

      '<div class="hud-msg-wrap" id="hud-msg-wrap">' +
        '<div class="hud-msg-flare"></div>' +
        '<div id="spice-msg"></div>' +
        '<div class="hud-msg-flare"></div>' +
      '</div>' +

      '<div class="hud-abilities" id="hud-abilities">' +
        '<div class="ab-slot" data-ab="1"><span class="ab-key">1</span><span>SURGE</span></div>' +
        '<div class="ab-slot" data-ab="2"><span class="ab-key">2</span><span>LASH</span></div>' +
        '<div class="ab-slot" data-ab="3"><span class="ab-key">3</span><span>BLOW</span></div>' +
        '<div class="ab-slot" data-ab="4"><span class="ab-key">4</span><span>SHARDS</span></div>' +
        '<div class="ab-slot" data-ab="5"><span class="ab-key">5</span><span>DEVIL</span></div>' +
      '</div>';

    document.body.appendChild(el);
    this.elSpice = el.querySelector("#hud-spice");
    this.elRing = el.querySelector("#spice-ring");
    this.elCount = el.querySelector("#spice-count");
    this.elTime = el.querySelector("#spice-time");
    this.elSpeed = el.querySelector("#spice-speed");
    this.elVelBar = el.querySelector("#vel-bar-fill");
    this.elVelState = el.querySelector("#vel-state");
    this.elVelMeta = el.querySelector("#vel-meta");
    this.elSurge = el.querySelector("#dune-surge");
    this.elNav = el.querySelector("#spice-nav");
    this.elMsg = el.querySelector("#spice-msg");
    this.elMsgWrap = el.querySelector("#hud-msg-wrap");
    this.abSlots = {
      1: el.querySelector('[data-ab="1"]'),
      2: el.querySelector('[data-ab="2"]'),
      3: el.querySelector('[data-ab="3"]'),
      4: el.querySelector('[data-ab="4"]'),
      5: el.querySelector('[data-ab="5"]'),
    };
    this._abTimers = {};
    this._muted = false;
    this._wasRiding = false;
    this._msgTimer = 0;

    const bootGone = () => {
      const b = document.getElementById("boot");
      return !b || b.classList.contains("gone");
    };
    window.addEventListener("pointerdown", () => { if (bootGone()) this.started = true; });
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyR") this.restart();
      if (e.code === "KeyM" && !e.repeat) {
        this._muted = !this._muted;
        if (this.elVelMeta) {
          this.elVelMeta.textContent = this._muted ? "R RESTART \u00b7 M MUTED" : "R RESTART \u00b7 M SOUND";
        }
      }
      if (bootGone() && e.code !== "F1" && e.code !== "KeyM") this.started = true;
      const ab = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5 }[e.code];
      if (ab && this.abSlots[ab]) {
        const slot = this.abSlots[ab];
        slot.classList.add("active");
        if (ab !== 2) {
          clearTimeout(this._abTimers[ab]);
          this._abTimers[ab] = setTimeout(() => slot.classList.remove("active"), 480);
        }
      }
    });
    window.addEventListener("keyup", (e) => {
      if (e.code === "Digit2" && this.abSlots[2]) {
        this.abSlots[2].classList.remove("active");
      }
    });
  }

  _flashMsg(text, ms = 1600) {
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

  _place(first) {
    const ch = this.ch;
    const f = Number.isFinite(ch.facing) ? ch.facing : 0;
    const dist = first ? 55 : 70 + Math.random() * 60;
    const spread = (Math.random() - 0.5) * 1.1;
    const a = f + spread;
    this.target.x = ch.position.x + Math.sin(a) * dist;
    this.target.z = ch.position.z + Math.cos(a) * dist;
  }

  restart() {
    if (this.onRestart) this.onRestart();
    this.count = 0; this.timeLeft = 120; this.done = false;
    this._wasRiding = false;
    clearTimeout(this._msgTimer);
    this.elMsg.textContent = "";
    this.elMsgWrap.classList.remove("show");
    if (this.elRing) this.elRing.style.strokeDashoffset = RING_CIRC.toFixed(2);
    this._place(true);
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const ch = this.ch;
    if (!Number.isFinite(ch.position.x) || !Number.isFinite(ch.position.z)) return;
    if (this.started && !this.done) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0; this.done = true;
        this._flashMsg(this.count >= this.total ? "THE SPICE IS YOURS" : "ECLIPSE COMPLETE \u00b7 PRESS R", 0);
      }
    }
    const dx = this.target.x - ch.position.x;
    const dz = this.target.z - ch.position.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (!this.done && dist < 9) {
      this.count++;
      if (this.elRing) {
        const frac = Math.min(1, this.count / this.total);
        this.elRing.style.strokeDashoffset = (RING_CIRC * (1 - frac)).toFixed(2);
      }
      if (this.elSpice) {
        this.elSpice.classList.add("pulse");
        setTimeout(() => this.elSpice.classList.remove("pulse"), 580);
      }
      if (this.count >= this.total) {
        this.done = true;
        this._flashMsg("THE SPICE IS YOURS \u00b7 R AGAIN", 0);
      } else {
        this._flashMsg("SPICE " + this.count + " / " + this.total, 1500);
        this._place(false);
      }
    }

    // Live riding state telemetry
    const em = Number.isFinite(ch.emerge) ? ch.emerge : 0;
    const ridingNow = em > 0.72;
    const stateTxt = ridingNow ? "RIDING THE MAKER" : (em > 0.08 ? "BREACHING" : "ON FOOT");
    if (stateTxt !== this._stateTxt) {
      this._stateTxt = stateTxt;
      this.elVelState.textContent = stateTxt;
      this.elVelState.classList.toggle("riding", em > 0.08);
    }
    if (ridingNow && !this._wasRiding && !this.done && !this.elMsg.textContent) {
      this._flashMsg("THE MAKER RISES", 1400);
    }
    this._wasRiding = ridingNow;

    const bearing = Math.atan2(dx, dz);
    let rel = bearing - ch.facing;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const arrow = Math.abs(rel) < 0.35 ? "\u25b2" : Math.abs(rel) > 2.79 ? "\u25bc" : rel > 0 ? "\u25b6" : "\u25c0";
    const navTxt = arrow + " spice " + Math.round(dist) + " m";
    if (navTxt !== this._navTxt) { this._navTxt = navTxt; this.elNav.textContent = navTxt; }

    const countTxt = this.count + " / " + this.total;
    if (countTxt !== this._countTxt) { this._countTxt = countTxt; this.elCount.textContent = countTxt; }

    const t = Math.max(0, Math.ceil(this.timeLeft));
    const timeTxt = Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
    if (timeTxt !== this._timeTxt) { this._timeTxt = timeTxt; this.elTime.textContent = timeTxt; }
    const urgent = t <= 20 && this.started && !this.done;
    if (urgent !== this._urgent) {
      this._urgent = urgent;
      this.elTime.style.color = urgent ? "#ff8844" : "";
      this.elTime.style.textShadow = urgent ? "0 0 22px rgba(255, 112, 42, 0.85), 0 1px 10px rgba(0,0,0,0.9)" : "";
    }

    const kmh = Number.isFinite(ch.speed) ? Math.round(ch.speed * 3.6) : 0;
    if (kmh !== this._kmh) {
      this._kmh = kmh;
      this.elSpeed.textContent = String(kmh);
      const pct = Math.min(100, Math.round((kmh / 70) * 100));
      this.elVelBar.style.width = pct + "%";
      const surgeOp = kmh > 50 ? Math.min(0.65, ((kmh - 50) / 22) * 0.65).toFixed(2) : "0";
      if (surgeOp !== this._surgeOp) {
        this._surgeOp = surgeOp;
        this.elSurge.style.opacity = surgeOp;
      }
    }
  }
}
