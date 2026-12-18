import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  createAmbientLayers,
  createBeamUniform,
  setBeams,
  type AmbientShared,
} from "./chain-backdrop-ambient-layers";
import { chainPathGlsl, createChainLayers, type ChainShape } from "./chain-backdrop-chain-layers";

/**
 * Home hero backdrop: a chain of hairline blocks drifting past a fixed live head. A confirmation pulse runs the
 * length of the chain every seven seconds and each block flashes in the accent colour as it crosses the head.
 * Behind the chain sit soft light beams and a drifting node network (chain-backdrop-ambient-layers.ts); the pulse
 * sweeps the network in step with the chain and the beams swell as it crosses the head. The camera eases toward
 * the pointer for a little depth. The blocks are generic and carry no amounts. Colours come from the --point-*
 * and accent tokens.
 */

const BLOCKS = 16;
const SPACING = 1.55;
const BLOCK_SIZE = 0.95;
const SCROLL_PER_SECOND = 0.16;
const PULSE_SECONDS = 7;
const HEAD_STATION = BLOCKS - 5.5;
const STILL_FRAME_SECONDS = 9.5;
const CAMERA_HOME = new THREE.Vector3(0, 1.4, 14);
const PARALLAX_X = 0.7;
const PARALLAX_Y = 0.35;
const NODES_DESKTOP = 64;
const NODES_NARROW = 34;
const NARROW_WIDTH = 640;
/** Edge length of the sealed core, as a fraction of its block. */
const CORE_SCALE = 0.4;
/** The scene is soft light and hairlines, so it gains little from the full density of a retina screen. */
const MAX_PIXEL_RATIO = 1.5;
/** Average frame time (ms) over a sample above which the render density is stepped down. */
const SLOW_FRAME_MS = 36;
const SAMPLE_FRAMES = 40;
const MIN_PIXEL_RATIO = 0.75;
/** How far the camera glides in and up as the hero scrolls away, in world units. */
const SCROLL_DEPTH = 3;
const SCROLL_LIFT = 1.1;
/** Long enough for the page transition (see --dur-* in tokens.css) to finish before the WebGL setup runs. */
const TRANSITION_MS = 300;
const CHAIN: ChainShape = { blocks: BLOCKS, spacing: SPACING, headStation: HEAD_STATION };

function tokenToVector(name: string): THREE.Vector3 {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) return new THREE.Vector3(0.7, 0.7, 0.7);
  ctx.fillStyle = raw;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return new THREE.Vector3(r / 255, g / 255, b / 255);
}

/**
 * Merge every block's cube edges (lines) or faces (triangles), the sealed core inside each block, and the links
 * between blocks into one geometry. aKind: 0 shell, 1 link, 2 core.
 */
