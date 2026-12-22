/**
 * SNOWFLOW — entry point and frame orchestration.
 *
 * WebGPU only, by design. No WebGL path, no feature-detect branches: if the
 * adapter isn't there we say so once and stop.
 */

import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
// Side-effect import: installs `captureGPUFrameTime` / `getGPUFrameTimeCounter`
// onto the engine prototype, which is what makes the overlay's GPU row a real
// GPU number rather than the presentation cadence.
import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery";
import { Scene } from "@babylonjs/core/scene";
import { Vector3, Color3, Color4 } from "@babylonjs/core/Maths/math";

import { registerShaders } from "./shaders/registry.js";
import { S, onChange } from "./core/settings.js";
import {
    sample, checkSpike, stats, mark, installDrawCounter, endFrameDraws,
} from "./core/perf.js";
import { initInput, pollInput, endFrame, input } from "./core/input.js";
import { CameraRig } from "./core/camera.js";
import { CharacterController } from "./character/controller.js";
import { Character } from "./character/character.js";
import { OUTFITS } from "./character/outfits.js";
import { SnowContact } from "./character/snowContact.js";
import { SprayField } from "./vfx/particles.js";
import { SurfWake } from "./vfx/surfWake.js";
import { SpellSystem } from "./spells/spellSystem.js";
import { Sandworm } from "./worm/worm.js";
import { DesertMonuments } from "./world/monuments.js";
import { DesertProps } from "./world/props.js";
import { SpiceBeacon } from "./world/spiceBeacon.js";
import { DesertSkimmers } from "./world/skimmers.js";
import { SpiceGame } from "./game/spice.js";
import { GameAudio } from "./game/audio.js";
import { Overlay } from "./ui/overlay.js";
import { StartMenu } from "./ui/startMenu.js";
import { Sky } from "./render/sky.js";
import { ShadowSystem } from "./render/shadows.js";
import { Terrain } from "./terrain/terrain.js";
import { DepthPass } from "./render/depthPass.js";
import { PostChain } from "./post/postChain.js";
import { whenReady } from "./core/gpuUtil.js";
import * as loading from "./core/loading.js";

// ------------------------------------------------------- module-scope scratch
const _vel = new Vector3();

