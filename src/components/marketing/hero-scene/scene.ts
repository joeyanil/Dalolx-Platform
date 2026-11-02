/**
 * Hero 3D scene — the Dalolx X as four extruded arms that fly in and converge. Loaded ONLY by dynamic import (HeroLogoScene), so
 * three.js never touches the initial bundle, the server render, or any visitor on a lite/none motion tier.
 *
 * Reliability contract (each item is exercised by a real-browser run, see tests/browser/):
 *  - the FrameGovernor judges real frame times (time-based) → drops particles + pixel ratio once, then bails to the static logo;
 *  - `webglcontextlost` → bail; a disposed scene frees geometry, materials, textures, env map, renderer and forces context loss;
 *  - the loop is paused when off-screen or the tab is hidden (HeroLogoScene drives pause/resume; the scene also listens to visibility).
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { gsap } from "@/lib/gsap";
import { BRAND, brandGradientAt } from "@/lib/brand";
import { ARMS, MARK_WORLD_WIDTH } from "@/lib/motion/mark-geometry";
import { FrameGovernor, type MotionQuality } from "@/lib/motion/tier";

export interface SceneOptions {
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  quality: MotionQuality;
  /** Called once, after the first frame has actually been drawn (the cue to crossfade from the static SVG). */
  onFirstFrame: () => void;
  /** The scene cannot continue (too slow / context lost). The owner must dispose() it and keep the static logo. */
  onBail: (reason: "too-slow" | "context-lost" | "error") => void;
}

export interface HeroScene {
  pause(): void;
  resume(): void;
  /** 0..1 — how far the page has scrolled past the hero; spreads the arms apart. */
  setScrollProgress(p: number): void;
  dispose(): void;
  readonly stats: { frames: number; particles: number; pixelRatio: number; degraded: boolean };
}

const DEPTH = 0.9;
const BEVEL_THICKNESS = 0.1;
// The arms are only ~0.1 world units apart at the centre; a bevel that grows OUTWARD by that much would fuse them, so the
// outward growth (bevelSize) is kept small while the bevel still reads as a soft edge via its thickness.
const BEVEL_SIZE = 0.03;
const PARTICLES = { high: 160, medium: 70 } as const;
const HALF = MARK_WORLD_WIDTH / 2;

function colorFor(x: number): THREE.Color {
  const [r, g, b] = brandGradientAt((x + HALF) / MARK_WORLD_WIDTH);
  return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
}

