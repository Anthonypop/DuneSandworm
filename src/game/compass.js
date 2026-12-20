// Compass strip for SANDWORM.
//
// A thin desert styled strip fixed at the top centre of the screen. It shows
// heading ticks (N, NE, E, SE, S, SW, W, NW plus minor ticks every 15
// degrees) sliding past a fixed centre caret, with a spice orange diamond
// marking the nearest spice objective and its distance.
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
const EDGE_PAD = 14; // px kept clear at each end for the clamped marker
const FADE_ARC = 0.26; // radians over which ticks fade near the strip edge

const SAND = '#e9d6ab';
const SAND_DIM = 'rgba(233, 214, 171, 0.55)';
const RULE = 'rgba(233, 214, 171, 0.45)';
const SPICE = '#ff7d1f';
const SERIF = 'Georgia, "Times New Roman", Times, serif';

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
        this._markerShown = true; // forces the hide write on first null target
        this._distanceText = '';
        this._ticks = [];

        if (typeof document === 'undefined') {
            this.root = null;
            return;
        }

        const root = el(
            'div',
            [
                'position:fixed',
                'top:calc(14px + env(safe-area-inset-top, 0px))',
                'left:50%',
                'transform:translateX(-50%)',
                'width:min(440px, 72vw)',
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

        // Strip: thin rules top and bottom over a soft ink wash that fades
        // out toward both ends.
        const strip = el(
            'div',
            [
                'position:relative',
                'height:46px',
                'overflow:hidden',
                'border-top:1px solid ' + RULE,
                'border-bottom:1px solid ' + RULE,
                'background:linear-gradient(90deg,' +
                    'rgba(24,16,8,0) 0%, rgba(24,16,8,0.42) 18%,' +
                    'rgba(24,16,8,0.42) 82%, rgba(24,16,8,0) 100%)',
                '-webkit-mask-image:linear-gradient(90deg,' +
                    'transparent 0%, #000 12%, #000 88%, transparent 100%)',
                'mask-image:linear-gradient(90deg,' +
                    'transparent 0%, #000 12%, #000 88%, transparent 100%)',
            ].join(';')
        );
        root.appendChild(strip);
        this._strip = strip;

        // Heading labels.
        for (const [text, bearing] of LABELS) {
            const cardinal = text.length === 1;
            const node = el(
                'div',
                [
                    'position:absolute',
                    'left:0',
                    'top:5px',
                    'font-size:' + (cardinal ? '14px' : '10px'),
                    'letter-spacing:0.14em',
                    'line-height:1',
                    'color:' + (text === 'N' ? SPICE : cardinal ? SAND : SAND_DIM),
                    'text-shadow:0 1px 6px rgba(10,6,2,0.85)',
                    'will-change:transform, opacity',
                ].join(';'),
                text
            );
            strip.appendChild(node);
            this._ticks.push({ node, bearing, shown: true });
        }

        // Minor ticks every 15 degrees, taller on the 45 degree points.
        for (let i = 0; i < 24; i++) {
            const bearing = (i * Math.PI) / 12;
            const major = i % 3 === 0;
            const node = el(
                'div',
                [
                    'position:absolute',
                    'left:0',
                    'bottom:6px',
                    'width:1px',
                    'height:' + (major ? '10px' : '6px'),
                    'background:' + (major ? SAND : SAND_DIM),
                    'will-change:transform, opacity',
                ].join(';')
            );
            strip.appendChild(node);
            this._ticks.push({ node, bearing, shown: true });
        }

        // Fixed centre caret: small triangle on the top rule plus a hairline.
        const caret = el(
            'div',
            [
                'position:absolute',
                'left:50%',
                'top:0',
                'transform:translateX(-50%)',
                'width:0',
                'height:0',
                'border-left:5px solid transparent',
                'border-right:5px solid transparent',
                'border-top:6px solid ' + SAND,
            ].join(';')
        );
        strip.appendChild(caret);

        const hairline = el(
            'div',
            [
                'position:absolute',
                'left:50%',
                'top:7px',
                'width:1px',
                'height:9px',
                'background:rgba(233,214,171,0.7)',
            ].join(';')
        );
        strip.appendChild(hairline);

        // Spice marker: outer wrapper carries position and scale, inner
        // diamond carries the fill so it can turn hollow when the target is
        // behind the rider.
        const marker = el(
            'div',
            [
                'position:absolute',
                'left:0',
                'top:27px',
                'opacity:0',
                'will-change:transform, opacity',
            ].join(';')
        );
        const diamond = el(
            'div',
            [
                'width:9px',
                'height:9px',
                'transform:rotate(45deg)',
                'background:' + SPICE,
                'border:1px solid rgba(255,190,120,0.95)',
                'box-shadow:0 0 10px 2px rgba(255,125,31,0.75)',
                'transition:background 160ms ease, box-shadow 160ms ease',
            ].join(';')
        );
        marker.appendChild(diamond);
        strip.appendChild(marker);
        this._marker = marker;
        this._diamond = diamond;

        // Distance label below the strip, tracking the marker.
        const distance = el(
            'div',
            [
                'position:absolute',
                'left:0',
                'top:52px',
                'font-size:10px',
                'letter-spacing:0.22em',
                'line-height:1',
                'white-space:nowrap',
                'color:' + SPICE,
                'text-shadow:0 1px 6px rgba(10,6,2,0.9)',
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
            tick.node.style.transform =
                'translate3d(' + x.toFixed(1) + 'px,0,0) translateX(-50%)';
            tick.node.style.opacity = clamp((HALF_FOV - abs) / FADE_ARC, 0, 1).toFixed(3);
        }

        const hasTarget = Number.isFinite(targetBearing);
        if (!hasTarget) {
            if (this._markerShown) {
                this._marker.style.opacity = '0';
                this._distance.style.opacity = '0';
                this._markerShown = false;
                this._distanceText = '';
            }
            return;
        }

        const rel = wrapPi(targetBearing - facing);
        const behind = Math.abs(rel) > HALF_FOV;
        // Behind targets pin to the nearest strip edge and turn hollow, so
        // the rider still reads which way to turn.
        const x = clamp(half + rel * pxPerRad, EDGE_PAD, width - EDGE_PAD);

        const hasDistance = Number.isFinite(targetDistance) && targetDistance >= 0;
        const scale = hasDistance
            ? clamp(1.35 - targetDistance / 300, 0.85, 1.35)
            : 1;

        this._marker.style.transform =
            'translate3d(' + x.toFixed(1) + 'px,0,0) translateX(-50%)' +
            ' scale(' + scale.toFixed(3) + ')';
        this._marker.style.opacity = behind ? '0.7' : '1';
        this._markerShown = true;

        if (behind !== this._behind) {
            this._behind = behind;
            this._diamond.style.background = behind ? 'rgba(255,125,31,0.12)' : SPICE;
            this._diamond.style.boxShadow = behind
                ? '0 0 6px 1px rgba(255,125,31,0.35)'
                : '0 0 10px 2px rgba(255,125,31,0.75)';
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
            this._distance.style.opacity = behind ? '0.7' : '1';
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
