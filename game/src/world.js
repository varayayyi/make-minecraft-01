// The voxel world: an earth plateau with a sheer cliff, a floating celestial
// archipelago, and the Zenith Citadel. Sparse block map + per-chunk meshes so
// mining only rebuilds one 32x32 column of the world.
import { fbm2, hash2i, hash3i, mulberry32, clamp, smoothstep } from './core.js';
import { TILES, tileUV } from './textures.js';

export const BLOCK = {
  air: 0, grass: 1, dirt: 2, stone: 3, cobble: 4, log: 5, planks: 6,
  cloud: 7, obsidian: 8, graviton: 9, zenith: 10, leaves: 11,
  voidEdge: 12, trim: 13, cloudDeep: 14,
  lightstone: 15, glass: 16,
};

export const DEFS = {
  [BLOCK.grass]: { name: 'Grass Block', top: TILES.grassTop, side: TILES.grassSide, bottom: TILES.dirt, palette: ['#4f9c3c', '#3f8a34', '#7a5236', '#6d4830'] },
  [BLOCK.dirt]: { name: 'Dirt', all: TILES.dirt, palette: ['#7a5236', '#6d4830', '#8f6442', '#5e3d28'] },
  [BLOCK.stone]: { name: 'Stone', all: TILES.stone, palette: ['#8d9199', '#7d8189', '#6e727a', '#a7abb3'] },
  [BLOCK.cobble]: { name: 'Cobblestone', all: TILES.cobble, palette: ['#9aa0aa', '#7b808a', '#b4b9c2', '#5c6069'] },
  [BLOCK.log]: { name: 'Oak Log', top: TILES.logTop, side: TILES.logSide, bottom: TILES.logTop, palette: ['#774a28', '#8a5c33', '#683f22', '#4e2f18'] },
  [BLOCK.planks]: { name: 'Oak Planks', all: TILES.planks, palette: ['#9c6a3c', '#a87543', '#5f3c20', '#b98a58'] },
  [BLOCK.cloud]: { name: 'Cloudstone', top: TILES.cloud, side: TILES.cloud, bottom: TILES.cloudDeep, palette: ['#dde8f2', '#c2d6e6', '#7fe7ff', '#93a2b8'] },
  [BLOCK.obsidian]: { name: 'Void Obsidian', all: TILES.obsidian, palette: ['#221936', '#191226', '#6a4bb0', '#100b1b'] },
  [BLOCK.graviton]: { name: 'Graviton Ore', all: TILES.graviton, glow: true, palette: ['#ff6ad5', '#ff9ae6', '#c9319f', '#251d38'] },
  [BLOCK.zenith]: { name: 'Zenith Crown Block', all: TILES.zenith, glow: true, palette: ['#e8c273', '#fff0b8', '#b98c3e', '#5d441a'] },
  [BLOCK.leaves]: { name: 'Oak Leaves', all: TILES.leaves, palette: ['#3f7a36', '#356b30', '#5b9a45', '#204a22'] },
  [BLOCK.voidEdge]: { name: 'Voidstone', all: TILES.voidEdge, palette: ['#211832', '#171124', '#6a4bb0', '#0c0814'] },
  [BLOCK.trim]: { name: 'Golden Trim', all: TILES.trim, glow: true, palette: ['#e8c273', '#b98c3e', '#fff0b8', '#5d441a'] },
  [BLOCK.cloudDeep]: { name: 'Deep Cloudstone', all: TILES.cloudDeep, palette: ['#93a2b8', '#7b8aa0', '#c2d6e6', '#5e6b7e'] },
  [BLOCK.lightstone]: { name: 'Glowing Light Stone', all: TILES.lightstone, glow: true, palette: ['#fff0b8', '#ffe39a', '#e8c273', '#8a6a2e'] },
  [BLOCK.glass]: { name: 'Crystal Glass', all: TILES.glass, palette: ['#bfe9f5', '#8fd8ee', '#e8fbff', '#5d8fa3'] },
};

// Hotbar order (1..9).
export const HOTBAR = [BLOCK.grass, BLOCK.dirt, BLOCK.stone, BLOCK.cobble, BLOCK.log, BLOCK.planks, BLOCK.cloud, BLOCK.obsidian, BLOCK.graviton];

