/**
 * SANDWORM: entry point and frame orchestration.
 *
 * Ride a giant sandworm across endless dunes and collect spice blooms.
 * Built on the Snow Flow engine by Noniv, MIT licence.
 * WebGPU only, by design. If the adapter is missing, the boot screen
 * names the failing stage and gives plain next steps.
 */

import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
// Side-effect import: installs `captureGPUFrameTime` / `getGPUFrameTimeCounter`
// onto the engine prototype, which is what makes the overlay's GPU row a real
// GPU number rather than the presentation cadence.
import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery";
import { Scene } from "@babylonjs/core/scene";
import { Vector3, Color3, Color4 } from "@babylonjs/core/Maths/math";

import { registerShaders } from "./shaders/registry.js";
import { S, onChange, applyPreset } from "./core/settings.js";
import {
    sample, checkSpike, stats, mark, installDrawCounter, endFrameDraws,
} from "./core/perf.js";
import { initInput, pollInput, endFrame, input } from "./core/input.js";
import { CameraRig } from "./core/camera.js";
import { CharacterController } from "./character/controller.js";
import { Character } from "./character/character.js";
import { SnowContact } from "./character/snowContact.js";
import { SprayField } from "./vfx/particles.js";
import { SurfWake } from "./vfx/surfWake.js";
import { SpellSystem } from "./spells/spellSystem.js";
import { Overlay } from "./ui/overlay.js";
import { Sky } from "./render/sky.js";
import { ShadowSystem } from "./render/shadows.js";
import { Terrain } from "./terrain/terrain.js";
import { DepthPass } from "./render/depthPass.js";
import { PostChain } from "./post/postChain.js";
import { whenReady } from "./core/gpuUtil.js";
import * as loading from "./core/loading.js";
import { Sandworm, RIDER_BACK_OFFSET } from "./worm/worm.js";
import { Hud } from "./game/hud.js";
import { Compass } from "./game/compass.js";
import { Objectives } from "./game/objectives.js";
import { Props } from "./game/props.js";
import { GameAudio } from "./game/audio.js";
import { TouchControls } from "./game/touch.js";
import { DebugPanel } from "./game/debug.js";

// Dev screenshot mode: ?shot=1 auto-rides for repeatable POV captures.
// It stays out of the player UI and changes nothing without the param.
const PARAMS = new URLSearchParams(location.search);
const SHOT = PARAMS.get("shot");
// Debug hunt for the black scene, Dec 20 2026. ?debug=1 shows the debug
// panel. ?safe=1 also forces original Snow Flow sun, exposure and post
// values and hides the new worm, props and objectives, so one click on
// Anthony machine isolates whether the frame dies in the original engine
// path or in our additions. F2 toggles the panel any time.
const DEBUG = PARAMS.get("debug") === "1" || PARAMS.get("safe") === "1";
const SAFE = PARAMS.get("safe") === "1";

// ------------------------------------------------------- module-scope scratch
const _vel = new Vector3();

