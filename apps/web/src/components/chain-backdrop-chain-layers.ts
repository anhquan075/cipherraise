import * as THREE from "three";
import type { AmbientShared } from "./chain-backdrop-ambient-layers";

/**
 * Layers that belong to the block chain itself: a floor grid that slides with the chain. It is an analytic shader in
 * the same WebGL scene, driven by the shared time, pulse and colour uniforms, so a still frame (reduced motion) is
 * simply the same scene at a fixed time. There is no glow disc behind the head block: a round light that swelled with
 * the confirmation pulse read as a bouncing circle, so the head is marked by its own gold edges alone.
 */

export interface ChainShape {
  blocks: number;
  spacing: number;
  /** Chain station (in blocks) where the live head sits. */
  headStation: number;
}

export interface ChainLayerUniforms extends AmbientShared {
  uScroll: { value: number };
  uPulse: { value: number };
}

export interface ChainLayers {
  objects: THREE.Object3D[];
  dispose: () => void;
}

/** GLSL for the path every block and link rides on. Shared so they stay on the same curve. */
export function chainPathGlsl({ blocks, spacing }: ChainShape): string {
  return /* glsl */ `
    const float N = ${blocks.toFixed(1)};
    vec3 chain(float t) {
      return vec3((t - N * 0.5) * ${spacing.toFixed(2)}, -3.5 + sin(t * 0.55) * 0.45, cos(t * 0.3) * 1.3 - 1.2);
    }
  `;
}

const FLOOR_Y = -5.05;

function floorMaterial(shape: ChainShape, uniforms: ChainLayerUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uScroll;
      uniform float uPulseX;
      uniform float uBoost;
      uniform vec3 uMid;
      uniform vec3 uAccent;
      varying vec3 vWorld;
      void main() {
        // The grid cells are one block wide and slide at the chain's own speed, so the floor reads as ground.
        vec2 coord = vec2(vWorld.x + uScroll * ${shape.spacing.toFixed(2)}, vWorld.z) / ${shape.spacing.toFixed(2)};
        vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
        float line = 1.0 - min(min(grid.x, grid.y), 1.0);
        // A platform under the chain: strong at the chain's depth, gone before it reaches the headline.
        float depth = abs(vWorld.z + 1.6);
        float fade = (1.0 - smoothstep(1.5, 8.5, depth)) * (1.0 - smoothstep(6.0, 13.0, abs(vWorld.x)));
        float lit = exp(-pow((vWorld.x - uPulseX) / 2.4, 2.0));
        vec3 col = mix(uMid, uAccent, clamp(lit * 0.85 + uBoost * 0.2, 0.0, 1.0));
        gl_FragColor = vec4(col, line * fade * (0.15 + 0.45 * lit));
      }
    `,
  });
}

export function createChainLayers(shape: ChainShape, uniforms: ChainLayerUniforms): ChainLayers {
  const floorGeometry = new THREE.PlaneGeometry(44, 30);
  floorGeometry.rotateX(-Math.PI / 2);
  const floorMat = floorMaterial(shape, uniforms);
  const floor = new THREE.Mesh(floorGeometry, floorMat);
  floor.position.set(0, FLOOR_Y, -4);
  floor.renderOrder = -2;
  floor.frustumCulled = false;

  return {
    objects: [floor],
    dispose: () => {
      floorGeometry.dispose();
      floorMat.dispose();
    },
  };
}
