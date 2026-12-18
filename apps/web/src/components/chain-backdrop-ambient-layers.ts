import * as THREE from "three";

/**
 * Ambient layers behind the hero's block chain: soft angled light beams and a drifting network of generic nodes.
 * Beam behaviour follows the common "beams background" pattern (wide angled bands that drift and breathe); the node
 * network follows the "particle network" pattern (points joined to their nearest neighbours). Both are analytic
 * shaders in the same WebGL scene as the chain, so they add draw calls but no blur filter or second canvas.
 * Colours come from the same --point-* and accent tokens as the chain, passed in as uniforms.
 */

type Uniform<T> = { value: T };

export interface AmbientShared {
  uTime: Uniform<number>;
  /** World x of the confirmation pulse as it sweeps the chain. */
  uPulseX: Uniform<number>;
  /** 0..1 swell while the pulse crosses the head block. */
  uBoost: Uniform<number>;
  uAspect: Uniform<number>;
  /** Per beam: x centre, 1 / width squared, brightness. Filled on the CPU each frame by setBeams. */
  uBeams: Uniform<THREE.Vector3[]>;
  uPixelRatio: Uniform<number>;
  uLo: Uniform<THREE.Vector3>;
  uMid: Uniform<THREE.Vector3>;
  uHi: Uniform<THREE.Vector3>;
  uAccent: Uniform<THREE.Vector3>;
}

export interface AmbientLayers {
  objects: THREE.Object3D[];
  /** Scene holding the beams, drawn into a small off-screen buffer. Compile it with the main scene. */
  beamScene: THREE.Scene;
  /** Draw the beams into their buffer. Call once per frame, before rendering the main scene. */
  renderBeams: (renderer: THREE.WebGLRenderer, camera: THREE.Camera) => void;
  /** Size the beam buffer from the canvas size in CSS pixels. */
  resize: (cssWidth: number, cssHeight: number) => void;
  dispose: () => void;
}

/** The beams are soft bands, so they are drawn at this fraction of the canvas size and scaled up when composited. */
const BEAM_BUFFER_SCALE = 0.4;

const LINK_REACH = 3.7;
const LINKS_PER_NODE = 3;

/** Small deterministic generator so the network looks the same on every load. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BEAM_COUNT = 6;

/** Per-beam constants, so the per-frame update is only sin() and a few multiplies. */
const BEAMS = Array.from({ length: BEAM_COUNT }, (_, i) => ({
  centre: -2.6 + i * 1.02 + Math.sin(i * 12.9898) * 0.2,
  invWidthSq: 1 / (0.1 + 0.06 * ((i * 0.618) % 1)) ** 2,
  speed: 0.11 + 0.05 * i,
  phase: i * 1.7,
}));

export function createBeamUniform(): THREE.Vector3[] {
  return BEAMS.map(() => new THREE.Vector3());
}

/**
 * Beams drift and breathe over time. That maths is the same for every pixel, so it is done here, once per frame,
 * and the fragment shader only has to evaluate one exp() per beam.
 */
export function setBeams(shared: AmbientShared, seconds: number): void {
  BEAMS.forEach((b, i) => {
    const v = shared.uBeams.value[i];
    v.x = b.centre + Math.sin(seconds * b.speed + b.phase) * 0.32;
    v.y = b.invWidthSq;
    v.z = 0.72 + 0.28 * Math.sin(seconds * b.speed * 1.7 + b.phase * 2);
  });
}

const BEAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform float uAspect;
  uniform float uBoost;
  uniform vec3 uMid;
  uniform vec3 uAccent;
  uniform vec3 uBeams[${BEAM_COUNT}];
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0;
    // The beams are rotated bands, so only the rotated x matters.
    float rx = cos(radians(-33.0)) * p.x - sin(radians(-33.0)) * p.y;

    float sum = 0.0;
    for (int i = 0; i < ${BEAM_COUNT}; i++) {
      float x = rx - uBeams[i].x;
      sum += exp(-x * x * uBeams[i].y) * uBeams[i].z;
    }

    // Stronger in the upper frame, so the chain at the bottom keeps its own contrast.
    float vertical = smoothstep(-0.9, 0.5, p.y);
    float strength = sum * vertical * (0.07 + 0.09 * uBoost);
    vec3 col = mix(uMid, uAccent, 0.35 + 0.4 * uBoost);
    gl_FragColor = vec4(col, strength);
  }
`;

/** Shared drift so a link follows the two nodes it joins. */
const NETWORK_COMMON = /* glsl */ `
  uniform float uTime;
  uniform float uPulseX;
  uniform float uPixelRatio;
  attribute float aPhase;
  varying float vLit;
  varying float vDepth;

  vec3 drift(vec3 base, float ph) {
    return base + 0.3 * vec3(
      sin(uTime * 0.21 + ph * 6.283),
      cos(uTime * 0.17 + ph * 4.1),
      sin(uTime * 0.13 + ph * 9.7)
    );
  }
