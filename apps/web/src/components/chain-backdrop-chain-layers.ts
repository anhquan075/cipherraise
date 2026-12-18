import * as THREE from "three";
import type { AmbientShared } from "./chain-backdrop-ambient-layers";

/**
 * Layers that belong to the block chain itself: a floor grid that slides with the chain and a warm halo behind the
 * head block. Both are analytic shaders in the same WebGL scene, driven by the shared time, pulse and colour
 * uniforms, so a still frame (reduced motion) is simply the same scene at a fixed time. The halo carries no
 * amounts: it is a generic mark.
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

/** The same curve in JS, for the one thing that needs its position before the shader runs (the halo). */
function chainAt(shape: ChainShape, t: number): THREE.Vector3 {
  return new THREE.Vector3(
    (t - shape.blocks * 0.5) * shape.spacing,
    -3.5 + Math.sin(t * 0.55) * 0.45,
    Math.cos(t * 0.3) * 1.3 - 1.2,
  );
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

function haloMaterial(uniforms: ChainLayerUniforms, anchor: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...(uniforms as unknown as Record<string, THREE.IUniform>), uAnchor: { value: anchor } },
    vertexShader: /* glsl */ `
      uniform vec3 uAnchor;
      uniform float uBoost;
      uniform float uTime;
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        // A camera-facing quad: the anchor is projected, then the quad is grown in view space.
        float breathe = 1.0 + 0.06 * sin(uTime * 0.9);
        vec4 mv = modelViewMatrix * vec4(uAnchor, 1.0);
        mv.xy += position.xy * (3.2 + 1.6 * uBoost) * breathe;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBoost;
      uniform vec3 uAccent;
      varying vec2 vPos;
      void main() {
        float d = length(vPos);
        float glow = pow(clamp(1.0 - d, 0.0, 1.0), 2.4);
        gl_FragColor = vec4(uAccent, glow * (0.1 + 0.2 * uBoost));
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

  const haloGeometry = new THREE.PlaneGeometry(2, 2);
  const haloMat = haloMaterial(uniforms, chainAt(shape, shape.headStation));
  const halo = new THREE.Mesh(haloGeometry, haloMat);
  halo.renderOrder = -0.5;
  halo.frustumCulled = false;

  return {
    objects: [floor, halo],
    dispose: () => {
      floorGeometry.dispose();
      floorMat.dispose();
      haloGeometry.dispose();
      haloMat.dispose();
    },
  };
}
