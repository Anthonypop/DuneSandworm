// In-game HUD for Sandworm.
//
// Desert palette, serif display accents, thin rules, wide letter spacing.
// The overlay is pure DOM built by this module. It loads zero external
// assets and takes zero pointer input, so clicks pass straight through
// to the canvas underneath.
//
// API:
//   const hud = new Hud();            // builds and mounts the overlay
//   hud.update({ speedKmh, spice, spiceGoal, timeLeft, muted });
//   hud.showMessage('Spice bloom ahead', 2.5);
//   hud.setVisible(false);
//   hud.dispose();                    // optional teardown
//
// update() is safe to call every frame. It caches the last shown values
// and touches the DOM only when a displayed value changes.

const STYLE_ID = 'sandworm-hud-style';

const CSS = `
.sandworm-hud {
  position: fixed;
  inset: 0;
  z-index: 40;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  font-family: ui-sans-serif, system-ui, "Segoe UI", sans-serif;
  color: #f2e3c2;
  opacity: 1;
  transition: opacity 0.35s ease;
}
.sandworm-hud-hidden { opacity: 0; }
.sandworm-hud-block {
  position: absolute;
  padding: 10px 14px 9px;
  background: rgba(26, 18, 8, 0.42);
  border: 1px solid rgba(232, 213, 176, 0.28);
  text-shadow: 0 1px 6px rgba(26, 18, 8, 0.65);
}
.sandworm-hud-label {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: rgba(232, 213, 176, 0.72);
}
.sandworm-hud-value {
  font-family: Georgia, "Iowan Old Style", "Times New Roman", serif;
  font-size: 34px;
  line-height: 1.08;
  font-weight: 400;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
  color: #f2e3c2;
}
.sandworm-hud-unit {
  font-size: 11px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: rgba(232, 213, 176, 0.72);
  margin-left: 6px;
}
.sandworm-hud-rule {
  height: 1px;
  margin-top: 7px;
  background: linear-gradient(90deg, rgba(240, 120, 24, 0.85), rgba(232, 213, 176, 0.25));
}
.sandworm-hud-spice { top: 18px; left: 18px; min-width: 118px; }
.sandworm-hud-timer {
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
  min-width: 118px;
}
.sandworm-hud-timer .sandworm-hud-rule {
  background: linear-gradient(90deg, rgba(232, 213, 176, 0.25), rgba(240, 120, 24, 0.85), rgba(232, 213, 176, 0.25));
}
.sandworm-hud-timer-low .sandworm-hud-value { color: #f07818; }
.sandworm-hud-timer-low .sandworm-hud-label { color: rgba(240, 120, 24, 0.9); }
.sandworm-hud-speed { top: 18px; right: 18px; text-align: right; min-width: 118px; }
.sandworm-hud-speed .sandworm-hud-rule {
  background: linear-gradient(270deg, rgba(240, 120, 24, 0.85), rgba(232, 213, 176, 0.25));
}
.sandworm-hud-mute {
  margin-top: 6px;
  font-size: 10px;
  letter-spacing: 0.26em;
  text-transform: uppercase;
  color: rgba(232, 213, 176, 0.72);
}
.sandworm-hud-mute-off { color: #f07818; }
.sandworm-hud-abilities {
  left: 18px;
  bottom: 18px;
  padding: 10px 14px 8px;
}
.sandworm-hud-abilities ul {
  list-style: none;
  margin: 7px 0 0;
  padding: 0;
}
.sandworm-hud-abilities li {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 2.5px 0;
  font-size: 11px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: rgba(242, 227, 194, 0.88);
}
.sandworm-hud-key {
  font-family: Georgia, "Iowan Old Style", "Times New Roman", serif;
  font-size: 13px;
  color: #f07818;
  min-width: 12px;
  text-align: center;
}
.sandworm-hud-message {
  position: absolute;
  top: 26%;
  left: 50%;
  transform: translate(-50%, -50%);
  max-width: min(86vw, 760px);
  padding: 14px 34px 12px;
  text-align: center;
  font-family: Georgia, "Iowan Old Style", "Times New Roman", serif;
  font-size: clamp(24px, 4vw, 42px);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #f2e3c2;
  text-shadow: 0 2px 18px rgba(26, 18, 8, 0.8);
  border-top: 1px solid rgba(240, 120, 24, 0.75);
  border-bottom: 1px solid rgba(232, 213, 176, 0.4);
  background: rgba(26, 18, 8, 0.34);
  opacity: 0;
  transition: opacity 0.4s ease;
}
.sandworm-hud-message-show { opacity: 1; }
@media (max-width: 720px) {
  .sandworm-hud-value { font-size: 24px; }
  .sandworm-hud-spice, .sandworm-hud-timer, .sandworm-hud-speed { min-width: 84px; }
  .sandworm-hud-spice { left: 10px; top: 10px; }
  .sandworm-hud-speed { right: 10px; top: 10px; }
  .sandworm-hud-timer { top: 10px; }
  .sandworm-hud-abilities { left: 10px; bottom: 10px; }
  .sandworm-hud-abilities li { font-size: 10px; padding: 1.5px 0; }
}
`;

