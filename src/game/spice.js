// Spice loop and HUD. DOM only, zero render-path risk.
export class SpiceGame {
  constructor(character) {
    this.ch = character;
    this.count = 0; this.total = 12; this.timeLeft = 120;
    this.started = false; this.done = false;
    this.target = { x: 0, z: 60 };
    this._place(true);
    const el = document.createElement("div");
    el.id = "spice-hud";
    el.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60;" +
      "font-family:Georgia,serif;color:#f3e2c2;text-shadow:0 1px 8px rgba(0,0,0,.55)";
    el.innerHTML =
      '<div style="position:absolute;top:18px;left:20px;border:1px solid rgba(243,226,194,.65);padding:10px 14px;background:rgba(20,12,6,.58)">' +
      '<div style="letter-spacing:.35em;font-size:11px">SPICE</div>' +
      '<div id="spice-count" style="font-size:30px">0 / 12</div></div>' +
      '<div style="position:absolute;top:18px;left:50%;transform:translateX(-50%);text-align:center;border:1px solid rgba(243,226,194,.65);padding:8px 16px;background:rgba(20,12,6,.58)">' +
      '<div style="letter-spacing:.35em;font-size:11px">TIME</div>' +
      '<div id="spice-time" style="font-size:26px">2:00</div>' +
      '<div id="spice-nav" style="font-size:15px;color:#ffb35c">spice ahead</div></div>' +
      '<div style="position:absolute;top:18px;right:20px;text-align:right;border:1px solid rgba(243,226,194,.65);padding:10px 14px;background:rgba(20,12,6,.58)">' +
      '<div style="letter-spacing:.35em;font-size:11px">SPEED</div>' +
      '<div id="spice-speed" style="font-size:30px">0</div>' +
      '<div style="font-size:11px;letter-spacing:.2em">KM/H · R RESTART · M SOUND</div></div>' +
      '<div id="spice-msg" style="position:absolute;top:22%;left:50%;transform:translateX(-50%);font-size:34px;letter-spacing:.25em;color:#ffb35c"></div>';
    document.body.appendChild(el);
    this.elCount = el.querySelector("#spice-count");
    this.elTime = el.querySelector("#spice-time");
    this.elSpeed = el.querySelector("#spice-speed");
    this.elNav = el.querySelector("#spice-nav");
    this.elMsg = el.querySelector("#spice-msg");
    const bootGone = () => {
      const b = document.getElementById("boot");
      return !b || b.classList.contains("gone");
    };
    window.addEventListener("pointerdown", () => { if (bootGone()) this.started = true; });
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyR") this.restart();
      if (bootGone() && e.code !== "F1" && e.code !== "KeyM") this.started = true;
    });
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
    this.elMsg.textContent = "";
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
        this.elMsg.textContent = this.count >= this.total ? "THE SPICE IS YOURS" : "TIME · PRESS R";
      }
    }
    const dx = this.target.x - ch.position.x;
    const dz = this.target.z - ch.position.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (!this.done && dist < 9) {
      this.count++;
      this.elMsg.textContent = "SPICE " + this.count + " / " + this.total;
      this.elCount.style.color = "#ffb35c";
      setTimeout(() => { this.elCount.style.color = ""; }, 600);
      setTimeout(() => { if (!this.done) this.elMsg.textContent = ""; }, 1400);
      if (this.count >= this.total) {
        this.done = true;
        this.elMsg.textContent = "THE SPICE IS YOURS · R AGAIN";
      } else this._place(false);
    }
    const bearing = Math.atan2(dx, dz);
    let rel = bearing - ch.facing;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const arrow = Math.abs(rel) < 0.35 ? "▲" : Math.abs(rel) > 2.79 ? "▼" : rel > 0 ? "▶" : "◀";
    const navTxt = arrow + " spice " + Math.round(dist) + " m";
    if (navTxt !== this._navTxt) { this._navTxt = navTxt; this.elNav.textContent = navTxt; }
    const countTxt = this.count + " / " + this.total;
    if (countTxt !== this._countTxt) { this._countTxt = countTxt; this.elCount.textContent = countTxt; }
    const t = Math.max(0, Math.ceil(this.timeLeft));
    const timeTxt = Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
    if (timeTxt !== this._timeTxt) { this._timeTxt = timeTxt; this.elTime.textContent = timeTxt; }
    this.elTime.style.color = t <= 20 && this.started && !this.done ? "#ff7a3c" : "";
    const kmh = Number.isFinite(ch.speed) ? Math.round(ch.speed * 3.6) : 0;
    if (kmh !== this._kmh) { this._kmh = kmh; this.elSpeed.textContent = String(kmh); }
  }
}
