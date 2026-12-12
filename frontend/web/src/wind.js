import { PerspectiveCamera, Vector3, Euler } from "three";

// Project a small number of 3D leaves to a transparent canvas. Using Three's
// camera and rotation math keeps the WebGL renderer out of the initial load.
export function createWind(hero) {
  const canvas = hero.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const camera = new PerspectiveCamera(45, 1, 0.1, 50);
  camera.position.z = 8;
  camera.updateMatrixWorld();
  const orientation = new Euler();
  const vertex = new Vector3();
  const leaf = [
    [0, -1, 0],
    [0.44, -0.4, 0.15],
    [0.46, 0.28, 0.06],
    [0, 1, 0],
    [-0.44, 0.28, 0.08],
    [-0.44, -0.4, 0.14],
  ];
  const motes = Array.from({ length: 64 }, () => ({
    x: Math.random(),
    y: Math.random(),
    speed: 0.25 + Math.random() * 0.55,
    size: Math.random() * 1.8,
  }));
  const leaves = Array.from({ length: 14 }, (_, i) => ({
    x: 0.49 + Math.random() * 0.55,
    z: Math.random() * 4 - 2,
    offset: i / 14,
    speed: 0.036 + Math.random() * 0.036,
  }));
  const reduceLoad = matchMedia("(max-width: 740px)");
  let width,
    height,
    t = 0,
    prev = 0,
    raf,
    dx = 0,
    dy = 0,
    tx = 0,
    ty = 0;
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio, 1.35, Math.sqrt(1900000 / (width * height)));
    canvas.width = Math.ceil(width * dpr);
    canvas.height = Math.ceil(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  hero.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX / innerWidth - 0.5;
      ty = e.clientY / innerHeight - 0.5;
    },
    { passive: true },
  );
  hero.addEventListener("pointerleave", () => {
    tx = 0;
    ty = 0;
  });
  function draw(now) {
    raf = requestAnimationFrame(draw);
    const elapsed = now - prev;
    if (elapsed < (reduceLoad.matches ? 32 : 15)) return;
    t += Math.min(elapsed, 52) / 1000;
    prev = now;
    dx += (tx - dx) * 0.058;
    dy += (ty - dy) * 0.058;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#ffdc8c";
    for (const m of motes) {
      const x = m.x * width + 22 * Math.sin(t * m.speed + 5 * m.y) + dx * 42;
      const y = height * ((m.y + 1 - ((t * m.speed * 0.022) % 1)) % 1) + dy * 29;
      ctx.globalAlpha = (0.48 + 0.46 * Math.sin(8 * m.x + t * 2.4)) * (m.x < 0.42 ? 0.38 : 1);
      ctx.beginPath();
      ctx.arc(x, y, m.size + 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const l of leaves) {
      const u = (l.offset + t * l.speed) % 1;
      const X = reduceLoad.matches ? (l.x - 0.49) * 1.85 : l.x;
      const a = t * 1.2 + l.z;
      const z = l.z + Math.cos(a) * 0.4;
      const half = (8 - z) * Math.tan(Math.PI / 8);
      const x = half * camera.aspect * (X * 2 - 1) + Math.sin(a) * 0.32 + dx * 0.24 * z;
      const y = half * (1 - u * 2) + 0.13 * Math.cos(a) + dy * 0.2 * z;
      orientation.set(Math.sin(a) * 1.5, a * 1.8, Math.cos(a + u) * 1.2);
      ctx.beginPath();
      for (const point of leaf) {
        vertex.fromArray(point).multiplyScalar(0.078).applyEuler(orientation);
        vertex.x += x;
        vertex.y += y;
        vertex.z += z;
        vertex.project(camera);
        ctx.lineTo(((vertex.x + 1) * width) / 2, ((1 - vertex.y) * height) / 2);
      }
      ctx.closePath();
      ctx.fillStyle = z > 0 ? "#ffb656" : "#db8d37";
      ctx.globalAlpha = Math.sin(u * Math.PI) * 0.9;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  return {
    setPlaying(start) {
      cancelAnimationFrame(raf);
      if (start) {
        prev = performance.now();
        raf = requestAnimationFrame(draw);
      } else ctx.clearRect(0, 0, width, height);
    },
  };
}