async function boot() {
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("view"));

    // Quality pick from the title screen, applied before anything builds.
    applyPreset(window.__SANDWORM_QUALITY || "medium");

    if (SAFE) {
        // Original Snow Flow values, copied from the reference repo
        // settings.js. Sand colours stay. Everything else goes home.
        Object.assign(S, {
            sunAzimuth: 118, sunElevation: 13.0, sunIntensity: 4.2,
            sunTempWarm: 1.0, ambientIntensity: 1.0, ambientBlue: 1.0,
            fogDensity: 0.0072, fogHeightFalloff: 0.045, fogStart: 24,
            aerialStrength: 1.0, exposure: 0.105, contrast: 1.14,
            bloomStrength: 0.22, grainStrength: 0.022,
            sharpenStrength: 0.55, taa: true, ssr: false, dof: false,
            bloom: true, grain: true, sharpen: true,
            showLightShafts: true, shaftStrength: 0.30,
        });
    }

    if (!navigator.gpu) {
        loading.fail("WebGPU is not available in this browser.");
        return;
    }

    await loading.phase("starting WebGPU", 0.05);

    const engine = new WebGPUEngine(canvas, {
        antialias: false, // TAA handles edges; MSAA here would just cost bandwidth
        stencil: false,
        powerPreference: "high-performance",
        enableAllFeatures: true,
        setMaximumLimits: true,
    });

    try {
        await engine.initAsync();
    } catch (err) {
        console.error(err);
        loading.fail("WebGPU could not start on this device.");
        return;
    }

    // The heightfield is R32F and is filtered in the vertex shader, which needs
    // this feature. Every desktop GPU that can run this demo has it.
    const filterable = engine.getCaps().textureFloatLinearFiltering;
    if (!filterable) {
        console.warn("[snowflow] float32-filterable unavailable; height will step");
    }

    const applyScale = () => engine.setHardwareScalingLevel(1 / S.resolutionScale);
    applyScale();
    onChange("resolutionScale", applyScale);
    window.addEventListener("resize", () => engine.resize());

    installDrawCounter(engine);
    // WebGPU timestamp queries. The engine is created with `enableAllFeatures`,
    // so `timestamp-query` is on wherever the adapter has it; if it does not,
    // the counter simply stays at zero and the overlay shows a dash.
    engine.captureGPUFrameTime(true);
    registerShaders();

    await loading.phase("building the desert", 0.12);

    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.16, 0.10, 0.05, 1);
    scene.autoClear = true;
    // Do NOT clear depth between rendering groups. Babylon clears depth before
    // every group by default; here group 1 is the opaque scene and group 2 is
    // the alpha-blended water and spray, which must depth-test against it.
    scene.setRenderingAutoClearDepthStencil(1, false);
    scene.setRenderingAutoClearDepthStencil(2, false);
    // No stock lights: every material here computes its own lighting.
    scene.ambientColor = new Color3(0, 0, 0);

    const rig = new CameraRig(scene, canvas);
    scene.activeCamera = rig.camera;

    // ------------------------------------------------------------------ sky
    await loading.phase("building the desert sky", 0.2);
    const sky = new Sky(scene);
    sky.mesh.renderingGroupId = 0;
    await sky.solve();

    // -------------------------------------------------------------- shadows
    const shadows = new ShadowSystem(scene);

    // The camera-space depth prepass. It is a custom render target, and the
    // scene renders those in registration order — so creating it here, after
    // the cascades and before anything that draws, is the whole of the
    // scheduling.
    const depthPass = new DepthPass(scene);

    // -------------------------------------------------------------- terrain
    await loading.phase("shaping the dunes", 0.34);
    const terrain = new Terrain(scene, sky, shadows);
    terrain.mesh.renderingGroupId = 1;
    await terrain.build();
    onChange("showTerrain", (v) => (terrain.mesh.isVisible = v));
    depthPass.registerCaster(terrain.mesh, terrain.makePrepassMaterial());

    await loading.phase("placing the rider", 0.62);

    const character = new CharacterController(terrain);
    character.position.set(0, 0, 0);
    character.position.y = terrain.heightAt(0, 0);

    // The figure: skeleton, garment simulation, shell fur.
    const figure = new Character(scene, terrain, sky, shadows, character);
    onChange("showCharacter", (v) => figure.setVisible(v));
    figure.registerPrepass(depthPass);

    await loading.phase("raising the worm", 0.7);
    const worm = new Sandworm(scene, sky, shadows);
    worm.mesh.renderingGroupId = 1;
    worm.registerShadowCaster();
    worm.registerPrepass(depthPass);
    onChange("showCharacter", (v) => worm.setVisible(v));

    // Airborne sand: trench plume, breach spray and ability spray share one pool.
    const spray = new SprayField(scene, terrain, sky, shadows);

    // Feet and the surf groove write into the terrain state buffer through here.
    const contact = new SnowContact(character, terrain.deform, figure.figure, spray);

    // The breaking wave, its bow crest and the plume it sheds.
    const wake = new SurfWake(scene, sky, shadows, character, spray, terrain);
    onChange("showWake", (v) => wake.setEnabled(v));
    wake.registerPrepass(depthPass);

    // The five spells, the water body they bend and the ice they leave. Every
    // one of them writes into the same terrain state buffer the feet and the
    // wake do, and lights the snow through the same four-slot pool.
    const spells = new SpellSystem(
        scene, sky, shadows, terrain, character, figure.figure, rig, spray
    );
    // Every surface a spell can light.
    spells.addConsumers(
        terrain.material, figure.bodyMat, figure.clothMat,
        wake.material, spray.material
    );
    spells.registerPrepass(depthPass);

    // The rig needs ground heights to keep the spring arm above the snow.
    rig.groundAt = (x, z) => terrain.heightAt(x, z);

    const post = new PostChain(scene, rig.camera, depthPass, sky);

    const overlay = new Overlay({ rig, character });
    initInput(canvas, { onToggleOverlay: () => overlay.toggle() });

    // Game layer: spice objectives, desert props, HUD, compass, audio, touch.
    const objectives = new Objectives(scene, terrain);
    const props = new Props(scene, terrain);
    const hud = new Hud();
    const compass = new Compass();
    const audio = new GameAudio();
    const touch = new TouchControls(input);
    canvas.addEventListener("click", () => audio.start());
    hud.showMessage("Collect 12 spice blooms", 4);

    // Debug panel plus system toggles for the black scene hunt. Safe mode
    // starts with the new systems hidden, matching the toggle state.
    const postSaved = {};
    const debugPanel = new DebugPanel((name, on) => {
        if (name === "post") {
            const keys = ["taa", "bloom", "grain", "sharpen", "showLightShafts", "dof", "ssr"];
            if (!on) for (const k of keys) { postSaved[k] = S[k]; S[k] = false; }
            else for (const k of keys) if (k in postSaved) S[k] = postSaved[k];
        } else if (name === "sky") sky.mesh.isVisible = on;
        else if (name === "terrain") terrain.mesh.isVisible = on;
        else if (name === "worm") worm.setVisible(on);
        else if (name === "props") {
            props.setVisible(on);
            for (const m of scene.meshes) {
                if (m.name.startsWith("spice") || m.name.startsWith("bloom")) m.isVisible = on;
            }
        } else if (name === "deform") S.deformDepth = on ? 1.0 : 0.0;
    }, DEBUG);
    if (SAFE) {
        debugPanel.setToggle("worm", false);
        debugPanel.setToggle("props", false);
    }

    // ------------------------------------------------------------- warm-up
    // Everything that can compile, compiles here — behind the loading screen.
    await loading.phase("warming up the graphics", 0.78);
    shadows.update(rig.camera, sky.sunDir);
    sky.render(rig, 0);
    await terrain.warmUp();
    terrain.update(rig.camera.position, character.position, 0);
    figure.figure.rootOffsetY = RIDER_BACK_OFFSET;
    figure.update(0);
    figure.sync(rig.camera.position);
    worm.update(0, character, terrain);
    await worm.warmUp();
    await figure.warmUp();
    spray.update(0, rig.camera.position);
    await spray.warmUp();
    await wake.warmUp();
    await spells.warmUp(
        character.position.x + 3, character.position.y, character.position.z + 3
    );
    await whenReady(sky.material, "sky material", [sky.mesh, false]);
    await depthPass.warmUp();
    post.update(0, 0, rig.distance);
    const passes = post.passes;
    for (let i = 0; i < passes.length; i++) {
        await whenReady(passes[i], "post:" + passes[i].name);
    }

    await loading.phase("first frames of sand", 0.92);
    // A few real frames so every render target is allocated and every pipeline
    // has actually been bound at least once.
    for (let i = 0; i < 3; i++) {
        scene.render();
        await loading.nextFrame();
    }
    // Only now: the spell meshes had to be standing *through* those frames for
    // their render pipelines to exist. See `WaterBody.warmUp`.
    spells.finishWarmUp();

    // ------------------------------------------------------------- run loop
    let prev = performance.now();
    let time = 0;
    // The ride and the timer wait for the first click. Before that the
    // scene renders behind the title and the rider stands still, so the
    // clock never burns while the player reads the controls.
    let started = !!SHOT;
    canvas.addEventListener("click", () => { started = true; });

    engine.runRenderLoop(() => {
        const now = performance.now();
        let dtMs = now - prev;
        prev = now;
        if (dtMs > 100) dtMs = 100;
        const dt = S.freezeTime ? 0 : dtMs / 1000;
        time += dt;

        pollInput();
        touch.apply();
        if (SHOT) { input.moveZ = 1; input.sprint = SHOT === "boost"; }
        if (input.mutePressed) {
            const muted = audio.toggleMute();
            hud.showMessage(muted ? "Sound off" : "Sound on", 1.5);
        }
        if (input.restartPressed) {
            objectives.restart(character);
            hud.showMessage("Collect 12 spice blooms", 3);
        }
        if (input.spellPressed) audio.ability();
        if (input.breachPressed) { audio.breach(); rig.addTrauma(0.35); }

        // Per-system CPU timing. Babylon's WebGPU timestamp queries are
        // whole-frame, so the GPU row is a total and these are not subdivisions
        // of it — the overlay labels them `cpu` for that reason.
        const tFrame = performance.now();

        const gameDt = started ? dt : 0;
        character.update(gameDt, rig);
        terrain.heightfield.clampToPlayArea(character.position);
        if (character.landedPulse) { audio.land(); rig.addTrauma(0.55); }
        // Rider feet stand on the worm back, grounded and through the breach.
        figure.figure.rootOffsetY =
            character.position.y + RIDER_BACK_OFFSET -
            terrain.heightAt(character.position.x, character.position.z);
        // Pose and simulate before the contact pass: the footprints are stamped
        // at the boot's actual planted position, which only exists once the
        // figure has been solved.
        figure.update(dt);
        contact.update(dt);
        const tChar = performance.now();

        _vel.copyFrom(character.velocity);
        rig.update(dt, character.position, _vel, character.lean, character.speed01);

        // Jitters the projection and republishes everything the screen-space
        // passes derive from the camera. Must be after the rig has moved and
        // before anything reads `scene.getTransformMatrix()` — which the depth
        // prepass and the beauty pass both do.
        post.update(dt, character.streak01, rig.distance);
        sky.update();
        sky.render(rig, time);
        shadows.update(rig.camera, sky.sunDir);
        // After the shadow refit, so the water and the ice carry this frame's
        // cascade matrices; before the terrain, so the brushes every spell
        // writes are in the staging array when the simulation pass runs.
        spells.update(dt, rig.camera.position);
        const tSpells = performance.now();
        terrain.update(rig.camera.position, character.position, dt);
        const tTerrain = performance.now();
        // After the shadow refit, so the figure's uniforms carry this frame's
        // cascade matrices rather than last frame's.
        figure.sync(rig.camera.position);
        worm.update(dt, character, terrain);
        const objectiveEvent = objectives.update(gameDt, character);
        if (objectiveEvent === "collected") {
            audio.chime();
            hud.showMessage("Spice " + objectives.spice + " of " + objectives.spiceGoal, 2);
        } else if (objectiveEvent === "won") {
            audio.chime();
            hud.showMessage("The spice is yours. Press R to ride again", 6);
        } else if (objectiveEvent === "timeup") {
            hud.showMessage("Time is gone. Press R to ride again", 6);
        }
        props.update(dt, character);
        hud.update({
            speedKmh: character.speed * 3.6,
            spice: objectives.spice,
            spiceGoal: objectives.spiceGoal,
            timeLeft: objectives.timeLeft,
            muted: audio.muted,
        });
        compass.update(character.facing, objectives.nearestBearing, objectives.nearestDistance);
        audio.update(dt, character.speed01, character.airborne);
        debugPanel.update(dtMs / 1000, {
            speedKmh: character.speed * 3.6,
            camX: rig.camera.position.x, camY: rig.camera.position.y,
            camZ: rig.camera.position.z,
            riderX: character.position.x, riderY: character.position.y,
            riderZ: character.position.z,
            groundY: terrain.heightAt(character.position.x, character.position.z),
            sunElevation: S.sunElevation, sunIntensity: S.sunIntensity,
            exposure: S.exposure, tonemap: S.tonemap,
            preset: S.preset, safe: SAFE,
        });
        // Before the spray: the wake decides where its own lip is, and the
        // grains it sheds have to be in the pool before the pool is uploaded.
        wake.update(dt, rig.camera.position);
        spray.update(dt, rig.camera.position);
        const tVfx = performance.now();

        scene.render();
        post.endFrame();
        const tRender = performance.now();

        mark("cpu character", tChar - tFrame);
        mark("cpu spells", tSpells - tChar);
        mark("cpu terrain", tTerrain - tSpells);
        mark("cpu wake+spray", tVfx - tTerrain);
        mark("cpu submit", tRender - tVfx);
        mark("cpu total", tRender - tFrame);
        stats.gpuMs = engine.getGPUFrameTimeCounter().lastSecAverage / 1e6;

        endFrameDraws();
        stats.triangles =
            (terrain.mesh.metadata ? terrain.mesh.metadata.triangles : 0) +
            (S.showCharacter ? figure.triangles : 0) +
            (wake.mesh.isVisible ? wake.mesh.metadata.triangles : 0) +
            spells.triangles +
            spray.liveCount * 2;

        sample(dtMs);
        checkSpike(dtMs);
        overlay.update(dtMs, engine);

        endFrame();
    });

    await loading.done();
    setTimeout(() => overlay.resetSpikes(), 800);

    globalThis.SANDWORM = {
        engine, scene, rig, character, figure, contact, spray, wake, spells,
        overlay, terrain, sky, shadows, post, depthPass, worm,
        objectives, props, hud, compass, audio,
        S, input, perfStats: stats,
    };
    globalThis.SNOWFLOW = globalThis.SANDWORM;
}

boot().catch((err) => {
    console.error(err);
    loading.fail("The game could not start.");
});
