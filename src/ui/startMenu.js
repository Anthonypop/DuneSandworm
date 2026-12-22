// 2026 Solar-Eclipse Start Menu & Desert Wardrobe Overlay.
// Pure DOM over the live 3D sunlit desert; preserves all 6 frozen boot DOM IDs.
// Headless-safe (guards window/document). Zero em dashes in UI text.

const STYLE_ID = "start-menu-style";

const DEFAULT_OUTFITS = [
  {
    id: "fremen",
    name: "Fremen Stillsuit",
    tag: "Sietch Nomad",
    scarf: "Ash-Weave Banner Scarf",
    swatches: ["#141316", "#7a644c", "#c85d22"],
  },
  {
    id: "sunbleached",
    name: "Dune Wayfarer",
    tag: "Deep Erg Scout",
    scarf: "Sun-Bleached Linen Wrap",
    swatches: ["#c9b089", "#6a4c32", "#d89542"],
  },
  {
    id: "imperial",
    name: "Eclipse Sentinel",
    tag: "Imperial Guard",
    scarf: "Gilded Obsidian Mantle",
    swatches: ["#111014", "#b88438", "#3d8694"],
  },
  {
    id: "spiceborn",
    name: "Spice Seer",
    tag: "Prescient Mystic",
    scarf: "Abyssal Teal Shroud",
    swatches: ["#0d2730", "#2f6e7a", "#e89234"],
  },
];

const ON_FOOT_KIT = [
  ["1", "SAND DASH"],
  ["2", "THUMPER"],
  ["3", "SPICE GEYSER"],
  ["4", "GLASS SPIRES"],
  ["5", "KHAMSIN"],
];

const RIDING_KIT = [
  ["1", "MAKER TURBO"],
  ["2", "DUNE JUMP"],
  ["3", "SEISMIC ROAR"],
  ["4", "PRESCIENCE"],
  ["5", "CORIOLIS"],
];

