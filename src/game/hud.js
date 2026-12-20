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
// Round 2 feedback, all additive and safe for current callers:
//   - Spice count rising inside update() pulses the spice panel with a
//     spice-orange glow and a rising "+1" marker.
//   - Timer colour grades with urgency: warm amber at 30 seconds,
//     spice orange at 15, pulsing ember red at 5, steady ember at zero.
//   - Ability rows flash on keys 1 to 5 through a passive key listener,
//     so feedback works with the current update() shape. Callers may
//     also pass an optional ability, abilityPressed, or spellPressed
//     field (1 to 5) inside update(), or call hud.flashAbility(n) and
//     hud.pulseSpice(delta) directly. Repeat signals for the same event
//     inside a short window collapse into one flash.
//
// update() is safe to call every frame. It caches the last shown values
// and touches the DOM only when a displayed value changes.

const STYLE_ID = 'sandworm-hud-style';

const TIMER_WARN_SECONDS = 30;
const TIMER_LOW_SECONDS = 15;
const TIMER_CRITICAL_SECONDS = 5;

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
  background: linear-gradient(160deg, rgba(43, 30, 14, 0.54), rgba(26, 18, 8, 0.36));
  border: 1px solid rgba(232, 213, 176, 0.28);
  border-radius: 2px;
  box-shadow: 0 6px 24px rgba(26, 18, 8, 0.18), inset 0 1px 0 rgba(242, 227, 194, 0.08);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  text-shadow: 0 1px 6px rgba(26, 18, 8, 0.65);
  transition: border-color 0.3s ease, box-shadow 0.3s ease;
}
.sandworm-hud-label {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: rgba(232, 213, 176, 0.72);
  transition: color 0.3s ease;
}
.sandworm-hud-value {
  font-family: Georgia, "Iowan Old Style", "Times New Roman", serif;
  font-size: 34px;
  line-height: 1.08;
  font-weight: 400;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
  color: #f2e3c2;
  transition: color 0.3s ease;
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
.sandworm-hud-spice { top: 18px; left: 18px; min-width: 118px; transform-origin: top left; }
.sandworm-hud-spice-gain {
  position: absolute;
  top: 2px;
  right: 12px;
  pointer-events: none;
  font-family: Georgia, "Iowan Old Style", "Times New Roman", serif;
  font-size: 20px;
  letter-spacing: 0.06em;
  color: #ffb35c;
  text-shadow: 0 0 12px rgba(240, 120, 24, 0.9), 0 1px 6px rgba(26, 18, 8, 0.8);
  opacity: 0;
}
.sandworm-hud-spice-pulse {
  animation: sandworm-hud-spice-pulse 0.72s ease-out;
}
.sandworm-hud-spice-pulse .sandworm-hud-value {
  animation: sandworm-hud-spice-value 0.72s ease-out;
}
.sandworm-hud-spice-pulse .sandworm-hud-spice-gain {
  animation: sandworm-hud-spice-gain 0.9s ease-out forwards;
}
@keyframes sandworm-hud-spice-pulse {
  0% {
    transform: scale(1);
    border-color: rgba(255, 179, 92, 0.95);
    box-shadow: 0 0 0 1px rgba(240, 120, 24, 0.55), 0 0 34px rgba(240, 120, 24, 0.65);
  }
  35% {
    transform: scale(1.1);
    border-color: rgba(255, 179, 92, 0.95);
    box-shadow: 0 0 0 1px rgba(240, 120, 24, 0.45), 0 0 42px rgba(240, 120, 24, 0.75);
  }
  100% {
    transform: scale(1);
    border-color: rgba(232, 213, 176, 0.28);
    box-shadow: 0 6px 24px rgba(26, 18, 8, 0.18), inset 0 1px 0 rgba(242, 227, 194, 0.08);
  }
}
@keyframes sandworm-hud-spice-value {
  0%, 45% {
    color: #ffb35c;
    text-shadow: 0 0 18px rgba(240, 120, 24, 0.95), 0 1px 6px rgba(26, 18, 8, 0.65);
  }
  100% {
    color: #f2e3c2;
    text-shadow: 0 1px 6px rgba(26, 18, 8, 0.65);
  }
}
@keyframes sandworm-hud-spice-gain {
  0% { opacity: 0; transform: translateY(8px); }
  22% { opacity: 1; }
  100% { opacity: 0; transform: translateY(-20px); }
}
.sandworm-hud-timer {
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
  min-width: 118px;
}
.sandworm-hud-timer .sandworm-hud-value { transform-origin: center; }
.sandworm-hud-timer .sandworm-hud-rule {
  background: linear-gradient(90deg, rgba(232, 213, 176, 0.25), rgba(240, 120, 24, 0.85), rgba(232, 213, 176, 0.25));
}
.sandworm-hud-timer-warn { border-color: rgba(240, 160, 60, 0.52); }
.sandworm-hud-timer-warn .sandworm-hud-value { color: #ffc06a; }
.sandworm-hud-timer-warn .sandworm-hud-label { color: rgba(255, 192, 106, 0.9); }
.sandworm-hud-timer-low {
  border-color: rgba(240, 120, 24, 0.78);
  box-shadow: 0 0 22px rgba(240, 120, 24, 0.32), inset 0 1px 0 rgba(242, 227, 194, 0.08);
}
.sandworm-hud-timer-low .sandworm-hud-value { color: #f07818; }
.sandworm-hud-timer-low .sandworm-hud-label { color: rgba(240, 120, 24, 0.92); }
.sandworm-hud-timer-critical {
  border-color: rgba(255, 77, 28, 0.92);
  box-shadow: 0 0 30px rgba(255, 77, 28, 0.45), inset 0 1px 0 rgba(242, 227, 194, 0.08);
}
.sandworm-hud-timer-critical .sandworm-hud-value {
  color: #ff5a1f;
  animation: sandworm-hud-timer-critical 0.55s ease-in-out infinite alternate;
}
.sandworm-hud-timer-critical .sandworm-hud-label { color: rgba(255, 122, 60, 0.95); }
.sandworm-hud-timer-expired {
  border-color: rgba(201, 58, 20, 0.7);
  box-shadow: 0 6px 24px rgba(26, 18, 8, 0.18), inset 0 1px 0 rgba(242, 227, 194, 0.08);
}
.sandworm-hud-timer-expired .sandworm-hud-value { color: #c93a14; }
.sandworm-hud-timer-expired .sandworm-hud-label { color: rgba(201, 58, 20, 0.85); }
@keyframes sandworm-hud-timer-critical {
  from {
    transform: scale(1);
    text-shadow: 0 0 8px rgba(255, 77, 28, 0.55), 0 1px 6px rgba(26, 18, 8, 0.65);
  }
  to {
    transform: scale(1.09);
    text-shadow: 0 0 22px rgba(255, 77, 28, 0.95), 0 1px 6px rgba(26, 18, 8, 0.65);
  }
}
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
  padding: 3px 8px 3px 7px;
  margin-left: -8px;
  border-left: 2px solid transparent;
  border-radius: 2px;
  font-size: 11px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: rgba(242, 227, 194, 0.88);
  transition: background-color 0.25s ease, border-color 0.25s ease, color 0.25s ease;
}
.sandworm-hud-abilities li.sandworm-hud-ability-active {
  border-left-color: rgba(240, 120, 24, 0.85);
  background: rgba(240, 120, 24, 0.1);
  color: #f2e3c2;
}
.sandworm-hud-abilities li.sandworm-hud-ability-flash {
  animation: sandworm-hud-ability-flash 0.68s ease-out;
}
.sandworm-hud-abilities li.sandworm-hud-ability-flash .sandworm-hud-key {
  animation: sandworm-hud-ability-key 0.68s ease-out;
}
@keyframes sandworm-hud-ability-flash {
  0% {
    transform: translateX(7px);
    background-color: rgba(240, 120, 24, 0.55);
    color: #fff3da;
    text-shadow: 0 0 14px rgba(240, 120, 24, 0.9);
  }
  45% {
    transform: translateX(4px);
    background-color: rgba(240, 120, 24, 0.32);
    color: #ffe3b3;
  }
  100% {
    transform: translateX(0);
    background-color: rgba(240, 120, 24, 0.1);
    color: #f2e3c2;
    text-shadow: 0 1px 6px rgba(26, 18, 8, 0.65);
  }
}
@keyframes sandworm-hud-ability-key {
  0%, 45% {
    color: #ffd9a0;
    text-shadow: 0 0 16px rgba(240, 120, 24, 1);
  }
  100% {
    color: #f07818;
    text-shadow: 0 1px 6px rgba(26, 18, 8, 0.65);
  }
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
  transform: translate(-50%, calc(-50% + 10px));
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
  background: linear-gradient(180deg, rgba(43, 30, 14, 0.42), rgba(26, 18, 8, 0.3));
  opacity: 0;
  transition: opacity 0.4s ease, transform 0.4s ease;
}
.sandworm-hud-message-show {
  opacity: 1;
  transform: translate(-50%, -50%);
}
@media (max-width: 720px) {
  .sandworm-hud-value { font-size: 24px; }
  .sandworm-hud-spice, .sandworm-hud-timer, .sandworm-hud-speed { min-width: 84px; }
  .sandworm-hud-spice { left: 10px; top: 10px; }
  .sandworm-hud-speed { right: 10px; top: 10px; }
  .sandworm-hud-timer { top: 10px; }
  .sandworm-hud-abilities { left: 10px; bottom: 10px; }
  .sandworm-hud-abilities li { font-size: 10px; padding: 2px 6px 2px 5px; }
}
@media (prefers-reduced-motion: reduce) {
  .sandworm-hud-spice-pulse,
  .sandworm-hud-spice-pulse .sandworm-hud-value,
  .sandworm-hud-spice-pulse .sandworm-hud-spice-gain,
  .sandworm-hud-timer-critical .sandworm-hud-value,
  .sandworm-hud-abilities li.sandworm-hud-ability-flash,
  .sandworm-hud-abilities li.sandworm-hud-ability-flash .sandworm-hud-key {
    animation: none;
  }
  .sandworm-hud-message { transition: opacity 0.4s ease; }
}
`;

const ABILITIES = [
  ['1', 'Sand Sweep'],
  ['2', 'Spice Ribbon'],
  ['3', 'Spice Bloom'],
  ['4', 'Crystal Shards'],
  ['5', 'Sand Vortex'],
];

const TIMER_TIER_CLASSES = {
  calm: '',
  warn: 'sandworm-hud-timer-warn',
  low: 'sandworm-hud-timer-low',
  critical: 'sandworm-hud-timer-critical',
  expired: 'sandworm-hud-timer-expired',
};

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

function timerTier(timeLeft) {
  if (!Number.isFinite(timeLeft)) return 'calm';
  if (timeLeft <= 0) return 'expired';
  if (timeLeft <= TIMER_CRITICAL_SECONDS) return 'critical';
  if (timeLeft < TIMER_LOW_SECONDS) return 'low';
  if (timeLeft <= TIMER_WARN_SECONDS) return 'warn';
  return 'calm';
}

function abilityNumber(value) {
  const n = Math.floor(Number(value));
  return n >= 1 && n <= ABILITIES.length ? n : 0;
}

function retrigger(node, className) {
  node.classList.remove(className);
  // Restart the CSS animation from frame zero on a repeat collect or cast.
  void node.offsetWidth;
  node.classList.add(className);
}

function nowMs() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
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
    const spiceGain = el('div', 'sandworm-hud-spice-gain', '+1');
    spice.block.append(spiceGain);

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
    const abilityRows = [];
    for (const [key, name] of ABILITIES) {
      const item = el('li');
      item.append(el('span', 'sandworm-hud-key', key), el('span', '', name));
      list.append(item);
      abilityRows.push(item);
    }
    abilities.append(list);

    const message = el('div', 'sandworm-hud-message');
    message.setAttribute('aria-live', 'polite');

    root.append(spice.block, timer.block, speed.block, abilities, message);
    parent.append(root);

    this.root = root;
    this._spiceBlock = spice.block;
    this._spiceValue = spice.value;
    this._spiceGain = spiceGain;
    this._timerBlock = timer.block;
    this._timerValue = timer.value;
    this._speedValue = speed.value;
    this._speedUnit = speedUnit;
    this._mute = mute;
    this._abilityRows = abilityRows;
    this._message = message;
    this._messageTimer = 0;

    this._spiceCount = null;
    this._lastAbilitySignal = 0;
    this._lastFlashAbility = 0;
    this._lastFlashAt = -Infinity;
    this._lastSpicePulseAt = -Infinity;

    // Passive key listener: ability flash works with the current caller
    // shape, and the HUD still takes zero pointer input.
    this._onKeyDown = (event) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const match = /^(?:Digit|Numpad)([1-5])$/.exec(event.code || '');
      if (match) this.flashAbility(Number(match[1]));
    };
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('keydown', this._onKeyDown, { passive: true });
    }

    // Cache of last shown values, so update() can skip DOM writes.
    this._shown = { speed: -1, spice: '', time: '', tier: 'calm', muted: null };
  }

  pulseSpice(delta = 1) {
    const gain = Math.max(1, Math.floor(Number(delta) || 1));
    const at = nowMs();
    if (at - this._lastSpicePulseAt < 200) return;
    this._lastSpicePulseAt = at;
    this._spiceGain.textContent = `+${gain}`;
    retrigger(this._spiceBlock, 'sandworm-hud-spice-pulse');
  }

  flashAbility(ability) {
    const n = abilityNumber(ability);
    if (!n) return;
    const at = nowMs();
    if (n === this._lastFlashAbility && at - this._lastFlashAt < 140) return;
    this._lastFlashAbility = n;
    this._lastFlashAt = at;
    for (let i = 0; i < this._abilityRows.length; i += 1) {
      this._abilityRows[i].classList.toggle('sandworm-hud-ability-active', i === n - 1);
    }
    retrigger(this._abilityRows[n - 1], 'sandworm-hud-ability-flash');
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
    if (this._spiceCount !== null && spiceCount > this._spiceCount) {
      this.pulseSpice(spiceCount - this._spiceCount);
    }
    this._spiceCount = spiceCount;

    const hasTime = Number.isFinite(state.timeLeft);
    const timeLeft = hasTime ? state.timeLeft : 0;
    const timeText = formatTime(timeLeft);
    if (timeText !== shown.time) {
      shown.time = timeText;
      this._timerValue.textContent = timeText;
    }
    const tier = timerTier(hasTime ? timeLeft : NaN);
    if (tier !== shown.tier) {
      const previousClass = TIMER_TIER_CLASSES[shown.tier];
      if (previousClass) this._timerBlock.classList.remove(previousClass);
      const nextClass = TIMER_TIER_CLASSES[tier];
      if (nextClass) this._timerBlock.classList.add(nextClass);
      shown.tier = tier;
    }

    const muted = Boolean(state.muted);
    if (muted !== shown.muted) {
      shown.muted = muted;
      this._mute.textContent = muted ? 'M · Sound off' : 'M · Sound on';
      this._mute.classList.toggle('sandworm-hud-mute-off', muted);
    }

    // Optional ability signal for future wiring. Current callers omit it
    // and the key listener covers the flash.
    const signal = abilityNumber(
      state.ability ?? state.abilityPressed ?? state.spellPressed ?? 0,
    );
    if (signal && signal !== this._lastAbilitySignal) this.flashAbility(signal);
    this._lastAbilitySignal = signal;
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
    if (typeof window !== 'undefined' && window.removeEventListener) {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    this.root.remove();
  }
}