`;

const NETWORK_VERTEX_LINES = /* glsl */ `
  ${NETWORK_COMMON}
  void main() {
    vec3 world = drift(position, aPhase);
    vLit = exp(-pow((world.x - uPulseX) / 2.4, 2.0));
    vDepth = clamp((world.z + 5.5) / 6.5, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
  }
`;

const NETWORK_VERTEX_POINTS = /* glsl */ `
  ${NETWORK_COMMON}
  void main() {
    vec3 world = drift(position, aPhase);
    vLit = exp(-pow((world.x - uPulseX) / 2.4, 2.0));
    vDepth = clamp((world.z + 5.5) / 6.5, 0.0, 1.0);
    vec4 mv = modelViewMatrix * vec4(world, 1.0);
    gl_PointSize = (2.4 + 2.2 * vLit + 1.4 * vDepth) * uPixelRatio * (14.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const NETWORK_FRAGMENT_COMMON = /* glsl */ `
  uniform vec3 uLo;
  uniform vec3 uMid;
  uniform vec3 uHi;
  varying float vLit;
  varying float vDepth;
`;

const NETWORK_FRAGMENT_LINES = /* glsl */ `
  ${NETWORK_FRAGMENT_COMMON}
  void main() {
    vec3 col = mix(mix(uLo, uMid, vDepth), uHi, vLit);
    float alpha = 0.07 + 0.13 * vDepth + 0.5 * vLit;
    gl_FragColor = vec4(col, alpha);
  }
`;

const NETWORK_FRAGMENT_POINTS = /* glsl */ `
  ${NETWORK_FRAGMENT_COMMON}
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    vec3 col = mix(mix(uLo, uMid, vDepth), uHi, vLit);
    float alpha = (0.28 + 0.4 * vDepth + 0.5 * vLit) * smoothstep(0.5, 0.18, d);
    gl_FragColor = vec4(col, alpha);
  }
`;

interface Node {
  x: number;
  y: number;
  z: number;
  phase: number;
}

function buildNodes(count: number): Node[] {
  const rand = seeded(0x5eed);
  const nodes: Node[] = [];
  for (let i = 0; i < count; i += 1) {
    nodes.push({
      x: (rand() * 2 - 1) * 11,
      y: -1.2 + rand() * 6.2,
      z: -5 + rand() * 5.5,
      phase: rand(),
    });
  }
  return nodes;
}

/** Join each node to its nearest few neighbours, once per pair. */
function buildLinks(nodes: Node[]): Array<[number, number]> {
  const seen = new Set<string>();
  const pairs: Array<[number, number]> = [];
  nodes.forEach((a, i) => {
    const near = nodes
      .map((b, j) => ({ j, d: Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.6) }))
      .filter(({ j, d }) => j !== i && d < LINK_REACH)
      .sort((p, q) => p.d - q.d)
      .slice(0, LINKS_PER_NODE);
    for (const { j } of near) {
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push([i, j]);
    }
  });
  return pairs;
}

export function createAmbientLayers(shared: AmbientShared, nodeCount: number): AmbientLayers {
  const nodes = buildNodes(nodeCount);
  const links = buildLinks(nodes);

  // Beams are drawn into a small buffer, then one textured quad lays that over the scene. The bands are blurry, so the
  // low resolution is invisible, and it avoids running the beam shader and blend on every pixel of a large canvas.
  const beamMaterial = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: shared as unknown as Record<string, THREE.IUniform>,
  });
  const beamGeometry = new THREE.PlaneGeometry(2, 2);
  const beamQuad = new THREE.Mesh(beamGeometry, beamMaterial);
  beamQuad.frustumCulled = false;
  const beamScene = new THREE.Scene();
  beamScene.add(beamQuad);

  const beamTarget = new THREE.WebGLRenderTarget(2, 2, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  // The buffer holds colour already multiplied by its alpha, so it is composited as premultiplied.
  const compositeMaterial = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D tBeams;
      varying vec2 vUv;
      void main() { gl_FragColor = texture2D(tBeams, vUv); }
    `,
    uniforms: { tBeams: { value: beamTarget.texture } },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  });
  const beams = new THREE.Mesh(beamGeometry, compositeMaterial);
  beams.renderOrder = -3;
  beams.frustumCulled = false;

  const pointPositions: number[] = [];
  const pointPhase: number[] = [];
  for (const n of nodes) {
    pointPositions.push(n.x, n.y, n.z);
    pointPhase.push(n.phase);
  }
  const pointGeometry = new THREE.BufferGeometry();
  pointGeometry.setAttribute("position", new THREE.Float32BufferAttribute(pointPositions, 3));
  pointGeometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(pointPhase, 1));

  const linePositions: number[] = [];
  const linePhase: number[] = [];
  for (const [i, j] of links) {
    for (const k of [i, j]) {
      linePositions.push(nodes[k].x, nodes[k].y, nodes[k].z);
      linePhase.push(nodes[k].phase);
    }
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
  lineGeometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(linePhase, 1));

  const networkMaterial = (vertexShader: string, fragmentShader: string) =>
    new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      uniforms: shared as unknown as Record<string, THREE.IUniform>,
    });
  const lineMaterial = networkMaterial(NETWORK_VERTEX_LINES, NETWORK_FRAGMENT_LINES);
  const pointMaterial = networkMaterial(NETWORK_VERTEX_POINTS, NETWORK_FRAGMENT_POINTS);

  const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
  const points = new THREE.Points(pointGeometry, pointMaterial);
  lines.renderOrder = -2;
  points.renderOrder = -1;
  lines.frustumCulled = false;
  points.frustumCulled = false;

  return {
    objects: [beams, lines, points],
    beamScene,
    renderBeams: (renderer, camera) => {
      renderer.setRenderTarget(beamTarget);
      renderer.render(beamScene, camera);
      renderer.setRenderTarget(null);
    },
    resize: (cssWidth, cssHeight) => {
      beamTarget.setSize(
        Math.max(2, Math.round(cssWidth * BEAM_BUFFER_SCALE)),
        Math.max(2, Math.round(cssHeight * BEAM_BUFFER_SCALE)),
      );
    },
    dispose: () => {
      beamGeometry.dispose();
      beamMaterial.dispose();
      compositeMaterial.dispose();
      beamTarget.dispose();
      pointGeometry.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
      pointMaterial.dispose();
    },
  };
}