function buildGeometry(mode: "lines" | "fill"): THREE.BufferGeometry {
  const cube = new THREE.BoxGeometry(BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
  const source = mode === "lines" ? new THREE.EdgesGeometry(cube) : cube.toNonIndexed();
  const base = source.getAttribute("position").array as Float32Array;
  const positions: number[] = [];
  const index: number[] = [];
  const link: number[] = [];
  const kind: number[] = [];

  for (let i = 0; i < BLOCKS; i += 1) {
    for (let v = 0; v < base.length; v += 3) {
      positions.push(base[v], base[v + 1], base[v + 2]);
      index.push(i);
      link.push(0);
      kind.push(0);
    }
    for (let v = 0; v < base.length; v += 3) {
      positions.push(base[v] * CORE_SCALE, base[v + 1] * CORE_SCALE, base[v + 2] * CORE_SCALE);
      index.push(i);
      link.push(0);
      kind.push(2);
    }
    if (mode === "lines") {
      positions.push(0, 0, 0, 0, 0, 0);
      index.push(i, i);
      link.push(0, 1);
      kind.push(1, 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aIndex", new THREE.Float32BufferAttribute(index, 1));
  geometry.setAttribute("aLink", new THREE.Float32BufferAttribute(link, 1));
  geometry.setAttribute("aKind", new THREE.Float32BufferAttribute(kind, 1));
  cube.dispose();
  source.dispose();
  return geometry;
}

const VERTEX = /* glsl */ `
  uniform float uScroll;
  uniform float uPulse;
  uniform float uTime;
  attribute float aIndex;
  attribute float aLink;
  attribute float aKind;
  varying float vLit;
  varying float vHead;
  varying float vFade;
  varying float vDepth;
  varying float vKind;
  varying float vTop;

  ${chainPathGlsl(CHAIN)}

  mat3 turnY(float a) {
    return mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a));
  }

  void main() {
    float tb = mod(aIndex - uScroll, N);
    float t = tb + aLink;
    vec3 shape = position;
    // The core turns slowly inside its block, each at its own phase, so the chain never moves in lockstep.
    if (aKind > 1.5) shape = turnY(uTime * 0.55 + aIndex * 1.3) * shape;
    mat3 rotY = turnY(0.62);
    mat3 rotX = mat3(1.0, 0.0, 0.0, 0.0, cos(0.38), sin(0.38), 0.0, -sin(0.38), cos(0.38));
    vec3 local = rotX * rotY * shape;
    vec3 world = chain(t) + local;
    vLit = exp(-pow((t - uPulse) / 1.1, 2.0));
    vHead = exp(-pow((tb - ${HEAD_STATION.toFixed(1)}) / 0.7, 2.0));
    vFade = smoothstep(0.0, 2.5, t) * (1.0 - smoothstep(N - 2.5, N, t));
    vDepth = clamp((world.z + 3.0) / 4.5, 0.0, 1.0);
    vKind = aKind;
    // Lit from above: the upper edges and faces of every block are a little brighter than the lower ones.
    vTop = clamp(shape.y / ${BLOCK_SIZE.toFixed(2)} + 0.5, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uLo;
  uniform vec3 uMid;
  uniform vec3 uHi;
  uniform vec3 uAccent;
  uniform float uFill;
  varying float vLit;
  varying float vHead;
  varying float vFade;
  varying float vDepth;
  varying float vKind;
  varying float vTop;
  void main() {
    float core = step(1.5, vKind);
    vec3 col = mix(uLo, uMid, vDepth);
    col = mix(col, uHi, vLit);
    col = mix(col, uAccent, vHead);
    // A sealed core is always faintly gold and flares as the confirmation reaches it.
    col = mix(col, uAccent, core * (0.45 + 0.5 * vLit));
    float line = 0.5 + 0.3 * vDepth + vLit * 0.45 + vHead * 0.4 + core * (0.15 + 0.35 * vLit);
    float fill = 0.045 + vLit * 0.1 + vHead * 0.12 + core * (0.05 + 0.2 * vLit + 0.1 * vHead);
    float lightFromAbove = 0.8 + 0.35 * vTop;
    gl_FragColor = vec4(col, mix(line, fill, uFill) * vFade * lightFromAbove);
  }
`;

export function ChainBackdrop() {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runRef = useRef({ visible: true, held: false });
  const [held, setHeld] = useState(false);
  const [reduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    runRef.current.held = held || reduced;
  }, [held, reduced]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    let cancelled = false;
    let teardown: (() => void) | null = null;

    // Setting up WebGL (the context, then the shaders) takes long enough to freeze the page for a moment. It is kept
    // off the navigation: the page paints first, the page transition is let to finish, and the work runs in separate
    // tasks, so the headline and buttons are up and answering before the backdrop starts. A fixed wait is used rather
    // than an idle callback, which does not fire while the transition animates and so held the backdrop back by
    // nearly a second.
    const afterPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    const afterTransition = () => new Promise<void>((resolve) => setTimeout(resolve, TRANSITION_MS));

    const init = async () => {
    await afterPaint();
    await afterTransition();
    if (cancelled) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      return;
    }
    await afterPaint();
    if (cancelled) {
      renderer.dispose();
      renderer.forceContextLoss();
      return;
    }
    const basePixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    renderer.setPixelRatio(basePixelRatio);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
    camera.position.copy(CAMERA_HOME);
    camera.lookAt(0, -0.6, 0);

    const colours = {
      uLo: { value: tokenToVector("--point-lo") },
      uMid: { value: tokenToVector("--point-mid") },
      uHi: { value: tokenToVector("--point-hi") },
      uAccent: { value: tokenToVector("--color-accent") },
    };
    const shared = {
      uScroll: { value: 0 },
      uPulse: { value: 0 },
      uTime: { value: 0 },
      uPulseX: { value: 0 },
      uBoost: { value: 0 },
      uAspect: { value: 1 },
      uBeams: { value: createBeamUniform() },
      uPixelRatio: { value: renderer.getPixelRatio() },
      ...colours,
    } satisfies AmbientShared & { uScroll: { value: number }; uPulse: { value: number } };
    const makeMaterial = (fill: number) =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { ...shared, uFill: { value: fill } },
      });

    const lineGeometry = buildGeometry("lines");
    const fillGeometry = buildGeometry("fill");
    const lineMaterial = makeMaterial(0);
    const fillMaterial = makeMaterial(1);
    const faces = new THREE.Mesh(fillGeometry, fillMaterial);
    const edges = new THREE.LineSegments(lineGeometry, lineMaterial);
    faces.renderOrder = 0;
    edges.renderOrder = 1;
    faces.frustumCulled = false;
    edges.frustumCulled = false;
    scene.add(faces, edges);

    const ambient = createAmbientLayers(shared, wrap.clientWidth < NARROW_WIDTH ? NODES_NARROW : NODES_DESKTOP);
    scene.add(...ambient.objects);
    const chainLayers = createChainLayers(CHAIN, shared);
    scene.add(...chainLayers.objects);

    const disposeScene = () => {
      ambient.dispose();
      chainLayers.dispose();
      lineGeometry.dispose();
      fillGeometry.dispose();
      lineMaterial.dispose();
      fillMaterial.dispose();
      renderer.dispose();
      // dispose() frees the scene but not the context; without this each visit to the page leaves one behind.
      renderer.forceContextLoss();
    };
    // Compile the shaders off the main thread where the browser allows it, instead of inside the first render.
    await renderer.compileAsync(scene, camera);
    await renderer.compileAsync(ambient.beamScene, camera);
    if (cancelled) {
      disposeScene();
      return;
    }

    const setTime = (seconds: number) => {
      shared.uTime.value = seconds;
      setBeams(shared, seconds);
      shared.uScroll.value = seconds * SCROLL_PER_SECOND;
      shared.uPulse.value = ((seconds / PULSE_SECONDS) % 1) * (BLOCKS + 4) - 2;
      shared.uPulseX.value = (shared.uPulse.value - BLOCKS * 0.5) * SPACING;
      shared.uBoost.value = Math.exp(-(((shared.uPulse.value - HEAD_STATION) / 1.6) ** 2));
    };

    // Pointer parallax: the camera eases toward the pointer. Skipped for reduced motion, where nothing animates.
    const pointer = { x: 0, y: 0 };
    const onPointerMove = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    if (!reduced) window.addEventListener("pointermove", onPointerMove, { passive: true });

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = wrap;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h, false);
      ambient.resize(w, h);
      shared.uAspect.value = w / h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    resize();

    const visibility = new IntersectionObserver(([entry]) => {
      runRef.current.visible = entry.isIntersecting;
    });
    visibility.observe(wrap);

    const clock = new THREE.Clock();
    let elapsed = reduced ? STILL_FRAME_SECONDS : 0;
    let frame = 0;

    // Render density follows the machine: if frames run slow, the canvas is drawn at a lower resolution (the scene is
    // soft, so it barely shows) and CSS scales it back up. It only steps down, so it never oscillates.
    let pixelRatio = basePixelRatio;
    let sampleTime = 0;
    let sampleCount = 0;
    const watchFrameTime = (dt: number) => {
      sampleTime += Math.min(dt, 0.25);
      sampleCount += 1;
      if (sampleCount < SAMPLE_FRAMES) return;
      const averageMs = (sampleTime / sampleCount) * 1000;
      sampleTime = 0;
      sampleCount = 0;
      if (averageMs <= SLOW_FRAME_MS || pixelRatio <= MIN_PIXEL_RATIO) return;
      pixelRatio = Math.max(MIN_PIXEL_RATIO, pixelRatio * 0.8);
      renderer.setPixelRatio(pixelRatio);
      shared.uPixelRatio.value = pixelRatio;
      resize();
    };

    // The camera eases toward the pointer, drifts a little on its own, and glides in and up as the hero scrolls away.
    const placeCamera = (dt: number) => {
      const scrolled = Math.min(1, Math.max(0, window.scrollY / Math.max(1, wrap.clientHeight)));
      const sway = Math.sin(elapsed * 0.23) * 0.18;
      const ease = 1 - Math.exp(-dt * 2.5);
      const targetX = CAMERA_HOME.x + pointer.x * PARALLAX_X + sway;
      const targetY = CAMERA_HOME.y - pointer.y * PARALLAX_Y + scrolled * SCROLL_LIFT;
      const targetZ = CAMERA_HOME.z - scrolled * SCROLL_DEPTH;
      camera.position.x += (targetX - camera.position.x) * ease;
      camera.position.y += (targetY - camera.position.y) * ease;
      camera.position.z += (targetZ - camera.position.z) * ease;
      camera.lookAt(0, -0.6, 0);
    };

    const draw = () => {
      const dt = clock.getDelta();
      const state = runRef.current;
      if (state.visible && !state.held && !document.hidden) {
        elapsed += dt;
        setTime(elapsed);
        placeCamera(dt);
        ambient.renderBeams(renderer, camera);
        renderer.render(scene, camera);
        watchFrameTime(dt);
      }
      frame = requestAnimationFrame(draw);
    };
    setTime(elapsed);
    ambient.renderBeams(renderer, camera);
    renderer.render(scene, camera);
    wrap.dataset.ready = "true";
    if (!reduced) frame = requestAnimationFrame(draw);

    teardown = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      observer.disconnect();
      visibility.disconnect();
      disposeScene();
    };
    };

    void init();
    return () => {
      cancelled = true;
      teardown?.();
    };
  }, [reduced]);

  return (
    <>
      <div className="hero-motion" ref={wrapRef} aria-hidden="true">
        <canvas ref={canvasRef} />
      </div>
      {!reduced && (
        <button
          type="button"
          className="btn btn--ghost btn--sm hero-motion-toggle"
          aria-pressed={held}
          onClick={() => setHeld((v) => !v)}
        >
          {held ? "Play motion" : "Pause motion"}
        </button>
      )}
    </>
  );
}