// Everything the inventory offers (E). Index order is the grid order.
export const INVENTORY = [
  BLOCK.grass, BLOCK.dirt, BLOCK.cobble, BLOCK.planks, BLOCK.log, BLOCK.cloud,
  BLOCK.obsidian, BLOCK.graviton, BLOCK.zenith, BLOCK.lightstone, BLOCK.glass,
];

export const CITADEL = {
  x: 0, z: -88, islandY: 96, radius: 22,
  bottomY: 92, plazaY: 99, plazaRadius: 19, crownY: 106,
};

// The sky road: one and a half turns of cloud-ruin treads spiralling around the
// deep void between the highland cliff and the Citadel. Every tread sits exactly
// one block above the last, so the whole road walks upward on foot — no gravity
// inversion required.
const SKY_ROAD = { axisX: 0, axisZ: -45, radius: 25, treads: 56, y0: 44, turns: 1.5 };

export function skyTread(i) {
  const a = (Math.PI * 2 * SKY_ROAD.turns * i) / (SKY_ROAD.treads - 1);
  return {
    x: Math.round(SKY_ROAD.axisX + Math.sin(a) * SKY_ROAD.radius),
    z: Math.round(SKY_ROAD.axisZ + Math.cos(a) * SKY_ROAD.radius),
    y: SKY_ROAD.y0 + i,          // block layer; the walkable top is y + 1
  };
}

// Aether drafts: updraft columns that carry a player skyward. The one at the
// foot of the ruins is the way onto the sky road from the highland; it launches
// at +28 blocks per second and eases off at the lip so landings stay clean.
export const AETHER_DRAFTS = [
  { x: 0, z: -14, y0: 20, y1: 46, r: 3 },
];

// Graviton Shards, one on every ninth tread of the sky road, at eye height as
// the player climbs. The last sits two treads below the Citadel threshold.
export const SHARDS = [9, 19, 29, 39, 49].map((i) => {
  const t = skyTread(i);
  return { x: t.x, y: t.y + 2.6, z: t.z };
});

const CHUNK = 32;
const Y_MIN = -10;
const Y_MAX = 122;

export class World {
  constructor(seed = 20261128) {
    this.seed = seed | 0;
    this.blocks = new Map();
    this.chunks = new Map();
    this.group = new THREE.Group();
    this.group.name = 'voxel-world';
    this.materials = null;
    this.bounds = new Map();
  }