const MENU_CSS = `
#start-menu {
  position: fixed;
  inset: 0;
  z-index: 75;
  display: none;
  opacity: 0;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  font-family: "Segoe UI", "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif;
  color: #fff6e5;
  background:
    linear-gradient(
      90deg,
      rgba(7, 6, 5, 0) 0%,
      rgba(7, 6, 5, 0) 42%,
      rgba(8, 7, 5, 0.36) 59%,
      rgba(8, 7, 5, 0.74) 76%,
      rgba(7, 6, 5, 0.90) 100%
    ),
    radial-gradient(48% 42% at 92% 8%, rgba(214, 134, 42, 0.19) 0%, transparent 72%),
    radial-gradient(46% 40% at 88% 95%, rgba(28, 120, 134, 0.20) 0%, transparent 72%);
  transition: opacity 480ms cubic-bezier(0.22, 1, 0.36, 1);
}

#start-menu.mounted {
  display: block;
}

#start-menu.open {
  opacity: 1;
  pointer-events: auto;
}

/* ---- Top-left: Solar-Eclipse Wordmark ---- */
#start-menu .sm-brand {
  position: absolute;
  top: 32px;
  left: 40px;
  pointer-events: none;
  transform: translate3d(0, 10px, 0);
  opacity: 0;
  transition: opacity 560ms cubic-bezier(0.16, 1, 0.3, 1), transform 560ms cubic-bezier(0.16, 1, 0.3, 1);
}

#start-menu.open .sm-brand {
  opacity: 1;
  transform: none;
}

#start-menu .sm-brand::before {
  content: "";
  position: absolute;
  inset: -34px -68px -36px -46px;
  z-index: -1;
  background: radial-gradient(closest-side, rgba(7, 6, 5, 0.56) 0%, rgba(7, 6, 5, 0.22) 55%, rgba(7, 6, 5, 0) 100%);
}

#start-menu .sm-title {
  font-size: clamp(24px, 3.1vw, 40px);
  font-weight: 100;
  letter-spacing: 0.62em;
  text-indent: 0.62em;
  color: #fff6e5;
  line-height: 1.05;
  text-shadow:
    0 0 20px rgba(255, 224, 162, 0.42),
    0 2px 16px rgba(0, 0, 0, 0.85);
}

#start-menu .sm-flare {
  position: relative;
  width: min(360px, 42vw);
  height: 1px;
  margin: 12px 0 11px;
  background: linear-gradient(
    90deg,
    rgba(242, 170, 76, 0.18) 0%,
    rgba(255, 228, 168, 0.72) 48%,
    rgba(255, 250, 232, 0.96) 76%,
    transparent 100%
  );
  box-shadow: 0 0 12px 1px rgba(242, 170, 76, 0.5);
}

#start-menu .sm-flare::after {
  content: "";
  position: absolute;
  left: 75%;
  top: 50%;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  background: radial-gradient(circle, #ffffff 0%, #ffe6b2 42%, transparent 100%);
  box-shadow: 0 0 16px 4px rgba(245, 179, 82, 0.82);
}

#start-menu .sm-subtitle {
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.44em;
  text-transform: uppercase;
  color: rgba(255, 231, 188, 0.86);
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.9);
}

/* ---- Bottom-left subtle keyboard cue ---- */
#start-menu .sm-cue {
  position: absolute;
  left: 40px;
  bottom: 26px;
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.34em;
  text-transform: uppercase;
  color: rgba(226, 200, 162, 0.78);
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.95);
  pointer-events: none;
}

/* ---- Right Panel: Wardrobe & Launch ---- */
#start-menu .sm-panel {
  position: absolute;
  top: 50%;
  right: clamp(20px, 4.2vw, 54px);
  width: min(414px, calc(100vw - 36px));
  max-height: calc(100vh - 36px);
  overflow-y: auto;
  overscroll-behavior: contain;
  transform: translate3d(18px, -50%, 0);
  opacity: 0;
  padding: 6px 2px;
  transition: opacity 520ms cubic-bezier(0.16, 1, 0.3, 1) 40ms, transform 520ms cubic-bezier(0.16, 1, 0.3, 1) 40ms;
}

#start-menu.open .sm-panel {
  opacity: 1;
  transform: translate3d(0, -50%, 0);
}

#start-menu .sm-panel::-webkit-scrollbar {
  width: 4px;
}

#start-menu .sm-panel::-webkit-scrollbar-thumb {
  background: rgba(242, 170, 76, 0.28);
  border-radius: 2px;
}

#start-menu .sm-sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 0 2px 8px;
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(242, 170, 76, 0.22);
}

#start-menu .sm-sec-label {
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.40em;
  text-transform: uppercase;
  color: rgba(232, 200, 152, 0.86);
}

#start-menu .sm-sec-index {
  font-size: 10px;
  font-weight: 300;
  letter-spacing: 0.24em;
  font-variant-numeric: tabular-nums;
  color: #f5b352;
  text-shadow: 0 0 10px rgba(245, 179, 82, 0.55);
}

/* ---- Outfit Cards ---- */
#start-menu .sm-cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

#start-menu .sm-card {
  position: relative;
  display: block;
  width: 100%;
  text-align: left;
  padding: 12px 15px 11px 18px;
  border: 1px solid rgba(242, 170, 76, 0.16);
  border-radius: 2px;
  background:
    linear-gradient(125deg, rgba(16, 12, 8, 0.68) 0%, rgba(9, 8, 7, 0.60) 68%, rgba(7, 24, 29, 0.52) 100%);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: inherit;
  font: inherit;
  cursor: pointer;
  outline: none;
  overflow: hidden;
  transition:
    border-color 220ms ease,
    background 220ms ease,
    box-shadow 260ms ease,
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

#start-menu .sm-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 12%;
  bottom: 12%;
  width: 2px;
  background: rgba(242, 170, 76, 0.24);
  transition: all 240ms ease;
}

#start-menu .sm-card::after {
  content: "";
  position: absolute;
  left: 12%;
  right: 12%;
  top: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(255, 232, 176, 0.85) 50%, transparent);
  opacity: 0;
  transition: opacity 240ms ease;
}

#start-menu .sm-card:hover {
  border-color: rgba(245, 179, 82, 0.42);
  transform: translateX(-2px);
}

#start-menu .sm-card:focus-visible {
  border-color: rgba(255, 227, 168, 0.85);
}

#start-menu .sm-card.active {
  border-color: rgba(245, 179, 82, 0.72);
  background:
    radial-gradient(85% 95% at 14% 0%, rgba(242, 170, 76, 0.20) 0%, transparent 72%),
    radial-gradient(65% 85% at 96% 100%, rgba(79, 170, 184, 0.16) 0%, transparent 74%),
    rgba(14, 11, 7, 0.78);
  box-shadow:
    0 0 26px rgba(242, 170, 76, 0.22),
    inset 0 0 22px rgba(242, 170, 76, 0.08);
  transform: translateX(-3px);
}

#start-menu .sm-card.active::before {
  top: 0;
  bottom: 0;
  width: 2px;
  background: linear-gradient(180deg, rgba(79, 170, 184, 0.65), #ffe3a8 50%, #f2aa4c 100%);
  box-shadow: 0 0 12px 1px rgba(245, 179, 82, 0.9);
}

#start-menu .sm-card.active::after {
  opacity: 1;
}

#start-menu .sm-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

#start-menu .sm-card-name {
  font-size: 13px;
  font-weight: 400;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: #fff6e5;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.85);
  transition: color 200ms ease, text-shadow 200ms ease;
}

#start-menu .sm-card.active .sm-card-name {
  color: #fffaf0;
  text-shadow: 0 0 14px rgba(245, 179, 82, 0.55), 0 1px 10px rgba(0, 0, 0, 0.9);
}

#start-menu .sm-swatches {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

#start-menu .sm-swatch {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 1px solid rgba(255, 238, 206, 0.45);
  box-shadow: 0 0 6px rgba(0, 0, 0, 0.65);
}

#start-menu .sm-card.active .sm-swatch {
  border-color: rgba(255, 232, 182, 0.82);
}

#start-menu .sm-card-meta {
  margin-top: 6px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 9px;
  letter-spacing: 0.24em;
  text-transform: uppercase;
}

#start-menu .sm-card-tag {
  color: #7ec6d0;
  text-shadow: 0 0 10px rgba(79, 170, 184, 0.35);
}

#start-menu .sm-card.active .sm-card-tag {
  color: #ffd68c;
  text-shadow: 0 0 12px rgba(245, 179, 82, 0.55);
}

#start-menu .sm-card-dot {
  color: rgba(242, 170, 76, 0.48);
}

#start-menu .sm-card-scarf {
  color: rgba(214, 186, 148, 0.82);
}

/* ---- Compact Dual-Kit Preview Strip ---- */
#start-menu .sm-kits {
  margin-top: 12px;
  padding: 10px 13px;
  border-top: 1px solid rgba(242, 170, 76, 0.28);
  border-bottom: 1px solid rgba(79, 170, 184, 0.28);
  background:
    linear-gradient(135deg, rgba(10, 8, 6, 0.66) 0%, rgba(7, 22, 27, 0.56) 100%);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

#start-menu .sm-kit-col {
  min-width: 0;
}

#start-menu .sm-kit-col + .sm-kit-col {
  padding-left: 12px;
  border-left: 1px solid rgba(242, 170, 76, 0.16);
}

#start-menu .sm-kit-head {
  font-size: 8.5px;
  font-weight: 500;
  letter-spacing: 0.26em;
  text-transform: uppercase;
  margin-bottom: 6px;
}

#start-menu .sm-kit-head.foot {
  color: #82ccd6;
  text-shadow: 0 0 10px rgba(79, 170, 184, 0.4);
}

#start-menu .sm-kit-head.ride {
  color: #ffd382;
  text-shadow: 0 0 10px rgba(245, 179, 82, 0.45);
}

#start-menu .sm-kit-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

#start-menu .sm-kit-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 8.5px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: rgba(235, 214, 182, 0.84);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

#start-menu .sm-kit-key {
  display: inline-grid;
  place-items: center;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1px solid rgba(242, 170, 76, 0.38);
  font-size: 8px;
  letter-spacing: 0;
  color: #ffe5b2;
  background: rgba(14, 10, 6, 0.6);
}

#start-menu .sm-kit-col.foot .sm-kit-key {
  border-color: rgba(79, 170, 184, 0.45);
  color: #bfeef5;
}

/* ---- Primary Solar-Flare Launch Button ---- */
#start-menu .sm-cta {
  position: relative;
  margin-top: 13px;
  width: 100%;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  border: 1px solid rgba(255, 224, 162, 0.56);
  border-radius: 2px;
  background:
    radial-gradient(88% 120% at 50% 0%, rgba(245, 179, 82, 0.34) 0%, rgba(164, 92, 22, 0.14) 55%, transparent 100%),
    radial-gradient(75% 90% at 50% 100%, rgba(44, 148, 164, 0.24) 0%, transparent 72%),
    rgba(16, 11, 6, 0.86);
  color: #fff8ea;
  font-family: inherit;
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0.42em;
  text-indent: 0.42em;
  text-transform: uppercase;
  text-shadow: 0 0 16px rgba(255, 210, 124, 0.72);
  box-shadow:
    0 8px 30px rgba(0, 0, 0, 0.52),
    0 0 26px rgba(242, 170, 76, 0.24),
    inset 0 1px 0 rgba(255, 236, 192, 0.36);
  cursor: pointer;
  outline: none;
  overflow: hidden;
  transition: all 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

#start-menu .sm-cta::before {
  content: "";
  position: absolute;
  left: 6%;
  right: 6%;
  top: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, #fff7e2 52%, transparent);
  box-shadow: 0 0 12px 1px rgba(255, 206, 118, 0.85);
}

#start-menu .sm-cta::after {
  content: "";
  position: absolute;
  right: 16%;
  top: 50%;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  transform: translateY(-50%);
  background: radial-gradient(circle, rgba(255, 252, 238, 0.9) 0%, rgba(245, 179, 82, 0.42) 48%, transparent 100%);
  box-shadow: 0 0 20px 5px rgba(245, 179, 82, 0.55);
  pointer-events: none;
  transition: transform 280ms ease, opacity 280ms ease;
}

#start-menu .sm-cta:hover,
#start-menu .sm-cta:focus-visible {
  border-color: rgba(255, 238, 196, 0.92);
  background:
    radial-gradient(92% 130% at 50% 0%, rgba(255, 196, 98, 0.46) 0%, rgba(196, 114, 28, 0.22) 55%, transparent 100%),
    radial-gradient(75% 90% at 50% 100%, rgba(56, 174, 192, 0.30) 0%, transparent 72%),
    rgba(22, 15, 8, 0.90);
  box-shadow:
    0 10px 36px rgba(0, 0, 0, 0.56),
    0 0 38px rgba(245, 179, 82, 0.44),
    inset 0 0 22px rgba(255, 218, 138, 0.16);
  transform: translateY(-1px);
}

#start-menu .sm-cta:hover::after {
  transform: translateY(-50%) scale(1.22);
}

#start-menu .sm-cta:active {
  transform: translateY(0);
}

@media (max-width: 820px) {
  #start-menu {
    background:
      linear-gradient(180deg, rgba(7, 6, 5, 0.25) 0%, rgba(7, 6, 5, 0.55) 45%, rgba(7, 6, 5, 0.92) 100%);
  }
  #start-menu .sm-brand {
    top: 20px;
    left: 20px;
  }
  #start-menu .sm-cue {
    display: none;
  }
  #start-menu .sm-panel {
    right: 50%;
    top: auto;
    bottom: 18px;
    transform: translate3d(50%, 14px, 0);
  }
  #start-menu.open .sm-panel {
    transform: translate3d(50%, 0, 0);
  }
}
`;

