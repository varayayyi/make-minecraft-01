// Atmosphere: a shader sunrise dome, stars in the void, soft cloud sprites,
// drifting motes and the warm key light. All generated, nothing downloaded.
import { mulberry32 } from './core.js';

const SUN_DIR = new THREE.Vector3(-0.3, 0.16, -0.94).normalize();

function makeCloudTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  const rnd = mulberry32(8128);
  for (let i = 0; i < 46; i++) {
    const x = 34 + rnd() * 188;
    const y = 48 + rnd() * 44;
    const r = 12 + rnd() * 44;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const warm = rnd() > 0.7;
    g.addColorStop(0, warm ? 'rgba(255,226,206,0.5)' : 'rgba(232,242,255,0.42)');
    g.addColorStop(0.55, 'rgba(214,228,246,0.16)');
    g.addColorStop(1, 'rgba(210,224,244,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  return c;
}

function makeDotTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
  return c;
}

function makeSky() {
  const geo = new THREE.SphereGeometry(760, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#0b1030') },
      midColor: { value: new THREE.Color('#3d3a72') },
      horizonColor: { value: new THREE.Color('#e9a179') },
      voidColor: { value: new THREE.Color('#07060f') },
      sunColor: { value: new THREE.Color('#ffd7a8') },
      sunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 topColor, midColor, horizonColor, voidColor, sunColor, sunDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.34, h));
        col = mix(col, topColor, smoothstep(0.18, 0.9, h));
        col = mix(col, voidColor, smoothstep(0.0, -0.55, h));
        // Warm haze pressed against the horizon.
        col = mix(col, vec3(1.02, 0.78, 0.66), exp(-abs(h) * 10.0) * 0.30);
        float s = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * pow(s, 1400.0) * 3.2;
        col += sunColor * pow(s, 42.0) * 0.42;
        col += sunColor * pow(s, 5.0) * 0.10;
        // Subtle banding glow so the sky is not a flat gradient.
        col += midColor * (0.05 * sin(d.x * 7.0 + d.z * 4.0) + 0.05);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function makeStars() {
  const N = 900;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const rnd = mulberry32(4242);
  for (let i = 0; i < N; i++) {
    const u = rnd() * 2 - 1;
    const theta = rnd() * Math.PI * 2;
    const r = 700;
    const s = Math.sqrt(1 - u * u);
    // Bias stars away from the sunrise glare.
    let x = Math.cos(theta) * s, y = u, z = Math.sin(theta) * s;
    if (y < -0.62) y = -y * 0.9;
    pos[i * 3] = x * r; pos[i * 3 + 1] = y * r; pos[i * 3 + 2] = z * r;
    const tint = rnd();
    const b = 0.5 + rnd() * 0.5;
    col[i * 3] = b * (tint > 0.75 ? 1.0 : 0.85);
    col[i * 3 + 1] = b * (tint > 0.75 ? 0.86 : 0.92);
    col[i * 3 + 2] = b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 1.6, sizeAttenuation: false, vertexColors: true,
    transparent: true, opacity: 0.55, depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = -9;
  return pts;
}

function makeClouds(scene) {
  const tex = new THREE.CanvasTexture(makeCloudTexture());
  tex.encoding = THREE.sRGBEncoding;
  const rnd = mulberry32(9001);
  const layers = [];
  for (let i = 0; i < 40; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, depthWrite: false, opacity: 0.18 + rnd() * 0.24,
      color: new THREE.Color().setHSL(0.07 + rnd() * 0.04, 0.25, 0.78 + rnd() * 0.15),
      blending: THREE.NormalBlending,
    });
    const s = new THREE.Sprite(mat);
    const ang = rnd() * Math.PI * 2;
    const dist = 60 + rnd() * 240;
    s.position.set(Math.cos(ang) * dist, 18 + rnd() * 118, Math.sin(ang) * dist - 30);
    const w = 60 + rnd() * 130;
    s.scale.set(w, w * 0.32, 1);
    s.renderOrder = i % 3 === 0 ? 3 : 2;
    scene.add(s);
    layers.push({ s, mat, base: s.position.y, drift: 0.3 + rnd() * 0.8, phase: rnd() * 10 });
  }
  return layers;
}

function makeDust(scene) {
  const N = 220;
  const pos = new Float32Array(N * 3);
  const rnd = mulberry32(777);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (rnd() - 0.5) * 130;
    pos[i * 3 + 1] = 16 + rnd() * 90;
    pos[i * 3 + 2] = -100 + rnd() * 170;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const tex = new THREE.CanvasTexture(makeDotTexture());
  const mat = new THREE.PointsMaterial({
    map: tex, size: 2.0, sizeAttenuation: false, transparent: true, opacity: 0.32,
    depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color('#cfe8ff'),
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  return { pts, mat, phase: 0 };
}

export function createEnvironment(scene, renderer) {
  scene.background = new THREE.Color('#0a0d1e');
  scene.fog = new THREE.FogExp2(new THREE.Color('#a97f78'), 0.0021);

  const sky = makeSky();
  scene.add(sky);
  const stars = makeStars();
  scene.add(stars);

  const sun = new THREE.DirectionalLight(0xffd2a6, 1.35);
  sun.position.copy(SUN_DIR).multiplyScalar(220);
  sun.target.position.set(0, 40, -40);
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0x86a9ff, 0.42);
  rim.position.set(70, 120, 60);
  scene.add(rim);

  const hemi = new THREE.HemisphereLight(0xb7d0ff, 0x3f3348, 0.9);
  scene.add(hemi);

  const glowTex = new THREE.CanvasTexture(makeDotTexture());
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: new THREE.Color('#ffd9ac'), transparent: true,
    opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
  }));
  sunGlow.position.copy(SUN_DIR).multiplyScalar(700);
  sunGlow.scale.set(150, 150, 1);
  sunGlow.renderOrder = -8;
  scene.add(sunGlow);

  const clouds = makeClouds(scene);
  const dust = makeDust(scene);
  const sunWorld = SUN_DIR.clone().multiplyScalar(700);

  return {
    sun, hemi, rim, sky, stars, sunGlow, sunDir: SUN_DIR,
    update(dt, camera, t) {
      sky.position.copy(camera.position);
      stars.position.copy(camera.position);
      stars.rotation.y = t * 0.002;
      sunGlow.position.copy(camera.position).add(sunWorld);
      dust.phase += dt;
      dust.pts.position.x = Math.sin(dust.phase * 0.06) * 3;
      dust.mat.opacity = 0.24 + Math.sin(dust.phase * 0.5) * 0.08;
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.s.position.y = c.base + Math.sin(t * 0.05 + c.phase) * 2.2;
        c.s.position.x += Math.sin(t * 0.01 + c.phase) * 0.006;
      }
    },
  };
}