function buildArmGeometry(i: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape(ARMS[i]!.polygon.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: DEPTH,
    bevelEnabled: true,
    bevelThickness: BEVEL_THICKNESS,
    bevelSize: BEVEL_SIZE,
    bevelSegments: 3,
    curveSegments: 1,
  });
  geo.translate(0, 0, -DEPTH / 2); // centre the slab on z = 0
  const pos = geo.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  for (let v = 0; v < pos.count; v++) {
    const c = colorFor(pos.getX(v));
    colors[v * 3] = c.r;
    colors[v * 3 + 1] = c.g;
    colors[v * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.25)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createHeroScene(opts: SceneOptions): HeroScene {
  const { canvas, container, quality } = opts;
  const dprCap = quality === "high" ? 2 : 1.5;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === "high", alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  let pixelRatio = Math.min(window.devicePixelRatio || 1, dprCap);
  renderer.setPixelRatio(pixelRatio);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);

  // Environment: kept LOW (~0.3). Higher values wash the brand gradient out to white.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.3;

  // Lights are in candela under three's physical units, hence the scale factor on the design intensities (cyan 1.6, magenta 1.4, violet 0.5).
  const L = 28;
  const cyan = new THREE.PointLight(BRAND.cyan, 1.6 * L, 0, 2);
  cyan.position.set(-3.2, 2.6, 3.4);
  const magenta = new THREE.PointLight(BRAND.magenta, 1.4 * L, 0, 2);
  magenta.position.set(3.4, -2.4, 3.2);
  const violet = new THREE.PointLight(BRAND.violet, 0.5 * L, 0, 2);
  violet.position.set(0, 0.5, -3);
  scene.add(cyan, magenta, violet);

  const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.05, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.3 });
  const root = new THREE.Group();
  scene.add(root);
  const geometries: THREE.ExtrudeGeometry[] = [];
  const arms: THREE.Mesh[] = ARMS.map((_, i) => {
    const geo = buildArmGeometry(i);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    root.add(mesh);
    return mesh;
  });

  // Additive glow behind the mark.
  const glowTex = buildGlowTexture();
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, color: BRAND.violet, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const glowGeo = new THREE.PlaneGeometry(7.5, 7.5);
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.z = -1.6;
  scene.add(glow);

  // Particles (dropped on degrade).
  let particles: THREE.Points | null = null;
  let particleGeo: THREE.BufferGeometry | null = null;
  let particleMat: THREE.PointsMaterial | null = null;
  const particleCount = PARTICLES[quality];
  {
    const pos = new Float32Array(particleCount * 3);
    const col = new Float32Array(particleCount * 3);
    for (let p = 0; p < particleCount; p++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.2 + Math.random() * 3.2;
      pos[p * 3] = Math.cos(a) * r;
      pos[p * 3 + 1] = Math.sin(a) * r * 0.75;
      pos[p * 3 + 2] = -2 + Math.random() * 3.5;
      const c = colorFor(Math.cos(a) * HALF);
      col[p * 3] = c.r;
      col[p * 3 + 1] = c.g;
      col[p * 3 + 2] = c.b;
    }
    particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    particleGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    particleMat = new THREE.PointsMaterial({ size: 0.045, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
    particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);
  }

  /* ---- intro: arms fly in from outside and converge (GSAP) ---- */
  arms.forEach((m, i) => {
    const o = ARMS[i]!.outward;
    // Start INSIDE the camera's view (|component| ~2.1 < half-height ~2.5): a larger offset flew the arms outside the canvas, where
    // they were hard-clipped by its edge for the first second of the intro.
    m.position.set(o[0] * 3, o[1] * 3, -2.5);
    m.rotation.set(0, (i % 2 ? 1 : -1) * 0.9, (i % 2 ? -1 : 1) * 0.6);
    m.scale.setScalar(0.6);
  });
  const intro = gsap.timeline({ defaults: { ease: "expo.out" } });
  arms.forEach((m, i) => {
    const at = i * 0.09;
    intro.to(m.position, { x: 0, y: 0, z: 0, duration: 1.6 }, at);
    intro.to(m.rotation, { x: 0, y: 0, z: 0, duration: 1.7 }, at);
    intro.to(m.scale, { x: 1, y: 1, z: 1, duration: 1.5 }, at);
  });
  intro.to(glowMat, { opacity: 0.55, duration: 1.8, ease: "power2.out" }, 0.2);
  intro.to(particleMat, { opacity: 0.85, duration: 1.8, ease: "power2.out" }, 0.4);

  /* ---- sizing ---- */
  const fit = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Distance at which the mark (+ spread margin) fits both dimensions, whichever binds.
    const need = MARK_WORLD_WIDTH * 1.55;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dForHeight = need / 2 / t;
    const dForWidth = need / 2 / (t * camera.aspect);
    camera.position.set(0, 0, Math.max(dForHeight, dForWidth));
    camera.updateProjectionMatrix();
  };
  fit();
  const resizeObserver = new ResizeObserver(fit);
  resizeObserver.observe(container);

  /* ---- interaction ---- */
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const onPointer = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    pointer.tx = THREE.MathUtils.clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1);
    pointer.ty = THREE.MathUtils.clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1);
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  let spreadTarget = 0;
  let spread = 0;

  /* ---- loop ---- */
  const governor = new FrameGovernor();
  const stats: { frames: number; particles: number; pixelRatio: number; degraded: boolean } = { frames: 0, particles: particleCount, pixelRatio, degraded: false };
  let raf = 0;
  let running = false;
  let disposed = false;
  let firstFrameSent = false;
  const clock = new THREE.Clock();

  const dropParticles = () => {
    if (!particles) return;
    scene.remove(particles);
    particleGeo?.dispose();
    particleMat?.dispose();
    particles = null;
    particleGeo = null;
    particleMat = null;
    stats.particles = 0;
  };

  const frame = (now: number) => {
    if (disposed || !running) return;
    raf = requestAnimationFrame(frame);
    try {
      const t = clock.getElapsedTime();
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;
      spread += (spreadTarget - spread) * 0.08;
      root.position.y = Math.sin(t * 0.8) * 0.05;
      root.rotation.y = pointer.x * 0.32 + Math.sin(t * 0.35) * 0.06;
      root.rotation.x = pointer.y * 0.2;
      if (spread > 0.001 || arms[0]!.userData.spreadApplied) {
        arms.forEach((m, i) => {
          const o = ARMS[i]!.outward;
          m.userData.spreadApplied = spread > 0.001;
          // The intro owns position until it finishes; afterwards the scroll spread is added on top of home (0,0,0).
          if (!intro.isActive()) m.position.set(o[0] * spread * 1.4, o[1] * spread * 1.4, 0);
        });
      }
      if (particles) particles.rotation.z = t * 0.03;
      glow.scale.setScalar(1 + Math.sin(t * 0.9) * 0.04);
      renderer.render(scene, camera);
      stats.frames += 1;
      if (!firstFrameSent) {
        firstFrameSent = true;
        opts.onFirstFrame();
      }
      const verdict = governor.tick(now);
      if (verdict === "degrade") {
        stats.degraded = true;
        dropParticles();
        pixelRatio = 1;
        stats.pixelRatio = 1;
        renderer.setPixelRatio(1);
        fit();
      } else if (verdict === "bail") {
        opts.onBail("too-slow");
      }
    } catch {
      opts.onBail("error");
    }
  };

  const start = () => {
    if (disposed || running) return;
    running = true;
    governor.resume();
    raf = requestAnimationFrame(frame);
    intro.resume();
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(raf);
    intro.pause();
  };
  const onVisibility = () => (document.hidden ? stop() : start());
  document.addEventListener("visibilitychange", onVisibility);
  const onContextLost = (e: Event) => {
    e.preventDefault();
    opts.onBail("context-lost");
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  start();

  return {
    pause: stop,
    resume: () => {
      if (!document.hidden) start();
    },
    setScrollProgress: (p) => {
      spreadTarget = THREE.MathUtils.clamp(p, 0, 1);
    },
    stats,
    dispose() {
      if (disposed) return;
      disposed = true;
      running = false;
      cancelAnimationFrame(raf);
      intro.kill();
      gsap.killTweensOf([...arms.map((m) => m.position), ...arms.map((m) => m.rotation), ...arms.map((m) => m.scale), glowMat, particleMat].filter(Boolean));
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      resizeObserver.disconnect();
      geometries.forEach((g) => g.dispose());
      material.dispose();
      glowGeo.dispose();
      glowMat.dispose();
      glowTex.dispose();
      dropParticles();
      envTarget.dispose();
      roomEnv.dispose();
      pmrem.dispose();
      scene.environment = null;
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
