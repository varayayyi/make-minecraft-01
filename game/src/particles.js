// Pooled billboard debris. One Points object, no per-burst allocations.
import { mulberry32 } from './core.js';

const MAX = 420;

export class Particles {
  constructor(scene) {
    this.scene = scene;
    this.rnd = mulberry32(31337);
    this.pos = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 3);
    this.base = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.maxLife = new Float32Array(MAX);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.11, vertexColors: true, sizeAttenuation: true, fog: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < MAX; i++) this.pos[i * 3 + 1] = -999;
  }

  burst(x, y, z, palette, count = 20, power = 1, upward = 0) {
    const rnd = this.rnd;
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % MAX;
      const color = palette[Math.floor(rnd() * palette.length)];
      const c = new THREE.Color(color);
      const off = 0.62 + rnd() * 0.4;
      this.pos[i * 3] = x + (rnd() - 0.5) * 0.9;
      this.pos[i * 3 + 1] = y + rnd() * 1.05;
      this.pos[i * 3 + 2] = z + (rnd() - 0.5) * 0.9;
      const a = rnd() * Math.PI * 2;
      const r = (0.4 + rnd() * 1.6) * power;
      this.vel[i * 3] = Math.cos(a) * r;
      this.vel[i * 3 + 1] = (1.4 + rnd() * 3.2) * power + upward;
      this.vel[i * 3 + 2] = Math.sin(a) * r;
      this.base[i * 3] = c.r * off;
      this.base[i * 3 + 1] = c.g * off;
      this.base[i * 3 + 2] = c.b * off;
      this.col[i * 3] = this.base[i * 3];
      this.col[i * 3 + 1] = this.base[i * 3 + 1];
      this.col[i * 3 + 2] = this.base[i * 3 + 2];
      this.maxLife[i] = 0.55 + rnd() * 0.7;
      this.life[i] = this.maxLife[i];
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  pop(x, y, z, color = '#d0e0ff', count = 12) {
    this.burst(x, y, z, [color, '#ffffff'], count, 0.7, 0.4);
  }

  sparkle(x, y, z, color = '#ff8ae6', count = 26) {
    this.burst(x, y, z, [color, '#ffd6f6', '#ffffff'], count, 1.6, 0.6);
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 13 * dt;
      this.vel[i * 3] *= 1 - dt * 1.4;
      this.vel[i * 3 + 2] *= 1 - dt * 1.4;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -999;
    }
    if (any) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }
  }

  seedBurst(x, y, z, palette, count = 24) {
    this.burst(x, y, z, palette, count, 1.1);
  }
}
