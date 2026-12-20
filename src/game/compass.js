// Compass strip for SANDWORM.
//
// A thin desert styled strip fixed at the top centre of the screen. It shows
// heading ticks (N, NE, E, SE, S, SW, W, NW plus minor ticks every 15
// degrees) sliding past a fixed centre caret, a small heading readout above
// the strip, and a glowing spice orange diamond marking the nearest spice
// objective with its distance.
//
// Round 2 polish: the spice marker carries a pulsing halo that grows as the
// rider closes in and flares when the marker lines up with the centre caret.
// A target behind the rider pins to the nearest strip edge, turns hollow,
// and gains a small arrow pointing the way to turn. Heading labels near the
// centre swell slightly and burn brighter, so the current heading reads at
// a glance over bright sand.
//
// Angle convention (world yaw, radians):
//   facing 0        -> looking along +Z, labelled North
//   facing +PI / 2  -> looking along +X, labelled East
//   facing PI       -> looking along -Z, labelled South
//   facing -PI / 2  -> looking along -X, labelled West
// Bearings grow clockwise seen from above, matching controller.facing where
// the forward vector is (sin(facing), cos(facing)) in XZ. The bearing of a
// target at offset (dx, dz) from the rider is Math.atan2(dx, dz).
// A target to the rider's right has a positive relative bearing and its
// marker sits right of centre.
//
// Usage (CEO wires this in main.js):
//   import { Compass } from './game/compass.js';
//   const compass = new Compass();
//   compass.update(controller.facing, targetBearing, targetDistance);
//   compass.setVisible(false); // hide during menus or cutscenes
//
// Pass targetBearing as null or NaN when there is no objective; the marker
// and distance label hide. Pass targetDistance in metres, or null to show
// the marker without a distance label.

const TAU = Math.PI * 2;
const HALF_FOV = Math.PI / 2; // strip shows 90 degrees either side of centre
const EDGE_PAD = 16; // px kept clear at each end for the clamped marker
const FADE_ARC = 0.26; // radians over which ticks fade near the strip edge
const ALIGN_ARC = 0.14; // radians from centre where the marker flare peaks
const LABEL_SWELL_ARC = 0.3; // radians from centre where labels swell

const SAND = '#f2e2ba';
const SAND_DIM = 'rgba(242, 226, 186, 0.62)';
const SPICE = '#ff7d1f';
const SPICE_HOT = '#ffc06a';
const INK_SHADOW = '0 1px 3px rgba(10,6,2,0.95), 0 0 10px rgba(10,6,2,0.75)';
const SERIF = 'Georgia, "Iowan Old Style", "Times New Roman", Times, serif';

// Cardinal and intercardinal labels with their world bearings.
const LABELS = [
    ['N', 0],
    ['NE', Math.PI / 4],
    ['E', Math.PI / 2],
    ['SE', (3 * Math.PI) / 4],
    ['S', Math.PI],
    ['SW', (5 * Math.PI) / 4],
    ['W', (3 * Math.PI) / 2],
    ['NW', (7 * Math.PI) / 4],
];

// Wrap an angle into [-PI, PI].
function wrapPi(angle) {
    let a = angle % TAU;
    if (a > Math.PI) a -= TAU;
    if (a < -Math.PI) a += TAU;
    return a;
}

function clamp(value, lo, hi) {
    return value < lo ? lo : value > hi ? hi : value;
}

function el(tag, cssText, text) {
    const node = document.createElement(tag);
    if (cssText) node.style.cssText = cssText;
    if (text != null) node.textContent = text;
    return node;
}