  key(x, y, z) {
    return ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  }
  get(x, y, z) {
    if (y < Y_MIN || y > Y_MAX) return 0;
    return this.blocks.get(this.key(x, y, z)) || 0;
  }
  set(x, y, z, id) {
    if (y < Y_MIN || y > Y_MAX) return;
    const k = this.key(x, y, z);
    if (id === 0) this.blocks.delete(k);
    else {
      this.blocks.set(k, id);
      const ck = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK);
      const b = this.bounds.get(ck);
      if (!b) this.bounds.set(ck, { min: y, max: y });
      else { if (y < b.min) b.min = y; if (y > b.max) b.max = y; }
    }
  }
  isSolid(x, y, z) {
    return !!DEFS[this.get(x, y, z)];
  }
  surfaceAt(x, z) {
    for (let y = 110; y >= Y_MIN; y--) if (this.isSolid(x, y, z)) return y + 1;
    return 0;
  }

  generate() {
    this.generateEarth();
    this.generateTrees();
    this.generateRuins();
    this.generateIslands();
    this.generateSkyRoad();
    this.generateCitadel();
  }

  // ---------------- world generation ----------------

  earthHeight(x, z) {
    const n = fbm2(x * 0.031 + 3.7, z * 0.031 - 8.1, this.seed, 4);
    const detail = fbm2(x * 0.12, z * 0.12, this.seed + 91, 2) * 2.2;
    const base = 16 + n * 9 + detail;
    const cliff = smoothstep(-31, -15, z);          // sheer front edge into the void
    const back = 1 - smoothstep(50, 60, z);          // far edge
    const side = 1 - smoothstep(46, 58, Math.abs(x)); // lateral edges
    let h = (1.5 + base * cliff) * Math.min(back, side);
    // Rocky terraces on the cliff face.
    if (cliff > 0.02 && cliff < 0.99) h = Math.round(h / 2.5) * 2.5 + 0.4;
    return Math.round(h);
  }

  generateEarth() {
    for (let x = -60; x <= 60; x++) {
      for (let z = -46; z <= 62; z++) {
        const h = this.earthHeight(x, z);
        if (h <= 0) continue;
        for (let y = 0; y <= h; y++) {
          let id;
          if (y <= 1) id = BLOCK.voidEdge;
          else if (y === h) id = BLOCK.grass;
          else if (y >= h - 3) id = BLOCK.dirt;
          else id = BLOCK.stone;
          this.set(x, y, z, id);
        }
      }
    }
    // Hanging voidstone stalactites under the earth, so the void below the
    // highland has a cathedral ceiling instead of a flat slab.
    const rnd = mulberry32(this.seed + 441);
    for (let i = 0; i < 90; i++) {
      const x = Math.round(-44 + rnd() * 88), z = Math.round(-28 + rnd() * 82);
      if (!this.isSolid(x, 2, z)) continue;
      const len = 1 + Math.floor(rnd() * 5);
      for (let d = 1; d <= len; d++) {
        this.set(x, 1 - d, z, BLOCK.voidEdge);
        if (d === len && rnd() > 0.5) this.set(x + 1, 1 - d, z, BLOCK.voidEdge);
      }
    }
    // A chunky cobble spur near spawn, useful for the mining demo.
    this.addBlob(-3, this.earthHeight(-3, 20), 20, 3.4, 3.0, BLOCK.cobble);
    this.addBlob(14, this.earthHeight(14, 8), 8, 3.0, 2.4, BLOCK.stone);
    this.addBlob(-19, this.earthHeight(-19, 2), 2, 1.9, 1.5, BLOCK.cobble);
    // A few exposed void obsidian veins at the cliff lip.
    for (let i = 0; i < 7; i++) {
      const x = Math.round(-30 + rnd() * 60);
      const z = -16 - Math.floor(rnd() * 8);
      const h = this.earthHeight(x, z);
      if (h < 3) continue;
      this.set(x, h, z, BLOCK.obsidian);
      if (rnd() > 0.5) this.set(x, h - 1, z, BLOCK.obsidian);
    }
  }

  addBlob(cx, cy, cz, rx, ry, id) {
    for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++)
      for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++)
        for (let dz = -Math.ceil(rx); dz <= Math.ceil(rx); dz++) {
          const d = (dx / rx) ** 2 + (dy / ry) ** 2 + (dz / rx) ** 2;
          if (d <= 1) this.set(cx + dx, cy + dy, cz + dz, id);
        }
  }

  generateTrees() {
    const rnd = mulberry32(this.seed + 77);
    const spots = [
      [-34, 38], [-26, 30], [-40, 22], [-31, 10], [-36, -2],
      [30, 42], [38, 30], [26, 26], [40, 14], [33, 2], [24, 12],
      [-16, 44], [12, 46], [-8, 36], [18, 30],
    ];
    for (const [x, z] of spots) {
      const h = this.earthHeight(x, z);
      if (h < 6) continue;
      if (this.isSolid(x, h + 1, z)) continue;
      const trunk = 4 + Math.floor(rnd() * 3);
      for (let i = 1; i <= trunk; i++) this.set(x, h + i, z, BLOCK.log);
      const topY = h + trunk;
      const r = 2.4 + rnd() * 0.8;
      for (let dx = -3; dx <= 3; dx++)
        for (let dz = -3; dz <= 3; dz++)
          for (let dy = -2; dy <= 3; dy++) {
            const d = (dx * dx + dz * dz) / (r * r) + (dy * dy) / 5.2;
            if (d <= 1 && !(dx === 0 && dz === 0 && dy <= -1)) {
              if (!this.isSolid(x + dx, topY + dy, z + dz) && rnd() > 0.12) {
                this.set(x + dx, topY + dy, z + dz, BLOCK.leaves);
              }
            }
          }
    }
  }

  generateRuins() {
    // Broken watchtower footprints along the cliff: cobble stubs and gold trim.
    const ruins = [[-27, -8, 4], [21, -9, 3], [-42, 6, 2], [43, 4, 2]];
    for (const [x, z, hgt] of ruins) {
      const h = this.earthHeight(x, z);
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++)
          for (let i = 1; i <= hgt; i++) {
            const t = Math.abs(dx) === 2 || Math.abs(dz) === 2;
            if (t || i === 1) this.set(x + dx, h + i, z + dz, BLOCK.cobble);
          }
      this.set(x, h + hgt + 1, z, BLOCK.trim);
      this.set(x, h + hgt + 2, z, BLOCK.trim);
    }
  }

  islandBottom(cy, r) { return cy - 3; }

  addIsland(cx, cy, cz, r, opts = {}) {
    const rnd = mulberry32((cx * 73856093) ^ (cz * 19349663) ^ this.seed);
    const bottom = opts.bottom ?? this.islandBottom(cy, r);
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.hypot(dx, dz) / r;
        if (d > 1) continue;
        const edge = Math.pow(d, 8);
        const top = cy + Math.round(2 + 2.2 * Math.sqrt(Math.max(0, 1 - d * d)) + (rnd() - 0.5) * 1.4 - edge * 2);
        let bot = bottom + (d > 0.82 ? Math.round((d - 0.82) * 22) : 0);
        if (d > 0.96) bot = Math.round(bottom + (rnd() - 0.5) * 3);
        for (let y = bot; y <= top; y++) {
          let id = BLOCK.cloud;
          if (y === bot) id = BLOCK.cloudDeep;
          else if (y < bot + 2 && rnd() > 0.72) id = BLOCK.cloudDeep;
          this.set(cx + dx, y, cz + dz, id);
        }
        // Roots hanging into the void.
        if (rnd() > 0.955 && d < 0.75) {
          const drip = 1 + Math.floor(rnd() * 3);
          for (let k = 1; k <= drip; k++) this.set(cx + dx, bot - k, cz + dz, BLOCK.cloud);
        }
      }
    }
    // Hanging vines and roots give each island a living underside.
    for (let i = 0; i < (opts.vines ?? 5); i++) {
      const a = rnd() * Math.PI * 2, rr = r * (0.2 + rnd() * 0.4);
      const x = Math.round(cx + Math.cos(a) * rr), z = Math.round(cz + Math.sin(a) * rr);
      const len = 2 + Math.floor(rnd() * 4);
      for (let k = 1; k <= len; k++) {
        if (rnd() > 0.22) this.set(x, bottom - k, z, BLOCK.leaves);
        if (rnd() > 0.8) this.set(x + 1, bottom - k, z, BLOCK.leaves);
      }
    }
    // Luminous graviton veins and dark obsidian pockets on the underside.
    for (let i = 0; i < (opts.ore ?? 6); i++) {
      const a = rnd() * Math.PI * 2, rr = rnd() * r * 0.7;
      const x = Math.round(cx + Math.cos(a) * rr), z = Math.round(cz + Math.sin(a) * rr);
      const y = bottom;
      this.set(x, y, z, BLOCK.graviton);
      if (rnd() > 0.5) this.set(x + 1, y, z, BLOCK.graviton);
      if (rnd() > 0.6) this.set(x, y - 1, z, BLOCK.graviton);
    }
    for (let i = 0; i < (opts.obsidian ?? 3); i++) {
      const a = rnd() * Math.PI * 2, rr = rnd() * r * 0.55;
      const x = Math.round(cx + Math.cos(a) * rr), z = Math.round(cz + Math.sin(a) * rr);
      this.set(x, bottom, z, BLOCK.obsidian);
      if (rnd() > 0.4) this.set(x, bottom - 1, z, BLOCK.voidEdge);
    }
  }

  generateIslands() {
    this.addIsland(2, 64, 18, 14, { ore: 8, obsidian: 4 });
    this.addIsland(-22, 66, -5, 12, { ore: 6, obsidian: 3 });
    this.addIsland(24, 72, -18, 13, { ore: 7, obsidian: 3 });
    this.addIsland(-36, 70, -50, 10, { ore: 5, obsidian: 2 });
    this.addIsland(30, 84, -57, 11, { ore: 6, obsidian: 3 });
    this.addIsland(-8, 84, -124, 13, { ore: 6, obsidian: 3 });
    this.addIsland(10, 76, -72, 7, { ore: 3, obsidian: 2 });
    this.addIsland(46, 78, -92, 8, { ore: 4, obsidian: 2 });
    // Citadel island, deliberately flat-bottomed so the sky road can finish on
    // a clean shelf.
    this.addIsland(CITADEL.x, CITADEL.islandY, CITADEL.z, CITADEL.radius, { bottom: CITADEL.bottomY, ore: 10, obsidian: 5 });
    // Rune ring under the citadel, glowing in the void beneath the plaza.
    for (let a = 0; a < 28; a++) {
      const ang = (a / 28) * Math.PI * 2;
      const x = Math.round(CITADEL.x + Math.cos(ang) * 4.4);
      const z = Math.round(CITADEL.z + Math.sin(ang) * 4.4);
      this.set(x, CITADEL.bottomY - 1, z, BLOCK.graviton);
    }
  }

  // The floating sky road: ancient cloud-ruin treads spiralling up from the
  // highland lip to the Citadel's south shelf.
  generateSkyRoad() {
    const rnd = mulberry32(this.seed + 6127);
    for (let i = 0; i < SKY_ROAD.treads; i++) {
      const t = skyTread(i);
      const r = 2.3 + (i % 3) * 0.2;
      const rr = Math.ceil(r);
      for (let dx = -rr; dx <= rr; dx++)
        for (let dz = -rr; dz <= rr; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > r) continue;
          const worn = d > r - 1 && (dx + dz + i) % 4 === 0;
          this.set(t.x + dx, t.y, t.z + dz, worn ? BLOCK.trim : BLOCK.cloud);
        }
      // Torn-out rubble hanging under every few treads, so the road reads as
      // broken ruin masonry drifting in the sky rather than a flat ramp.
      if (i % 3 === 0) {
        for (let k = 0; k < 3; k++) {
          const a = rnd() * Math.PI * 2, d = rnd() * r * 0.7;
          const x = Math.round(t.x + Math.cos(a) * d), z = Math.round(t.z + Math.sin(a) * d);
          const len = 1 + Math.floor(rnd() * 3);
          for (let n = 1; n <= len; n++) this.set(x, t.y - n, z, n === len ? BLOCK.cloudDeep : BLOCK.cloud);
        }
      }
      // A graviton ember under the tread marks the route from below.
      if (i % 7 === 3) this.set(t.x, t.y - 1, t.z, BLOCK.graviton);
    }
  }

  generateCitadel() {
    const { x: cx, z: cz, plazaY, plazaRadius, crownY } = CITADEL;

    // Flatten the island's cloud crest into the plaza first, so the deck is one
    // continuous walkable level and the sky road meets it without a lip.
    for (let dx = -plazaRadius; dx <= plazaRadius; dx++)
      for (let dz = -plazaRadius; dz <= plazaRadius; dz++) {
        if (Math.hypot(dx, dz) > plazaRadius) continue;
        for (let y = plazaY + 1; y <= plazaY + 4; y++) this.set(cx + dx, y, cz + dz, 0);
      }

    // Flat plaza deck: the sky road lands on its southern edge at y = 100.
    for (let dx = -plazaRadius; dx <= plazaRadius; dx++)
      for (let dz = -plazaRadius; dz <= plazaRadius; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > plazaRadius) continue;
        this.set(cx + dx, plazaY, cz + dz, d > plazaRadius - 1.4 ? BLOCK.trim : BLOCK.cloud);
      }

    // Dais step: a one-block shelf ringing the deck, so the sky road's last
    // treads meet the plaza in single steps instead of a two-block wall.
    for (let dx = -plazaRadius - 1; dx <= plazaRadius + 1; dx++)
      for (let dz = -plazaRadius - 1; dz <= plazaRadius + 1; dz++) {
        const d = Math.hypot(dx, dz);
        if (d <= plazaRadius || d > plazaRadius + 1) continue;
        this.set(cx + dx, plazaY - 1, cz + dz, BLOCK.trim);
      }

    // Stepped tiers, two blocks apart in height, so the grand stair below only
    // ever has to climb a single block at a time.
    const tiers = [
      { y: 101, r: 13 }, { y: 103, r: 9.5 }, { y: 105, r: 6 },
    ];
    for (const t of tiers) {
      const rr = Math.ceil(t.r);
      for (let dx = -rr; dx <= rr; dx++)
        for (let dz = -rr; dz <= rr; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > t.r) continue;
          this.set(cx + dx, t.y, cz + dz, d > t.r - 0.9 ? BLOCK.trim : BLOCK.cloud);
        }
    }

    // Grand stair: six two-deep cloudstone treads climbing the south face, one
    // block per tread, from the plaza up to the summit level beside the crown.
    for (let s = 0; s < 6; s++) {
      const z0 = cz + 18 - 2 * s;
      for (let dz = 0; dz <= 1; dz++)
        for (let dx = -2; dx <= 2; dx++) {
          const id = Math.abs(dx) === 2 || dz === 1 ? BLOCK.trim : BLOCK.cloud;
          this.set(cx + dx, plazaY + 1 + s, z0 - dz, id);
          this.set(cx + dx, plazaY + s, z0 - dz, id);
        }
    }

    // Crown: a 3x3 golden slab on the summit tier, one step up from the stair.
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        this.set(cx + dx, crownY, cz + dz, BLOCK.zenith);

    // Four ceremonial towers framing the citadel.
    for (const [sx, sz] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) {
      const bx = cx + sx, bz = cz + sz;
      for (let y = plazaY; y < plazaY + 15; y++) {
        for (let dx = 0; dx <= 1; dx++)
          for (let dz = 0; dz <= 1; dz++) {
            const id = y === plazaY + 14 ? BLOCK.trim : y > plazaY + 10 && (dx + dz) % 2 === 0 ? BLOCK.trim : BLOCK.cloud;
            this.set(bx + dx, y, bz + dz, id);
          }
      }
      this.set(bx, plazaY + 15, bz, BLOCK.zenith);
    }
    // A sparse halo of single-block debris around the citadel.
    const rnd = mulberry32(this.seed + 909);
    for (let i = 0; i < 10; i++) {
      const a = rnd() * Math.PI * 2, rr = 30 + rnd() * 20;
      const px = Math.round(cx + Math.cos(a) * rr), pz = Math.round(cz + Math.sin(a) * rr);
      const py = Math.round(CITADEL.islandY - 6 + rnd() * 10);
      this.set(px, py, pz, BLOCK.cloud);
      if (rnd() > 0.6) this.set(px, py - 1, pz, BLOCK.cloudDeep);
    }
  }

  // ---------------- meshing ----------------

  initMaterials() {
    if (this.materials) return;
    const { texture } = window.VOXEL_ATLAS;
    this.materials = {
      solid: new THREE.MeshLambertMaterial({ map: texture, vertexColors: true }),
      glow: new THREE.MeshBasicMaterial({ map: texture, vertexColors: true }),
    };
  }

  build(scene) {
    this.initMaterials();
    for (const key of this.bounds.keys()) {
      const [cx, cz] = key.split(',').map(Number);
      this.buildChunk(cx, cz);
    }
    scene.add(this.group);
  }

  chunkKey(cx, cz) { return cx + ',' + cz; }

  buildChunk(cx, cz) {
    const key = this.chunkKey(cx, cz);
    const old = this.chunks.get(key);
    if (old) {
      if (old.solid) { this.group.remove(old.solid); old.solid.geometry.dispose(); }
      if (old.glow) { this.group.remove(old.glow); old.glow.geometry.dispose(); }
      this.chunks.delete(key);
    }
    const pos = [], uv = [], col = [], idx = [], nor = [];
    const gpos = [], guv = [], gcol = [], gidx = [], gnor = [];
    let vi = 0, gvi = 0;
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const b = this.bounds.get(key);
    const yLo = b ? Math.max(Y_MIN, b.min) : Y_MIN;
    const yHi = b ? Math.min(Y_MAX, b.max) : Y_MAX;
    const brightness = { px: 0.86, nx: 0.7, py: 1.0, ny: 0.52, pz: 0.8, nz: 0.74 };
    const FACES = [
      { n: [1, 0, 0], b: brightness.px, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
      { n: [-1, 0, 0], b: brightness.nx, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
      { n: [0, 1, 0], b: brightness.py, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
      { n: [0, -1, 0], b: 0.7, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
      { n: [0, 0, 1], b: brightness.pz, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
      { n: [0, 0, -1], b: brightness.nz, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
    ];

    for (let x = x0; x < x0 + CHUNK; x++) {
      for (let z = z0; z < z0 + CHUNK; z++) {
        for (let y = yLo; y <= yHi; y++) {
          const id = this.get(x, y, z);
          if (!id) continue;
          const def = DEFS[id];
          if (!def) continue;
          const glow = !!def.glow;
          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const [nx, ny, nz] = face.n;
            if (this.get(x + nx, y + ny, z + nz)) continue;
            const tile = def.all !== undefined ? def.all : (ny === 1 ? def.top : ny === -1 ? def.bottom : def.side);
            const [u0, v0, u1, v1] = tileUV(tile);
            const jitter = 0.94 + hash3i(x, y, z, this.seed) * 0.1;
            const depth = clamp(0.82 + y * 0.0018, 0.82, 1.0);
            const r = face.b * jitter * depth;
            const uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
            const P = glow ? gpos : pos, U = glow ? guv : uv, C = glow ? gcol : col, I = glow ? gidx : idx;
            const N = glow ? gnor : nor;
            const base = glow ? gvi : vi;
            for (let c = 0; c < 4; c++) {
              const [ax, ay, az] = face.corners[c];
              P.push(x + ax, y + ay, z + az);
              U.push(uvs[c][0], uvs[c][1]);
              C.push(r, r, r);
              N.push(nx, ny, nz);
            }
            I.push(base, base + 1, base + 2, base, base + 2, base + 3);
            if (glow) gvi += 4; else vi += 4;
          }
        }
      }
    }

    const makeMesh = (P, U, C, N, I, material, name) => {
      if (!I.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setIndex(I);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, material);
      m.name = name;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      return m;
    };
    const solid = makeMesh(pos, uv, col, nor, idx, this.materials.solid, 'chunk-' + key);
    const glow = makeMesh(gpos, guv, gcol, gnor, gidx, this.materials.glow, 'glow-' + key);
    if (solid) this.group.add(solid);
    if (glow) this.group.add(glow);
    this.chunks.set(key, { solid, glow });
  }

  setBlock(x, y, z, id) { this.edit(x, y, z, id); }
  edit(x, y, z, id) {
    this.set(x, y, z, id);
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const keys = new Set([this.chunkKey(cx, cz)]);
    // Neighbouring chunks can own the face that just became visible.
    if (x % CHUNK === 0) keys.add(this.chunkKey(cx - 1, cz));
    if ((x + 1) % CHUNK === 0) keys.add(this.chunkKey(cx + 1, cz));
    if (z % CHUNK === 0) keys.add(this.chunkKey(cx, cz - 1));
    if ((z + 1) % CHUNK === 0) keys.add(this.chunkKey(cx, cz + 1));
    for (const k of keys) {
      const [a, b] = k.split(',').map(Number);
      if (Math.abs(a) <= 2 && b >= -4 && b <= 2) this.buildChunk(a, b);
    }
  }

  // Amanatides & Woo voxel traversal. Returns the first solid block and the
  // face normal that was crossed.
  raycast(origin, dir, maxDist = 6) {
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const sx = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
    const sy = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
    const sz = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;
    const dx = Math.abs(dir.x) < 1e-8 ? 1e-8 : Math.abs(dir.x);
    const dy = Math.abs(dir.y) < 1e-8 ? 1e-8 : Math.abs(dir.y);
    const dz = Math.abs(dir.z) < 1e-8 ? 1e-8 : Math.abs(dir.z);
    let tx = sx === 0 ? Infinity : (sx > 0 ? x + 1 - origin.x : origin.x - x) / dx;
    let ty = sy === 0 ? Infinity : (sy > 0 ? y + 1 - origin.y : origin.y - y) / dy;
    let tz = sz === 0 ? Infinity : (sz > 0 ? z + 1 - origin.z : origin.z - z) / dz;
    const ddx = sx === 0 ? Infinity : 1 / dx, ddy = sy === 0 ? Infinity : 1 / dy, ddz = sz === 0 ? Infinity : 1 / dz;
    let nx = 0, ny = 0, nz = 0, t = 0;
    for (let guard = 0; guard < 256; guard++) {
      const id = this.get(x, y, z);
      if (id && DEFS[id]) return { x, y, z, id, nx, ny, nz, dist: t };
      if (tx < ty && tx < tz) {
        x += sx; t = tx; tx += ddx; nx = -sx; ny = 0; nz = 0;
      } else if (ty < tz) {
        y += sy; t = ty; ty += ddy; nx = 0; ny = -sy; nz = 0;
      } else {
        z += sz; t = tz; tz += ddz; nx = 0; ny = 0; nz = -sz;
      }
      if (t > maxDist) break;
    }
    return null;
  }
}

export function createWorld(seed) {
  const w = new World(seed);
  w.generate();
  return w;
}