async function boot() {
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("view"));

    if (!navigator.gpu) {
        loading.fail(`Failed during ${loading.stage()}: WebGPU is not available in this browser.`);
        return;
    }

    await loading.phase("creating device", 0.05);

    const engine = new WebGPUEngine(canvas, {
        antialias: false, // TAA handles edges; MSAA here would just cost bandwidth
        stencil: false,
        powerPreference: "high-performance",
        enableAllFeatures: true,
        setMaximumLimits: true,
    });

    try {
        await engine.initAsync();
        if (engine._device && engine._device.addEventListener) {
            engine._device.addEventListener("uncapturederror", (ev) => {
                console.error("[WEBGPU]", ev.error && ev.error.message ? ev.error.message : String(ev));
            });
        }
    } catch (err) {
        console.error(err);
        loading.fail(`Failed during ${loading.stage()}: ${err && err.message ? err.message : String(err)}`);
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

    await loading.phase("building scene", 0.12);

    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.02, 0.03, 0.05, 1);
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
    await loading.phase("integrating atmosphere", 0.2);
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
    await loading.phase("baking heightfield", 0.34);
    const terrain = new Terrain(scene, sky, shadows);
    terrain.mesh.renderingGroupId = 1;
    await terrain.build();
    onChange("showTerrain", (v) => (terrain.mesh.isVisible = v));
    depthPass.registerCaster(terrain.mesh, terrain.makePrepassMaterial());

    await loading.phase("placing character", 0.62);

    const character = new CharacterController(terrain);
    character.position.set(0, 0, 0);
    character.snapToGround();

    // The figure: skeleton, garment simulation, shell fur.
    const figure = new Character(scene, terrain, sky, shadows, character);
    onChange("showCharacter", (v) => figure.setVisible(v));
    figure.registerPrepass(depthPass);

    // Airborne snow: footfall kick now, the surf plume and spell spray later.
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
    const worm = new Sandworm(scene, sky, shadows, character, terrain);
    worm.spray = spray;
    wake.worm = worm;
    figure.solver.worm = worm;
    worm.registerPrepass(depthPass);
    // Mission 1 brutalist desert megastructures & destructible sanctuary ruins.
    const monuments = new DesertMonuments(scene, sky, shadows, terrain);
    // Expand shadow height bounds so 28-54 m tall monuments never near-plane clip in the 3 cascades!
    shadows.setHeightBounds(shadows.minHeight, Math.max(shadows.maxHeight, monuments.maxWorldY + 6));
    monuments.registerPrepass(depthPass);

    // Round 11 desert landmarks: spires, ruins, wreckage, harvester,
    // crystals, banners, plants, rib bones. Excludes all monument footprints.
    const props = new DesertProps(scene, sky, shadows, terrain, monuments.getExclusionZones());
    props.registerPrepass(depthPass);
    // Round 15: 3D Volumetric Spice Blow Beacon + 4 Patrolling Desert Skimmers
    const beacon = new SpiceBeacon(scene, sky, terrain);
    const skimmers = new DesertSkimmers(scene, sky, terrain);
    spells.addConsumers(
        terrain.material, figure.bodyMat, figure.clothMat,
        wake.material, spray.material, worm.material, monuments.material, props.material
    );
    spells.registerPrepass(depthPass);

    // The rig needs ground heights and obstacle clearance to stay above terrain, worm & monuments.
    rig.groundAt = (x, z) => terrain.heightAt(x, z);
    rig.obstacleCeilingAt = (x, z) => worm.surfaceCeilingAt(x, z);
    rig.pushOutObstacle = (pos) => { worm.pushOutCamera(pos); monuments.pushOutCamera(pos); };

    const post = new PostChain(scene, rig.camera, depthPass, sky);

    const audio = new GameAudio();
    const spice = new SpiceGame(character, {
        exclusionZones: monuments.getExclusionZones(),
        audio,
        beacon,
        spray,
        rig,
        scene,
        terrain,
        spells,
    });
    monuments.onBreak = () => spice.onRuinSmashed();
    props.onBreak = () => spice.onRuinSmashed();
    spells.audio = audio;
    spells.onFeat = (label, pts) => spice.addFeat(label, pts);
    spells.onShockwave = (x, z, r) =>
        monuments.shatterWithinRadius(x, z, r, rig, spray, audio) +
        props.shatterWithinRadius(x, z, r, rig, spray, audio);
    spells.extraLight = (lights) => {
        if (!spice.done) {
            const p = beacon.worldPos;
            lights.add(p.x, p.y + 3.8, p.z, 24.0, 1.0, 0.48, 0.09, 3.8);
        }
    };
    const startMenu = new StartMenu({
        outfits: OUTFITS,
        initialOutfitId: figure.outfitId,
        onSelectOutfit: (id) => {
            figure.setOutfit(id);
            audio.outfitSwap();
        },
        onPlay: () => {
            startMenu.close();
            rig.menuMode = false;
            spice.setMenuOpen(false);
            audio.menuEnter();
        },
    });
    let booted = false;
    window.addEventListener("keydown", (e) => {
        if (!booted || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.code === "KeyC") {
            if (startMenu.isOpen) {
                startMenu.close();
                rig.menuMode = false;
                spice.setMenuOpen(false);
            } else {
                if (document.pointerLockElement && document.exitPointerLock) {
                    try {
                        document.exitPointerLock();
                    } catch {}
                }
                rig.menuMode = true;
                spice.setMenuOpen(true);
                startMenu.open();
            }
        }
    });
    spice.onRestart = () => {
        character.position.set(0, 0, 0);
        character.facing = 0;
        character.reset();
        spells.reset();
        figure.figure._feetInited = false;
        figure._needSettle = true;
        worm.reset();
        monuments.reset();
        props.reset();
        rig.yaw = 2.4;
        rig.pitch = 0.17;
        rig.reset();
    };
    const overlay = new Overlay({ rig, character });
    initInput(canvas, { onToggleOverlay: () => overlay.toggle() });

    // ------------------------------------------------------------- warm-up
    // Everything that can compile, compiles here — behind the loading screen.
    await loading.phase("compiling pipelines", 0.78);
    shadows.update(rig.camera, sky.sunDir);
    sky.render(rig, 0);
    await terrain.warmUp();
    terrain.update(rig.camera.position, character.position, 0);
    figure.update(0);
    terrain.setBootContacts(figure.figure.bootContact, figure.figure.bootAxes);
    worm.setBootContacts(figure.figure.bootContact, figure.figure.bootAxes);
    figure.sync(rig.camera.position);
    await figure.warmUp();
    spray.update(0, rig.camera.position);
    await spray.warmUp();
    await wake.warmUp();
    await worm.warmUp();
    await monuments.warmUp();
    await props.warmUp();
    await beacon.warmUp();
    await skimmers.warmUp();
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

    await loading.phase("warming render targets", 0.92);
    // A few real frames so every render target is allocated and every pipeline
    // has actually been bound at least once.
    for (let i = 0; i < 3; i++) {
        scene.render();
        await loading.nextFrame();
    }
    // Only now: the spell and debris meshes had to be standing *through* those
    // frames for their render pipelines to exist. See `WaterBody.warmUp`.
    spells.finishWarmUp();
    monuments.finishWarmUp();
    props.finishWarmUp();

    // ------------------------------------------------------------- run loop
    let prev = performance.now();
    let time = 0;

    engine.runRenderLoop(() => {
        const now = performance.now();
        let dtMs = now - prev;
        prev = now;
        if (dtMs > 100) dtMs = 100;
        const dt = S.freezeTime ? 0 : dtMs / 1000;
        time += dt;

        pollInput();

        // Per-system CPU timing. Babylon's WebGPU timestamp queries are
        // whole-frame, so the GPU row is a total and these are not subdivisions
        // of it — the overlay labels them `cpu` for that reason.
        const tFrame = performance.now();
        const menuOpen = startMenu.isOpen;

        if (!menuOpen) {
            character.update(dt, rig);
            terrain.heightfield.clampToPlayArea(character.position);
            monuments.resolveWalkCollision(character, worm);
            monuments.resolveWormCollision(character, worm, rig, spray);
            props.resolveWalkCollision(character, worm);
        }
        // Pose and simulate before the contact pass: the footprints are stamped
        // at the boot's actual planted position, which only exists once the
        // figure has been solved. Keeps scarf billowing live in the desert wind on Start Menu.
        figure.update(dt, rig.camera.position);
        terrain.setBootContacts(figure.figure.bootContact, figure.figure.bootAxes);
        worm.setBootContacts(figure.figure.bootContact, figure.figure.bootAxes);
        if (!menuOpen) {
            contact.update(dt);
        }
        const tChar = performance.now();

        // Update worm spine & sand brushes BEFORE camera rig so the camera clears
        // THIS frame's exact spine (zero 1-frame lag) and brushes land before terrain.
        if (!menuOpen) {
            worm.update(dt, rig.camera.position);
        }

        _vel.copyFrom(character.velocity);
        rig.update(dt, character.position, _vel, character.lean, character.speed01, character.surf);

        // Jitters the projection and republishes everything the screen-space
        // passes derive from the camera. Must be after the rig has moved and
        // before anything reads `scene.getTransformMatrix()` — which the depth
        // prepass and the beauty pass both do.
        post.update(dt, menuOpen ? 0 : character.streak01, rig.distance);
        sky.update();
        sky.render(rig, time);
        shadows.update(rig.camera, sky.sunDir);
        // After the shadow refit, so the water and the ice carry this frame's
        // cascade matrices; before the terrain, so the brushes every spell
        // writes are in the staging array when the simulation pass runs.
        if (menuOpen) {
            spells.lights.scale = S.spellLight;
            spells.lights.begin();
            if (spells.extraLight) spells.extraLight(spells.lights);
            for (let i = 0; i < spells._consumers.length; i++) {
                spells.lights.apply(spells._consumers[i]);
            }
            spells.water.update(0, rig.camera.position);
            spells.crystals.update(0, rig.camera.position);
        } else {
            spells.update(dt, rig.camera.position);
        }
        const tSpells = performance.now();
        // Sync worm uniforms after shadow refit so cascade matrices & cameraPos are current.
        worm.sync(rig.camera.position);
        monuments.update(dt, rig.camera.position, worm, character, rig, spray, audio);
        props.update(dt, rig.camera.position, worm, character, rig, spray, audio);
        terrain.update(rig.camera.position, character.position, dt);
        const tTerrain = performance.now();
        // After the shadow refit, so the figure's uniforms carry this frame's
        // cascade matrices rather than last frame's.
        figure.sync(rig.camera.position);
        // Before the spray: the wake decides where its own lip is, and the
        // grains it sheds have to be in the pool before the pool is uploaded.
        if (!menuOpen) {
            wake.update(dt, rig.camera.position);
            spice.update(dt);
        }
        beacon.update(dt, rig.camera.position, spice.target, character.position, !spice.done, spray);
        skimmers.update(dt, rig.camera.position);
        audio.update(menuOpen ? 0 : character.speed01, dt, menuOpen ? 0 : character.emerge);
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
            (worm.mesh.isVisible ? worm.mesh.metadata.triangles : 0) + monuments.triangles + props.triangles +
            (beacon.visible ? beacon.triangleCount : 0) + skimmers.triangleCount +
            spray.liveCount * 2;

        sample(dtMs);
        checkSpike(dtMs);
        overlay.update(dtMs, engine);

        endFrame();
    });

    await loading.done();
    booted = true;
    const noMenu = new URLSearchParams(window.location.search).get("nomenu") === "1";
    if (!noMenu) {
        rig.menuMode = true;
        spice.setMenuOpen(true);
        startMenu.open();
    }
    setTimeout(() => overlay.resetSpikes(), 800);

    globalThis.SNOWFLOW = {
        engine, scene, rig, character, figure, contact, spray, wake, worm, spells,
        overlay, terrain, sky, shadows, post, depthPass, monuments, props, beacon, skimmers, spice,
        startMenu, OUTFITS,
        S, input, perfStats: stats,
    };
}

boot().catch((err) => {
    console.error(err);
    loading.fail(`Failed during ${loading.stage()}: ${err && err.message ? err.message : String(err)}`);
});