export class Compass {
    // Builds the DOM and appends it to parent (document.body by default).
    constructor(parent) {
        this._visible = true;
        this._width = 0;
        this._behind = null; // forces the marker fill write on first target
        this._arrowSide = 0; // -1 left, 0 hidden, 1 right
        this._glowBucket = -1; // quantised glow level, avoids paint churn
        this._pulseBucket = -1; // quantised pulse speed level
        this._markerShown = true; // forces the hide write on first null target
        this._distanceText = '';
        this._headingText = '';
        this._ticks = [];

        if (typeof document === 'undefined') {
            this.root = null;
            return;
        }

        const root = el(
            'div',
            [
                'position:fixed',
                'top:calc(10px + env(safe-area-inset-top, 0px))',
                'left:50%',
                'transform:translateX(-50%)',
                'width:min(460px, 74vw)',
                'padding-top:20px',
                'z-index:40',
                'pointer-events:none',
                'user-select:none',
                '-webkit-user-select:none',
                'font-family:' + SERIF,
                'transition:opacity 300ms ease, visibility 300ms ease',
            ].join(';')
        );
        root.setAttribute('aria-hidden', 'true');
        this.root = root;

        // Pulse keyframes for the spice halo. The halo wrapper carries the
        // per-frame scale and opacity from update(); the inner disc runs
        // this composited CSS pulse, so the glow breathes for free.
        const style = el('style');
        style.textContent =
            '@keyframes sw-compass-pulse{' +
            '0%{transform:scale(0.72);opacity:0.55}' +
            '50%{transform:scale(1.12);opacity:1}' +
            '100%{transform:scale(0.72);opacity:0.55}}' +
            '.sw-compass-halo{animation:sw-compass-pulse 2.2s ease-in-out infinite}' +
            '@media (prefers-reduced-motion: reduce){' +
            '.sw-compass-halo{animation:none}}';
        root.appendChild(style);

        // Heading readout above the strip: nearest compass point plus exact
        // degrees, centred on the caret line.
        const heading = el(
            'div',
            [
                'position:absolute',
                'left:50%',
                'top:0',
                'transform:translateX(-50%)',
                'font-size:11px',
                'font-weight:600',
                'letter-spacing:0.34em',
                'text-indent:0.34em', // balances the trailing letter spacing
                'line-height:1',
                'white-space:nowrap',
                'color:' + SAND,
                'text-shadow:' + INK_SHADOW,
                'font-variant-numeric:tabular-nums',
            ].join(';'),
            'N 000°'
        );
        root.appendChild(heading);
        this._heading = heading;

        // Strip: a deeper ink wash over bright sand, fading out toward both
        // ends, with gradient rules that warm to spice at the centre.
        const strip = el(
            'div',
            [
                'position:relative',
                'height:48px',
                'overflow:hidden',
                'background:linear-gradient(90deg,' +
                    'rgba(24,16,8,0) 0%, rgba(24,16,8,0.58) 16%,' +
                    'rgba(24,16,8,0.58) 84%, rgba(24,16,8,0) 100%)',
                '-webkit-mask-image:linear-gradient(90deg,' +
                    'transparent 0%, #000 11%, #000 89%, transparent 100%)',
                'mask-image:linear-gradient(90deg,' +
                    'transparent 0%, #000 11%, #000 89%, transparent 100%)',
            ].join(';')
        );
        root.appendChild(strip);
        this._strip = strip;

        // Warm centre column behind the caret, a soft spice light pool.
        strip.appendChild(
            el(
                'div',
                [
                    'position:absolute',
                    'left:50%',
                    'top:0',
                    'width:96px',
                    'height:100%',
                    'transform:translateX(-50%)',
                    'background:linear-gradient(90deg,' +
                        'rgba(255,125,31,0) 0%, rgba(255,125,31,0.13) 50%,' +
                        'rgba(255,125,31,0) 100%)',
                ].join(';')
            )
        );

        // Gradient rules, top brighter than bottom.
        const ruleCss = (top, alpha) =>
            [
                'position:absolute',
                'left:0',
                'right:0',
                'top:' + top,
                'height:1px',
                'background:linear-gradient(90deg,' +
                    'rgba(242,226,186,0) 0%,' +
                    'rgba(242,226,186,' + alpha + ') 22%,' +
                    'rgba(255,150,60,' + Math.min(1, alpha + 0.25) + ') 50%,' +
                    'rgba(242,226,186,' + alpha + ') 78%,' +
                    'rgba(242,226,186,0) 100%)',
            ].join(';');
        strip.appendChild(el('div', ruleCss('0', 0.55)));
        strip.appendChild(el('div', ruleCss('47px', 0.32)));

        // Heading labels. Cardinals stand larger and bolder; North carries
        // the spice colour with its own soft glow.
        for (const [text, bearing] of LABELS) {
            const cardinal = text.length === 1;
            const node = el(
                'div',
                [
                    'position:absolute',
                    'left:0',
                    'top:6px',
                    'font-size:' + (cardinal ? '15px' : '10px'),
                    'font-weight:' + (cardinal ? '700' : '600'),
                    'letter-spacing:0.14em',
                    'line-height:1',
                    'color:' + (text === 'N' ? SPICE_HOT : cardinal ? SAND : SAND_DIM),
                    'text-shadow:' +
                        (text === 'N'
                            ? INK_SHADOW + ', 0 0 12px rgba(255,125,31,0.8)'
                            : INK_SHADOW),
                    'will-change:transform, opacity',
                ].join(';'),
                text
            );
            strip.appendChild(node);
            this._ticks.push({ node, bearing, shown: true, label: true });
        }

        // Minor ticks every 15 degrees, taller and brighter on the 45
        // degree points, each with a faint drop shadow for bright sand.
        for (let i = 0; i < 24; i++) {
            const bearing = (i * Math.PI) / 12;
            const major = i % 3 === 0;
            const node = el(
                'div',
                [
                    'position:absolute',
                    'left:0',
                    'bottom:7px',
                    'width:' + (major ? '2px' : '1px'),
                    'height:' + (major ? '11px' : '6px'),
                    'border-radius:1px',
                    'background:' + (major ? SAND : SAND_DIM),
                    'box-shadow:0 1px 3px rgba(10,6,2,0.8)',
                    'will-change:transform, opacity',
                ].join(';')
            );
            strip.appendChild(node);
            this._ticks.push({ node, bearing, shown: true, label: false });
        }

        // Fixed centre caret: spice triangle on the top rule plus a
        // gradient hairline dropping toward the labels.
        const caret = el(
            'div',
            [
                'position:absolute',
                'left:50%',
                'top:0',
                'transform:translateX(-50%)',
                'width:0',
                'height:0',
                'border-left:6px solid transparent',
                'border-right:6px solid transparent',
                'border-top:7px solid ' + SPICE,
                'filter:drop-shadow(0 0 5px rgba(255,125,31,0.85))',
            ].join(';')
        );
        strip.appendChild(caret);

        strip.appendChild(
            el(
                'div',
                [
                    'position:absolute',
                    'left:50%',
                    'top:8px',
                    'width:1px',
                    'height:12px',
                    'transform:translateX(-50%)',
                    'background:linear-gradient(180deg,' +
                        'rgba(255,160,80,0.9), rgba(255,160,80,0))',
                ].join(';')
            )
        );

        // Spice marker: outer wrapper carries position and scale, the halo
        // wrapper carries glow strength, the inner disc runs the CSS pulse,
        // the diamond carries the fill so it can turn hollow when the target
        // is behind the rider, and a small arrow shows the turn direction
        // while the marker sits pinned at a strip edge.
        const marker = el(
            'div',
            [
                'position:absolute',
                'left:0',
                'top:28px',
                'opacity:0',
                'will-change:transform, opacity',
            ].join(';')
        );

        const haloWrap = el(
            'div',
            [
                'position:absolute',
                'left:50%',
                'top:5px',
                'width:38px',
                'height:38px',
                'margin:-19px 0 0 -19px',
                'opacity:0.6',
                'will-change:transform, opacity',
            ].join(';')
        );
        const halo = el(
            'div',
            [
                'width:100%',
                'height:100%',
                'border-radius:50%',
                'background:radial-gradient(circle,' +
                    'rgba(255,170,80,0.85) 0%, rgba(255,125,31,0.45) 38%,' +
                    'rgba(255,125,31,0) 70%)',
                'will-change:transform, opacity',
            ].join(';')
        );
        halo.className = 'sw-compass-halo';
        haloWrap.appendChild(halo);
        marker.appendChild(haloWrap);
        this._haloWrap = haloWrap;
        this._halo = halo;

        const diamond = el(
            'div',
            [
                'position:relative',
                'width:10px',
                'height:10px',
                'transform:rotate(45deg)',
                'background:radial-gradient(circle at 38% 38%,' +
                    SPICE_HOT + ' 0%, ' + SPICE + ' 62%, #d95d08 100%)',
                'border:1px solid rgba(255,205,150,0.95)',
                'box-shadow:0 0 12px 3px rgba(255,125,31,0.8),' +
                    '0 0 26px 8px rgba(255,125,31,0.35)',
                'transition:background 160ms ease, box-shadow 160ms ease',
            ].join(';')
        );
        marker.appendChild(diamond);
        this._diamond = diamond;

        const arrow = el(
            'div',
            [
                'position:absolute',
                'left:50%',
                'top:5px',
                'width:0',
                'height:0',
                'border-top:4px solid transparent',
                'border-bottom:4px solid transparent',
                'border-left:6px solid ' + SPICE_HOT,
                'filter:drop-shadow(0 0 4px rgba(255,125,31,0.9))',
                'opacity:0',
                'transition:opacity 160ms ease',
            ].join(';')
        );
        marker.appendChild(arrow);
        this._arrow = arrow;

        strip.appendChild(marker);
        this._marker = marker;

        // Distance label below the strip, tracking the marker, on a small
        // ink pill so the digits stay readable over pale dunes.
        const distance = el(
            'div',
            [
                'position:absolute',
                'left:0',
                'top:74px',
                'padding:2px 8px 3px',
                'border:1px solid rgba(255,150,60,0.45)',
                'border-radius:999px',
                'background:rgba(24,16,8,0.55)',
                'font-size:10px',
                'font-weight:600',
                'letter-spacing:0.2em',
                'text-indent:0.2em',
                'line-height:1',
                'white-space:nowrap',
                'color:' + SPICE_HOT,
                'text-shadow:0 0 8px rgba(255,125,31,0.55)',
                'font-variant-numeric:tabular-nums',
                'opacity:0',
                'will-change:transform, opacity',
            ].join(';')
        );
        root.appendChild(distance);
        this._distance = distance;

        (parent || document.body).appendChild(root);

        this._measure();
        this._onResize = () => this._measure();
        if (typeof window !== 'undefined' && window.addEventListener) {
            window.addEventListener('resize', this._onResize);
        }

        // Paint a sensible first frame facing North with no objective.
        this.update(0, null, null);
    }

