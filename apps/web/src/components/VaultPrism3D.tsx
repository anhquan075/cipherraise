import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Maximize2, X } from "lucide-react";

export type VaultStage = "idle" | "encrypting" | "sealed" | "revealed" | "launched";

interface VaultPrism3DProps {
  stage?: VaultStage;
  caption?: string;
}

const STAGE_PARAMS: Record<
  VaultStage,
  { coreColor: number; edgeColor: number; spin: number; coreScale: number; emissive: number }
> = {
  idle: { coreColor: 0x7bc5ff, edgeColor: 0x4b77a8, spin: 0.24, coreScale: 1.0, emissive: 0.35 },
  encrypting: { coreColor: 0x8de0ff, edgeColor: 0x82cfff, spin: 0.85, coreScale: 0.86, emissive: 0.85 },
  sealed: { coreColor: 0x5ba3df, edgeColor: 0x75bfff, spin: 0.14, coreScale: 0.72, emissive: 0.6 },
  revealed: { coreColor: 0xb7e4ff, edgeColor: 0x8de0ff, spin: 0.38, coreScale: 1.15, emissive: 0.9 },
  launched: { coreColor: 0x62e5b8, edgeColor: 0x8de0ff, spin: 0.48, coreScale: 1.24, emissive: 0.75 },
};