const ABILITIES = [
  ['1', 'Sand Sweep'],
  ['2', 'Spice Ribbon'],
  ['3', 'Spice Bloom'],
  ['4', 'Crystal Shards'],
  ['5', 'Sand Vortex'],
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function statBlock(className, label) {
  const block = el('div', `sandworm-hud-block ${className}`);
  const value = el('div', 'sandworm-hud-value', '0');
  block.append(el('div', 'sandworm-hud-label', label), value, el('div', 'sandworm-hud-rule'));
  return { block, value };
}

function formatTime(timeLeft) {
  const total = Math.max(0, Math.ceil(timeLeft));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export class Hud {
  constructor(parent = document.body) {
    if (!document.getElementById(STYLE_ID)) {
      const style = el('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      document.head.append(style);
    }

    const root = el('div', 'sandworm-hud');
    root.setAttribute('aria-hidden', 'false');

    const spice = statBlock('sandworm-hud-spice', 'Spice');
    const timer = statBlock('sandworm-hud-timer', 'Time');
    timer.value.textContent = '0:00';

    const speed = statBlock('sandworm-hud-speed', 'Speed');
    const speedUnit = el('span', 'sandworm-hud-unit', 'km/h');
    speed.value.append(speedUnit);
    const mute = el('div', 'sandworm-hud-mute', 'M · Sound on');
    speed.block.append(mute);

    const abilities = el('div', 'sandworm-hud-block sandworm-hud-abilities');
    abilities.append(el('div', 'sandworm-hud-label', 'Abilities'), el('div', 'sandworm-hud-rule'));
    const list = el('ul');
    for (const [key, name] of ABILITIES) {
      const item = el('li');
      item.append(el('span', 'sandworm-hud-key', key), el('span', '', name));
      list.append(item);
    }
    abilities.append(list);

    const message = el('div', 'sandworm-hud-message');
    message.setAttribute('aria-live', 'polite');

    root.append(spice.block, timer.block, speed.block, abilities, message);
    parent.append(root);

    this.root = root;
    this._spiceValue = spice.value;
    this._timerBlock = timer.block;
    this._timerValue = timer.value;
    this._speedValue = speed.value;
    this._speedUnit = speedUnit;
    this._mute = mute;
    this._message = message;
    this._messageTimer = 0;

    // Cache of last shown values, so update() can skip DOM writes.
    this._shown = { speed: -1, spice: '', time: '', low: false, muted: null };
  }

  update(state = {}) {
    const shown = this._shown;

    const speed = Math.max(0, Math.round(state.speedKmh || 0));
    if (speed !== shown.speed) {
      shown.speed = speed;
      this._speedValue.textContent = String(speed);
      this._speedValue.append(this._speedUnit);
    }

    const spiceCount = Math.max(0, Math.floor(state.spice || 0));
    const spiceGoal = Math.max(0, Math.floor(state.spiceGoal || 0));
    const spiceText = spiceGoal > 0 ? `${spiceCount} / ${spiceGoal}` : String(spiceCount);
    if (spiceText !== shown.spice) {
      shown.spice = spiceText;
      this._spiceValue.textContent = spiceText;
    }

    const timeLeft = Number.isFinite(state.timeLeft) ? state.timeLeft : 0;
    const timeText = formatTime(timeLeft);
    if (timeText !== shown.time) {
      shown.time = timeText;
      this._timerValue.textContent = timeText;
    }
    const low = timeLeft < 15;
    if (low !== shown.low) {
      shown.low = low;
      this._timerBlock.classList.toggle('sandworm-hud-timer-low', low);
    }

    const muted = Boolean(state.muted);
    if (muted !== shown.muted) {
      shown.muted = muted;
      this._mute.textContent = muted ? 'M · Sound off' : 'M · Sound on';
      this._mute.classList.toggle('sandworm-hud-mute-off', muted);
    }
  }

  showMessage(text, seconds = 2.5) {
    const hold = Number.isFinite(seconds) && seconds > 0 ? seconds : 2.5;
    window.clearTimeout(this._messageTimer);
    this._message.textContent = String(text == null ? '' : text);
    this._message.classList.add('sandworm-hud-message-show');
    this._messageTimer = window.setTimeout(() => {
      this._message.classList.remove('sandworm-hud-message-show');
    }, hold * 1000);
  }

  setVisible(visible) {
    this.root.classList.toggle('sandworm-hud-hidden', !visible);
    this.root.style.visibility = visible ? '' : 'hidden';
  }

  dispose() {
    window.clearTimeout(this._messageTimer);
    this.root.remove();
  }
}