function toCssColor(swatch, fallback) {
  if (typeof swatch === "string" && swatch.trim()) return swatch.trim();
  if (Array.isArray(swatch) && swatch.length >= 3) {
    const r0 = Number(swatch[0]);
    const g0 = Number(swatch[1]);
    const b0 = Number(swatch[2]);
    if (Number.isFinite(r0) && Number.isFinite(g0) && Number.isFinite(b0)) {
      const scale = r0 <= 1 && g0 <= 1 && b0 <= 1 ? 255 : 1;
      const r = Math.max(0, Math.min(255, Math.round(r0 * scale)));
      const g = Math.max(0, Math.min(255, Math.round(g0 * scale)));
      const b = Math.max(0, Math.min(255, Math.round(b0 * scale)));
      return `rgb(${r}, ${g}, ${b})`;
    }
  }
  return fallback;
}

function normalizeOutfits(rawList) {
  const src = Array.isArray(rawList) && rawList.length > 0 ? rawList : DEFAULT_OUTFITS;
  return src.slice(0, 4).map((raw, i) => {
    const fb = DEFAULT_OUTFITS[i % DEFAULT_OUTFITS.length];
    const id = raw && raw.id != null ? String(raw.id) : fb.id;
    const name = raw && raw.name ? String(raw.name) : fb.name;
    const tag = raw && (raw.tag || raw.archetype || raw.subtitle || raw.role)
      ? String(raw.tag || raw.archetype || raw.subtitle || raw.role)
      : fb.tag;
    const scarf = raw && (raw.scarf || raw.scarfLabel || raw.scarfName || raw.cloakLabel)
      ? String(raw.scarf || raw.scarfLabel || raw.scarfName || raw.cloakLabel)
      : fb.scarf;
    const rawSwatches = raw && (raw.swatches || raw.colors || raw.paletteSwatches);
    const swatches = [0, 1, 2].map((k) =>
      toCssColor(Array.isArray(rawSwatches) ? rawSwatches[k] : null, fb.swatches[k])
    );
    return { id, name, tag, scarf, swatches };
  });
}