    _measure() {
        if (this.root) this._width = this.root.clientWidth || 0;
    }

    // facing: rider yaw in radians (0 = +Z = North, +PI/2 = +X = East).
    // targetBearing: world yaw of the nearest spice objective, same
    //   convention, or null/NaN for no objective.
    // targetDistance: metres to the objective, or null to hide the label.
    update(facing, targetBearing, targetDistance) {
        if (!this.root || !Number.isFinite(facing)) return;
        if (!this._width) this._measure();
        const width = this._width;
        if (!width) return;

        const half = width / 2;
        const pxPerRad = half / HALF_FOV;

        // Heading readout, rewritten only when the degree value changes.
        const deg = Math.round(((facing % TAU) + TAU) % TAU * (180 / Math.PI)) % 360;
        const point = LABELS[Math.round(deg / 45) % 8][0];
        const headingText =
            point + ' ' + String(deg).padStart(3, '0') + '°';
        if (headingText !== this._headingText) {
            this._heading.textContent = headingText;
            this._headingText = headingText;
        }

        for (const tick of this._ticks) {
            const rel = wrapPi(tick.bearing - facing);
            const abs = Math.abs(rel);
            if (abs > HALF_FOV + 0.04) {
                if (tick.shown) {
                    tick.node.style.display = 'none';
                    tick.shown = false;
                }
                continue;
            }
            if (!tick.shown) {
                tick.node.style.display = '';
                tick.shown = true;
            }
            const x = half + rel * pxPerRad;
            let transform =
                'translate3d(' + x.toFixed(1) + 'px,0,0) translateX(-50%)';
            if (tick.label) {
                // Labels swell as they cross the centre, so the eye lands
                // on the current heading first.
                const swell = clamp(1 - abs / LABEL_SWELL_ARC, 0, 1);
                if (swell > 0) {
                    transform += ' scale(' + (1 + swell * 0.22).toFixed(3) + ')';
                }
            }
            tick.node.style.transform = transform;
            tick.node.style.opacity = clamp((HALF_FOV - abs) / FADE_ARC, 0, 1).toFixed(3);
        }

        const hasTarget = Number.isFinite(targetBearing);
        if (!hasTarget) {
            if (this._markerShown) {
                this._marker.style.opacity = '0';
                this._distance.style.opacity = '0';
                this._markerShown = false;
                this._distanceText = '';
                this._arrowSide = 0;
            }
            return;
        }

        const rel = wrapPi(targetBearing - facing);
        const absRel = Math.abs(rel);
        const behind = absRel > HALF_FOV;
        // Behind targets pin to the nearest strip edge and turn hollow, so
        // the rider still reads which way to turn.
        const x = clamp(half + rel * pxPerRad, EDGE_PAD, width - EDGE_PAD);

        const hasDistance = Number.isFinite(targetDistance) && targetDistance >= 0;
        // Proximity 0 far away, 1 on top of the bloom.
        const proximity = hasDistance
            ? clamp(1 - targetDistance / 320, 0, 1)
            : 0.35;
        // Alignment 0 off to the side, 1 dead ahead under the caret.
        const alignment = behind
            ? 0
            : clamp(1 - absRel / ALIGN_ARC, 0, 1);

        const scale = 0.9 + proximity * 0.45 + alignment * 0.25;
        this._marker.style.transform =
            'translate3d(' + x.toFixed(1) + 'px,0,0) translateX(-50%)' +
            ' scale(' + scale.toFixed(3) + ')';
        this._marker.style.opacity = behind ? '0.75' : '1';
        this._markerShown = true;

        // Halo strength rides proximity and alignment. Transform and
        // opacity stay on the compositor, so this costs no paint.
        const haloScale = 0.75 + proximity * 0.55 + alignment * 0.7;
        this._haloWrap.style.transform = 'scale(' + haloScale.toFixed(3) + ')';
        this._haloWrap.style.opacity = behind
            ? '0.25'
            : (0.45 + proximity * 0.3 + alignment * 0.25).toFixed(3);

        // Pulse quickens as the bloom nears. Bucketed, so the animation
        // duration changes a handful of times per approach.
        const pulseBucket = behind ? 0 : Math.round(proximity * 4);
        if (pulseBucket !== this._pulseBucket) {
            this._pulseBucket = pulseBucket;
            this._halo.style.animationDuration =
                (2.2 - pulseBucket * 0.32).toFixed(2) + 's';
        }

        // Diamond glow, bucketed to keep box-shadow paint writes rare.
        const glowBucket = behind
            ? -1
            : Math.round((proximity * 0.6 + alignment) * 6);
        if (glowBucket !== this._glowBucket || behind !== this._behind) {
            this._glowBucket = glowBucket;
            this._behind = behind;
            if (behind) {
                this._diamond.style.background = 'rgba(255,125,31,0.12)';
                this._diamond.style.boxShadow =
                    '0 0 6px 1px rgba(255,125,31,0.35)';
            } else {
                const g = glowBucket / 6; // 0 dim, 1.6 full flare
                this._diamond.style.background =
                    'radial-gradient(circle at 38% 38%,' +
                    (g > 0.75 ? '#ffe3b0' : SPICE_HOT) + ' 0%, ' +
                    SPICE + ' 62%, #d95d08 100%)';
                this._diamond.style.boxShadow =
                    '0 0 ' + Math.round(10 + g * 10) + 'px ' +
                    Math.round(2 + g * 3) + 'px rgba(255,125,31,' +
                    Math.min(0.95, 0.7 + g * 0.2).toFixed(2) + '),' +
                    '0 0 ' + Math.round(22 + g * 22) + 'px ' +
                    Math.round(6 + g * 8) + 'px rgba(255,125,31,' +
                    Math.min(0.58, 0.3 + g * 0.18).toFixed(2) + ')';
            }
        }

        // Edge arrow while pinned behind: points toward the turn.
        const arrowSide = behind ? (rel > 0 ? 1 : -1) : 0;
        if (arrowSide !== this._arrowSide) {
            this._arrowSide = arrowSide;
            if (arrowSide === 0) {
                this._arrow.style.opacity = '0';
            } else {
                this._arrow.style.transform =
                    'translate(-50%,-50%) translateX(' +
                    arrowSide * 13 + 'px) scaleX(' + arrowSide + ')';
                this._arrow.style.opacity = '1';
            }
        }

        if (hasDistance) {
            const text =
                targetDistance >= 1000
                    ? (targetDistance / 1000).toFixed(1) + ' km'
                    : Math.round(targetDistance) + ' m';
            if (text !== this._distanceText) {
                this._distance.textContent = text;
                this._distanceText = text;
            }
            this._distance.style.transform =
                'translate3d(' + x.toFixed(1) + 'px,0,0) translateX(-50%)';
            this._distance.style.opacity = behind ? '0.75' : '1';
        } else if (this._distanceText !== '') {
            this._distance.style.opacity = '0';
            this._distanceText = '';
        }
    }

    setVisible(visible) {
        this._visible = !!visible;
        if (!this.root) return;
        this.root.style.opacity = this._visible ? '1' : '0';
        this.root.style.visibility = this._visible ? 'visible' : 'hidden';
    }

    // Removes the DOM and the resize listener. Optional cleanup for the CEO.
    destroy() {
        if (typeof window !== 'undefined' && window.removeEventListener && this._onResize) {
            window.removeEventListener('resize', this._onResize);
        }
        if (this.root && this.root.parentNode) {
            this.root.parentNode.removeChild(this.root);
        }
        this.root = null;
    }
}