function buildPrismRig() {
  const root = new THREE.Group();

  const outerGeo = new THREE.IcosahedronGeometry(1.18, 0);
  const outerMat = new THREE.MeshStandardMaterial({
    color: 0x16223c,
    metalness: 0.68,
    roughness: 0.28,
    flatShading: true,
    transparent: true,
    opacity: 0.86,
  });
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  root.add(outerMesh);

  const edgeGeo = new THREE.EdgesGeometry(outerGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x4b77a8, transparent: true, opacity: 0.9 });
  const edges = new THREE.LineSegments(edgeGeo, edgeMat);
  edges.scale.setScalar(1.004);
  root.add(edges);

  const coreGeo = new THREE.OctahedronGeometry(0.56, 0);
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x7bc5ff,
    emissive: 0x2f7ec4,
    emissiveIntensity: 0.45,
    metalness: 0.4,
    roughness: 0.18,
    flatShading: true,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  root.add(coreMesh);

  const ringGeo = new THREE.TorusGeometry(1.52, 0.014, 12, 64);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x5d8fc4,
    metalness: 0.7,
    roughness: 0.3,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = Math.PI * 0.38;
  ringMesh.rotation.y = Math.PI * 0.12;
  root.add(ringMesh);

  return {
    root,
    outerMesh,
    edges,
    coreMesh,
    ringMesh,
    outerMat,
    edgeMat,
    coreMat,
    ringMat,
    dispose: () => {
      outerGeo.dispose();
      outerMat.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}

export function VaultPrism3D({ stage = "idle", caption }: VaultPrism3DProps) {
  const benchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inspectCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const openerBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const stageRef = useRef<VaultStage>(stage);
  stageRef.current = stage;

  const [inspectOpen, setInspectOpen] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const inspectOpenRef = useRef(false);
  inspectOpenRef.current = inspectOpen;

  // Bench canvas scene (hover lean + live FHE stage morph)
  useEffect(() => {
    const canvas = benchCanvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    const baseCamDist = 5.4;
    const restElev = 0.24;
    camera.position.set(0, Math.sin(restElev) * baseCamDist, Math.cos(restElev) * baseCamDist);
    camera.lookAt(0, 0, 0);

    const rig = buildPrismRig();
    scene.add(rig.root);

    scene.add(new THREE.AmbientLight(0xd9ecff, 0.45));
    const key = new THREE.DirectionalLight(0xf3f8ff, 2.2);
    key.position.set(3.4, 4.4, 4.8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x8de0ff, 1.15);
    rim.position.set(-4.2, 1.0, -3.0);
    scene.add(rim);

    const shadowPlaneGeo = new THREE.PlaneGeometry(5, 5);
    const shadowPlaneMat = new THREE.ShadowMaterial({ opacity: 0.22 });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.position.y = -1.68;
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(99, 99);
    let hoverGain = 0;
    let targetAz = 0;
    let targetEl = 0;
    let curAz = 0;
    let curEl = 0;
    let downX = 0;
    let downY = 0;
    let downTime = 0;
    let isPointerDown = false;
    let currentDpr = Math.min(window.devicePixelRatio || 1, 2);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let prevTs = performance.now();
    let curScale = 1;
    let curSpin = 0.24;

    const resize = () => {
      const w = Math.max(1, canvas.clientWidth);
      const h = Math.max(1, canvas.clientHeight);
      currentDpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(currentDpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (reduceMotion) renderer.render(scene, camera);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const updatePointer = (ev: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
      if (!isPointerDown && !inspectOpenRef.current) {
        const dx = (ev.clientX - (rect.left + rect.width * 0.5)) / (0.25 * rect.width);
        const dy = (ev.clientY - (rect.top + rect.height * 0.5)) / (0.25 * rect.height);
        targetAz = Math.max(-1, Math.min(1, dx)) * 0.3;
        targetEl = Math.max(-1, Math.min(1, -dy)) * 0.09;
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      isPointerDown = true;
      downX = ev.clientX;
      downY = ev.clientY;
      downTime = performance.now();
      updatePointer(ev);
    };

    const onPointerUp = (ev: PointerEvent) => {
      isPointerDown = false;
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      const elapsed = performance.now() - downTime;
      if (dist < 6 && elapsed < 600) {
        raycaster.setFromCamera(pointerNdc, camera);
        if (raycaster.intersectObject(rig.outerMesh, false).length > 0) {
          setInspectOpen(true);
        }
      }
    };

    const onPointerLeave = () => {
      isPointerDown = false;
      pointerNdc.set(99, 99);
      targetAz = 0;
      targetEl = 0;
    };

    canvas.addEventListener("pointermove", updatePointer);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
      } else if (!reduceMotion) {
        prevTs = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const targetCoreColor = new THREE.Color();
    const targetEdgeColor = new THREE.Color();

    const loop = (now: number) => {
      if (document.hidden) return;
      const dt = Math.min((now - prevTs) / 1000, 1 / 30);
      prevTs = now;

      const params = STAGE_PARAMS[stageRef.current];
      targetCoreColor.setHex(params.coreColor);
      targetEdgeColor.setHex(params.edgeColor);
      rig.coreMat.color.lerp(targetCoreColor, 1 - Math.exp(-5 * dt));
      rig.edgeMat.color.lerp(targetEdgeColor, 1 - Math.exp(-5 * dt));
      curScale += (params.coreScale - curScale) * (1 - Math.exp(-5 * dt));
      curSpin += (params.spin - curSpin) * (1 - Math.exp(-4 * dt));
      rig.coreMat.emissiveIntensity += (params.emissive - rig.coreMat.emissiveIntensity) * (1 - Math.exp(-4 * dt));

      rig.coreMesh.scale.setScalar(curScale);

      if (!reduceMotion && !inspectOpenRef.current) {
        rig.outerMesh.rotation.y += curSpin * dt;
        rig.edges.rotation.copy(rig.outerMesh.rotation);
        rig.coreMesh.rotation.y -= curSpin * 1.45 * dt;
        rig.coreMesh.rotation.x = Math.sin(now * 0.0007) * 0.25;
        rig.ringMesh.rotation.z += curSpin * 0.35 * dt;
        rig.root.position.y = Math.sin(now * 0.0012) * 0.06;

        raycaster.setFromCamera(pointerNdc, camera);
        const hitting = raycaster.intersectObject(rig.outerMesh, false).length > 0 && !isPointerDown;
        const gainTarget = hitting ? 1 : 0;
        hoverGain += (gainTarget - hoverGain) * (1 - Math.exp(-dt / 0.3));

        const leanStep = 1 - Math.exp(-4.5 * dt);
        curAz += (targetAz * hoverGain - curAz) * leanStep;
        curEl += (targetEl * hoverGain - curEl) * leanStep;

        const el = restElev + curEl;
        camera.position.set(
          Math.sin(curAz) * Math.cos(el) * baseCamDist,
          Math.sin(el) * baseCamDist,
          Math.cos(curAz) * Math.cos(el) * baseCamDist
        );
        camera.lookAt(0, 0, 0);
      }

      renderer.render(scene, camera);
      if (!reduceMotion) {
        rafId = requestAnimationFrame(loop);
      }
    };

    if (reduceMotion) {
      renderer.render(scene, camera);
    } else {
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener("pointermove", updatePointer);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      rig.dispose();
      renderer.dispose();
    };
  }, []);

  // Fullscreen inspect overlay WebGL loop + keyboard + drag/wheel physics
  useEffect(() => {
    if (!inspectOpen) return;

    setLiveStatus("Inspecting CipherRaise 3D vault prism. Drag or use arrow keys to turn.");
    setTimeout(() => closeBtnRef.current?.focus(), 0);

    const canvas = inspectCanvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      return;
    }

    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    let zoom = 1;
    let yaw = 0.45;
    let pitch = 0.35;
    let velYaw = 0;
    let velPitch = 0;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const rig = buildPrismRig();
    const params = STAGE_PARAMS[stageRef.current];
    rig.coreMat.color.setHex(params.coreColor);
    rig.edgeMat.color.setHex(params.edgeColor);
    rig.coreMesh.scale.setScalar(params.coreScale);
    scene.add(rig.root);

    scene.add(new THREE.AmbientLight(0xd9ecff, 0.55));
    const key = new THREE.DirectionalLight(0xf3f8ff, 2.4);
    key.position.set(3, 4, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8de0ff, 1.4);
    rim.position.set(-4, -1, -3);
    scene.add(rim);

    const resize = () => {
      const w = Math.max(1, canvas.clientWidth);
      const h = Math.max(1, canvas.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const onDown = (ev: PointerEvent) => {
      dragging = true;
      lastX = ev.clientX;
      lastY = ev.clientY;
      canvas.setPointerCapture(ev.pointerId);
    };
    const onMove = (ev: PointerEvent) => {
      if (!dragging) return;
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      velYaw = dx * 0.0085;
      velPitch = dy * 0.0065;
      yaw += velYaw;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + velPitch));
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      zoom = Math.max(0.7, Math.min(1.45, zoom * Math.exp(-ev.deltaY * 0.0012)));
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        setInspectOpen(false);
        return;
      }
      if (ev.key === "ArrowLeft") yaw -= 0.14;
      if (ev.key === "ArrowRight") yaw += 0.14;
      if (ev.key === "ArrowUp") pitch = Math.max(-1.2, pitch - 0.14);
      if (ev.key === "ArrowDown") pitch = Math.min(1.2, pitch + 0.14);
      if (ev.key === "+" || ev.key === "=") zoom = Math.min(1.45, zoom * 1.15);
      if (ev.key === "-") zoom = Math.max(0.7, zoom / 1.15);
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);

    let rafId = 0;
    let prevTs = performance.now();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const loop = (now: number) => {
      const dt = Math.min((now - prevTs) / 1000, 1 / 30);
      prevTs = now;
      if (!dragging && !reduceMotion) {
        yaw += velYaw;
        pitch = Math.max(-1.2, Math.min(1.2, pitch + velPitch));
        const damp = Math.exp(-2.4 * dt);
        velYaw *= damp;
        velPitch *= damp;
      }
      rig.root.rotation.set(pitch, yaw, 0);
      rig.coreMesh.rotation.y += 0.35 * dt;
      const dist = 4.6 / zoom;
      camera.position.set(0, 0, dist);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      rig.dispose();
      renderer.dispose();
      setLiveStatus("Vault prism returned to bench.");
      setTimeout(() => openerBtnRef.current?.focus(), 0);
    };
  }, [inspectOpen]);

  const stageLabel: Record<VaultStage, string> = {
    idle: "Cipher prism armed (Zama euint64)",
    encrypting: "Browser ZK proof + euint64 sealing",
    sealed: "Amount sealed in ciphertext storage",
    revealed: "Aggregate total decrypted; pool ready",
    launched: "Flap Pool Launch + cTOKEN wrapper live",
  };

  return (
    <>
      <div className="vault-stage-shell" aria-label="Interactive 3D Zama FHE cryptographic vault prism">
        {webglFailed ? (
          <svg
            viewBox="0 0 360 270"
            className="vault-canvas"
            role="img"
            aria-label="Geometric FHE cipher prism schematic"
          >
            <polygon points="180,32 280,104 242,218 118,218 80,104" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <polygon points="180,68 232,126 180,188 128,126" fill="none" stroke="var(--color-accent)" strokeWidth="2" />
            <line x1="180" y1="32" x2="180" y2="188" stroke="var(--color-rule-2)" strokeWidth="1" />
          </svg>
        ) : (
          <canvas ref={benchCanvasRef} className="vault-canvas" />
        )}

        <div className="vault-hud-bottom">
          <span className="label-txt">{caption ?? stageLabel[stage]}</span>
          <button
            ref={openerBtnRef}
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => setInspectOpen(true)}
            aria-label="Inspect 3D vault prism"
          >
            <Maximize2 size={14} aria-hidden="true" />
            <span>Inspect vault</span>
          </button>
        </div>
      </div>

      <div role="status" className="visually-hidden">
        {liveStatus}
      </div>

      {inspectOpen && (
        <div
          className="vault-inspect-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="3D vault prism inspector"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectOpen(false);
          }}
        >
          <div className="row-between container">
            <span className="label-txt">Drag to rotate, scroll or +/- to zoom, Esc to close</span>
            <button
              ref={closeBtnRef}
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setInspectOpen(false)}
            >
              <X size={14} aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
          <div className="vault-inspect-canvas-wrap">
            <canvas ref={inspectCanvasRef} className="vault-inspect-canvas" />
          </div>
          <div className="container">
            <span className="meta-txt">{stageLabel[stage]}</span>
          </div>
        </div>
      )}
    </>
  );
}