export class StartMenu {
  /**
   * @param {{
   *   outfits?: Array<{
   *     id: string,
   *     name: string,
   *     tag?: string,
   *     archetype?: string,
   *     scarf?: string,
   *     scarfLabel?: string,
   *     swatches?: Array<string|number[]>,
   *     colors?: Array<string|number[]>
   *   }>,
   *   initialOutfitId?: string,
   *   selectedId?: string,
   *   onSelectOutfit?: (id: string) => void,
   *   onPlay?: () => void,
   *   audio?: { outfitSwap?: () => void, menuEnter?: () => void }
   * }} [opts]
   */
  constructor(opts = {}) {
    this._outfits = normalizeOutfits(opts.outfits);
    this._onSelectOutfit = typeof opts.onSelectOutfit === "function" ? opts.onSelectOutfit : null;
    this._onPlay = typeof opts.onPlay === "function" ? opts.onPlay : null;
    this._audio = opts.audio || null;

    const initId = opts.initialOutfitId ?? opts.selectedId ?? this._outfits[0]?.id ?? "fremen";
    this._selectedId = this._outfits.some((o) => o.id === initId)
      ? initId
      : this._outfits[0].id;

    this._isOpen = false;
    this._hideTimer = 0;
    this._root = null;
    this._indexEl = null;
    this._cards = new Map();

    if (typeof document !== "undefined") {
      this._buildDom();
    }

    this._onKeyDown = (e) => {
      if (!this._isOpen) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === "ArrowDown" || e.code === "ArrowRight") {
        e.preventDefault();
        this._stepOutfit(1);
      } else if (e.code === "ArrowUp" || e.code === "ArrowLeft") {
        e.preventDefault();
        this._stepOutfit(-1);
      } else if (e.code === "Enter" && !e.repeat) {
        e.preventDefault();
        this._triggerPlay();
      }
    };

    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("keydown", this._onKeyDown);
    }
  }

  get isOpen() {
    return this._isOpen;
  }

  _buildDom() {
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = MENU_CSS;
      document.head.appendChild(style);
    }

    const existing = document.getElementById("start-menu");
    if (existing) existing.remove();

    const root = document.createElement("div");
    root.id = "start-menu";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Sandworm Desert Wardrobe");
    root.setAttribute("aria-hidden", "true");

    // Top-left wordmark & subtitle
    const brand = document.createElement("div");
    brand.className = "sm-brand";

    const title = document.createElement("div");
    title.className = "sm-title";
    title.textContent = "SANDWORM";

    const flare = document.createElement("div");
    flare.className = "sm-flare";

    const sub = document.createElement("div");
    sub.className = "sm-subtitle";
    sub.textContent = "CHOOSE YOUR DESERT GARB";

    brand.append(title, flare, sub);

    // Bottom-left keyboard cue
    const cue = document.createElement("div");
    cue.className = "sm-cue";
    cue.textContent = "ARROWS SELECT GARB \u00b7 ENTER LAUNCH";

    // Right panel
    const panel = document.createElement("div");
    panel.className = "sm-panel";
    panel.id = "start-menu-panel";

    const secHead = document.createElement("div");
    secHead.className = "sm-sec-head";
    const secLabel = document.createElement("span");
    secLabel.className = "sm-sec-label";
    secLabel.textContent = "DESERT WARDROBE";
    const secIndex = document.createElement("span");
    secIndex.className = "sm-sec-index";
    secIndex.id = "start-menu-index";
    secHead.append(secLabel, secIndex);
    this._indexEl = secIndex;

    const cardsWrap = document.createElement("div");
    cardsWrap.className = "sm-cards";
    cardsWrap.id = "start-menu-outfits";

    for (let i = 0; i < this._outfits.length; i++) {
      const outfit = this._outfits[i];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sm-card";
      btn.id = "start-menu-outfit-" + outfit.id;
      btn.dataset.outfitId = outfit.id;

      const top = document.createElement("div");
      top.className = "sm-card-top";

      const nameEl = document.createElement("span");
      nameEl.className = "sm-card-name";
      nameEl.textContent = outfit.name;

      const swatches = document.createElement("span");
      swatches.className = "sm-swatches";
      for (let s = 0; s < 3; s++) {
        const dot = document.createElement("span");
        dot.className = "sm-swatch";
        dot.style.backgroundColor = outfit.swatches[s];
        swatches.appendChild(dot);
      }

      top.append(nameEl, swatches);

      const meta = document.createElement("div");
      meta.className = "sm-card-meta";

      const tagEl = document.createElement("span");
      tagEl.className = "sm-card-tag";
      tagEl.textContent = outfit.tag;

      const sep = document.createElement("span");
      sep.className = "sm-card-dot";
      sep.textContent = "\u00b7";

      const scarfEl = document.createElement("span");
      scarfEl.className = "sm-card-scarf";
      scarfEl.textContent = outfit.scarf;

      meta.append(tagEl, sep, scarfEl);
      btn.append(top, meta);

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.selectOutfit(outfit.id);
      });

      cardsWrap.appendChild(btn);
      this._cards.set(outfit.id, btn);
    }

    // Compact dual-kit preview strip: ON FOOT (1-5) vs RIDING THE MAKER (1-5)
    const kits = document.createElement("div");
    kits.className = "sm-kits";
    kits.id = "start-menu-kits";
    kits.append(
      this._buildKitCol("ON FOOT (1-5)", "foot", ON_FOOT_KIT),
      this._buildKitCol("RIDING THE MAKER (1-5)", "ride", RIDING_KIT)
    );

    // Primary glowing solar-flare launch button
    const cta = document.createElement("button");
    cta.type = "button";
    cta.className = "sm-cta";
    cta.id = "start-menu-play";
    cta.textContent = "ENTER THE DESERT";
    cta.addEventListener("click", (e) => {
      e.stopPropagation();
      this._triggerPlay();
    });

    panel.append(secHead, cardsWrap, kits, cta);
    root.append(brand, cue, panel);
    document.body.appendChild(root);

    this._root = root;
    this._syncSelectionDom();
  }

  _buildKitCol(heading, kind, items) {
    const col = document.createElement("div");
    col.className = "sm-kit-col " + kind;

    const head = document.createElement("div");
    head.className = "sm-kit-head " + kind;
    head.textContent = heading;

    const list = document.createElement("div");
    list.className = "sm-kit-list";

    for (let i = 0; i < items.length; i++) {
      const [key, label] = items[i];
      const row = document.createElement("div");
      row.className = "sm-kit-item";

      const badge = document.createElement("span");
      badge.className = "sm-kit-key";
      badge.textContent = key;

      const text = document.createElement("span");
      text.textContent = label;

      row.append(badge, text);
      list.appendChild(row);
    }

    col.append(head, list);
    return col;
  }

  _syncSelectionDom() {
    let idx = 0;
    for (let i = 0; i < this._outfits.length; i++) {
      const o = this._outfits[i];
      const active = o.id === this._selectedId;
      if (active) idx = i;
      const card = this._cards.get(o.id);
      if (card) {
        card.classList.toggle("active", active);
        card.setAttribute("aria-pressed", active ? "true" : "false");
      }
    }
    if (this._indexEl) {
      const cur = String(idx + 1).padStart(2, "0");
      const tot = String(this._outfits.length).padStart(2, "0");
      this._indexEl.textContent = cur + " / " + tot;
    }
  }

  _stepOutfit(delta) {
    if (!this._outfits.length) return;
    const cur = this._outfits.findIndex((o) => o.id === this._selectedId);
    const next = (Math.max(0, cur) + delta + this._outfits.length) % this._outfits.length;
    this.selectOutfit(this._outfits[next].id);
  }

  _triggerPlay() {
    if (!this._isOpen) return;
    if (this._audio && typeof this._audio.menuEnter === "function") {
      this._audio.menuEnter();
    }
    this.close();
    if (this._onPlay) this._onPlay();
  }

  /**
   * Select an outfit by id, update card highlight, and trigger live 3D model swap.
   * @param {string} id
   */
  selectOutfit(id) {
    const match = this._outfits.find((o) => o.id === id);
    if (!match) return;
    const changed = this._selectedId !== match.id;
    this._selectedId = match.id;
    this._syncSelectionDom();
    if (changed && this._audio && typeof this._audio.outfitSwap === "function") {
      this._audio.outfitSwap();
    }
    if (this._onSelectOutfit) this._onSelectOutfit(match.id);
  }

  /** Open the wardrobe showcase overlay smoothly. */
  open() {
    this._isOpen = true;
    if (typeof document !== "undefined" && document.pointerLockElement && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {}
    }
    if (!this._root) return;
    clearTimeout(this._hideTimer);
    this._root.classList.add("mounted");
    this._root.setAttribute("aria-hidden", "false");
    // Trigger CSS fade-in on next frame so display:block -> opacity:1 transitions cleanly
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        if (this._isOpen && this._root) this._root.classList.add("open");
      });
    } else {
      this._root.classList.add("open");
    }
  }

  /** Smoothly fade out and hide #start-menu. */
  close() {
    if (!this._isOpen && (!this._root || !this._root.classList.contains("mounted"))) return;
    this._isOpen = false;
    if (!this._root) return;
    this._root.classList.remove("open");
    this._root.setAttribute("aria-hidden", "true");
    clearTimeout(this._hideTimer);
    this._hideTimer = setTimeout(() => {
      if (!this._isOpen && this._root) {
        this._root.classList.remove("mounted");
      }
    }, 500);
  }

  dispose() {
    clearTimeout(this._hideTimer);
    if (typeof window !== "undefined" && window.removeEventListener) {
      window.removeEventListener("keydown", this._onKeyDown);
    }
    if (this._root) {
      this._root.remove();
      this._root = null;
    }
    this._cards.clear();
    this._isOpen = false;
  }
}
