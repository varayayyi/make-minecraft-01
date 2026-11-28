// Every texel in the game is painted here, at runtime, with canvas + a seeded
// RNG. No image files, no network, no filters -- just 16x16 pixel art.
import { mulberry32 } from './core.js';

const TILE = 16, COLS = 5, ROWS = 4, ATLAS = TILE * COLS;

export const TILES = {
  grassTop: 0, grassSide: 1, dirt: 2, stone: 3,
  cobble: 4, logSide: 5, logTop: 6, planks: 7,
  cloud: 8, obsidian: 9, graviton: 10, zenith: 11,
  leaves: 12, cloudDeep: 13, trim: 14, voidEdge: 15,
  lightstone: 16, glass: 17,
};

let atlasCanvas = null;
let atlasTexture = null;

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function shade(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function mix(hexA, hexB, t) {
  const a = hexToRgb(hexA), b = hexToRgb(hexB);
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}

// A tile painter: gives the artist a 16x16 pixel put() and a seeded random.
function paintTile(ctx, index, seed, fn) {
  const ox = (index % COLS) * TILE, oy = Math.floor(index / COLS) * TILE;
  const rnd = mulberry32(seed);
  const put = (x, y, color) => {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    ctx.fillStyle = color;
    ctx.fillRect(ox + x, oy + y, 1, 1);
  };
  fn(put, rnd);
}

function speckle(put, rnd, base, amount, count) {
  for (let i = 0; i < count; i++) {
    put(Math.floor(rnd() * TILE), Math.floor(rnd() * TILE), shade(base, (rnd() - 0.5) * amount));
  }
}

function paintGrassTop(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    const base = n > 0.82 ? '#6fb74a' : n > 0.5 ? '#4f9c3c' : n > 0.18 ? '#3f8a34' : '#347629';
    put(x, y, base);
  }
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(rnd() * 16), y = Math.floor(rnd() * 16);
    put(x, y, rnd() > 0.5 ? '#82c95b' : '#2c6722');
    if (rnd() > 0.6) put(x, y - 1, '#7cc154');
  }
}

function paintDirt(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.84 ? '#8f6442' : n > 0.5 ? '#7a5236' : n > 0.2 ? '#6d4830' : '#5e3d28');
  }
  speckle(put, rnd, '#9b7a58', 26, 20);
  for (let i = 0; i < 5; i++) {
    const x = Math.floor(rnd() * 15), y = Math.floor(rnd() * 15);
    put(x, y, '#9aa0a6'); put(x + 1, y, '#7f858c'); put(x, y + 1, '#6d7278');
  }
}

function paintGrassSide(put, rnd, dirtOnly = false) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.84 ? '#8f6442' : n > 0.5 ? '#7a5236' : n > 0.2 ? '#6d4830' : '#5e3d28');
  }
  if (dirtOnly) return;
  const edge = [];
  for (let x = 0; x < TILE; x++) edge[x] = 3 + (rnd() > 0.55 ? 1 : 0) + (rnd() > 0.82 ? 1 : 0);
  for (let x = 0; x < TILE; x++) {
    for (let y = 0; y < edge[x]; y++) {
      const n = rnd();
      put(x, y, n > 0.78 ? '#6fb74a' : n > 0.4 ? '#4f9c3c' : '#3f8a34');
    }
    put(x, edge[x], '#2f6b26');
    if (rnd() > 0.7) put(x, edge[x] + 1, '#26571f');
  }
  for (let i = 0; i < 12; i++) put(Math.floor(rnd() * 16), 5 + Math.floor(rnd() * 9), '#8d6240');
}

function paintStone(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.86 ? '#a7abb3' : n > 0.55 ? '#8d9199' : n > 0.22 ? '#7d8189' : '#6e727a');
  }
  // A couple of hairline fissures.
  const crack = (sx, sy, len, dirX, dirY) => {
    let x = sx, y = sy;
    for (let i = 0; i < len; i++) {
      put(x, y, '#5d6168');
      if (rnd() > 0.55) put(x + 1, y, '#676b72');
      x += dirX + (rnd() > 0.7 ? (rnd() > 0.5 ? 1 : -1) : 0);
      y += dirY;
      if (y > 15 || y < 0 || x > 15 || x < 0) break;
    }
  };
  crack(3, 2, 8, 0, 1);
  crack(11, 6, 7, -1, 1);
  crack(6, 11, 5, 1, 0);
  for (let i = 0; i < 14; i++) put(Math.floor(rnd() * 16), Math.floor(rnd() * 16), shade('#8d9199', -18 + rnd() * 36));
}

function paintCobble(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) put(x, y, '#4a4e57');
  const stones = [
    [1, 1, 6, 5], [8, 1, 7, 4], [1, 7, 4, 4], [6, 6, 4, 5], [11, 6, 4, 4], [1, 12, 7, 3], [9, 11, 6, 4],
  ];
  for (const [sx, sy, w, h] of stones) {
    const tone = 0.35 + rnd() * 0.5;
    const top = mix('#6d727b', '#b4b9c2', tone);
    const body = mix('#7a7f88', '#a3a8b1', tone);
    const low = mix('#5c6069', '#8b9099', tone);
    for (let y = sy; y < sy + h; y++) for (let x = sx; x < sx + w; x++) {
      let c = body;
      if (y === sy) c = top;
      if (y === sy + h - 1) c = low;
      if (rnd() > 0.9) c = shade('#9aa0a9', (rnd() - 0.5) * 24);
      put(x, y, c);
    }
    put(sx + 1, sy + 1, '#c2c7ce');
    put(sx + 2, sy + 1, shade('#c2c7ce', -22));
  }
}

function paintLogSide(put, rnd) {
  for (let x = 0; x < TILE; x++) {
    const col = rnd();
    const base = col > 0.72 ? '#8a5c33' : col > 0.4 ? '#774a28' : '#683f22';
    for (let y = 0; y < TILE; y++) {
      let c = base;
      if (rnd() > 0.84) c = shade(base, rnd() > 0.5 ? 18 : -18);
      if (x % 5 === 2 && rnd() > 0.35) c = '#4e2f18';
      put(x, y, c);
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = 2 + Math.floor(rnd() * 12), y = 2 + Math.floor(rnd() * 12);
    put(x, y, '#3f2714'); put(x + 1, y, '#3f2714'); put(x, y + 1, '#57351b');
  }
}

function paintLogTop(put, rnd) {
  const cx = 7.5, cy = 7.5;
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
    let c = '#7a4c29';
    if (d > 6.8) c = '#4f3018';
    else if (Math.round(d) % 2 === 0) c = '#8f5b32';
    else c = '#7d4d29';
    if (rnd() > 0.88) c = shade(c, 14);
    put(x, y, c);
  }
  put(7, 7, '#4c2e17'); put(8, 8, '#4c2e17'); put(7, 8, '#5b371b');
}

function paintPlanks(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const board = Math.floor(y / 4);
    const base = ['#9c6a3c', '#a87543', '#936237', '#9f6e3f'][board % 4];
    let c = base;
    if (y % 4 === 3) c = '#5f3c20';
    else if (rnd() > 0.86) c = shade(base, -16);
    else if (rnd() > 0.94) c = shade(base, 16);
    put(x, y, c);
  }
  // Board seams and nails.
  for (let b = 0; b < 4; b++) {
    const seamX = (b % 2 === 0) ? 11 : 4;
    for (let y = b * 4; y < b * 4 + 3; y++) put(seamX, y, '#6a4526');
    put(seamX - 2, b * 4 + 1, '#4d3019');
    put(seamX + 1, b * 4 + 1, '#b98a58');
  }
  for (let i = 0; i < 10; i++) {
    const y = Math.floor(rnd() * 16), x = Math.floor(rnd() * 10);
    put(x, y, shade('#a87543', -22));
    put(x + 1, y, shade('#a87543', -10));
  }
}

function paintCloud(put, rnd, deep = false) {
  const base = deep ? '#c2d2e4' : '#e6eef7';
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.9 ? shade(base, 12) : n > 0.62 ? base : n > 0.3 ? shade(base, -10) : shade(base, -20));
  }
  // Marble swirls.
  for (let i = 0; i < 3; i++) {
    let x = Math.floor(rnd() * 16), y = Math.floor(rnd() * 16);
    for (let s = 0; s < 18; s++) {
      put(x, y, deep ? '#a6b8ce' : '#c2d6e6');
      x += rnd() > 0.5 ? 1 : -1; y += rnd() > 0.72 ? 1 : 0;
      if (x < 0 || x > 15 || y < 0 || y > 15) break;
    }
  }
  if (!deep) {
    // Luminous cyan veins, concentrated in a few cracks.
    for (let i = 0; i < 3; i++) {
      let x = 2 + Math.floor(rnd() * 11), y = 2 + Math.floor(rnd() * 11);
      for (let s = 0; s < 8; s++) {
        put(x, y, s % 3 === 0 ? '#bdf6ff' : '#7fe7ff');
        x += rnd() > 0.5 ? 1 : -1; y += rnd() > 0.5 ? 1 : 0;
        if (x < 0 || x > 15 || y < 0 || y > 15) break;
      }
    }
    for (let i = 0; i < 8; i++) put(Math.floor(rnd() * 16), Math.floor(rnd() * 16), '#ffffff');
  }
}

function paintObsidian(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.88 ? '#33254f' : n > 0.55 ? '#221936' : n > 0.2 ? '#191226' : '#100b1b');
  }
  // Facets with faint crystalline edges.
  for (let i = 0; i < 5; i++) {
    let x = Math.floor(rnd() * 16), y = Math.floor(rnd() * 16);
    const dx = rnd() > 0.5 ? 1 : -1;
    for (let s = 0; s < 5; s++) {
      put(x, y, '#6a4bb0');
      if (rnd() > 0.7) put(x, y - 1, '#8d6bdb');
      x += dx; y += rnd() > 0.6 ? 1 : 0;
      if (x < 0 || x > 15 || y > 15) break;
    }
  }
  for (let i = 0; i < 10; i++) put(Math.floor(rnd() * 16), Math.floor(rnd() * 16), '#3b2a5c');
}

function paintGraviton(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.85 ? '#33294a' : n > 0.5 ? '#251d38' : n > 0.2 ? '#1b152a' : '#120e1e');
  }
  // Three crystal clusters with a hot core and pale tips.
  const clusters = [[3, 4, 5], [10, 3, 6], [7, 10, 7], [12, 11, 4]];
  for (const [cx, cy, len] of clusters) {
    let x = cx, y = cy;
    for (let i = 0; i < len; i++) {
      put(x, y, '#ff6ad5');
      put(x + 1, y, '#c9319f');
      put(x, y - 1, '#ff9ae6');
      if (rnd() > 0.55) put(x + 1, y - 1, '#ffd6f5');
      x += rnd() > 0.6 ? 1 : 0;
      y -= 1;
      if (y < 0 || x > 15) break;
    }
    put(cx, cy + 1, '#ffc2f4');
  }
  for (let i = 0; i < 6; i++) put(Math.floor(rnd() * 16), Math.floor(rnd() * 16), '#5c2a63');
}

function paintZenith(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.9 ? '#f0cf82' : n > 0.6 ? '#c9a04e' : n > 0.25 ? '#b58a3c' : '#96702c');
  }
  // Dark inlay border.
  for (let i = 0; i < 16; i++) { put(i, 0, '#5d441a'); put(i, 15, '#5d441a'); put(0, i, '#5d441a'); put(15, i, '#5d441a'); }
  // Sun disc with rays.
  const cx = 7.5, cy = 7.5;
  for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d < 3.1) put(x, y, d < 1.6 ? '#fff3c4' : '#ffe39a');
    else if (d < 4.1) put(x, y, '#7a5a1e');
    else if (Math.abs(Math.sin(Math.atan2(y - cy, x - cx) * 4)) > 0.86) put(x, y, '#e8c273');
  }
  put(2, 2, '#fff0b8'); put(13, 2, '#fff0b8'); put(2, 13, '#fff0b8'); put(13, 13, '#fff0b8');
  for (let i = 0; i < 12; i++) put(2 + Math.floor(rnd() * 12), 2 + Math.floor(rnd() * 12), shade('#e8c273', (rnd() - 0.5) * 30));
}

function paintLeaves(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.9 ? '#2c5c2e' : n > 0.66 ? '#3f7a36' : n > 0.4 ? '#356b30' : n > 0.18 ? '#2b5a29' : '#204a22');
  }
  for (let i = 0; i < 22; i++) put(Math.floor(rnd() * 16), Math.floor(rnd() * 16), rnd() > 0.5 ? '#5b9a45' : '#163a19');
  for (let i = 0; i < 4; i++) put(Math.floor(rnd() * 16), Math.floor(rnd() * 16), '#0d2410');
}

function paintTrim(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    let c = y < 2 || y > 13 ? '#5d441a' : y < 5 || y > 10 ? '#e8c273' : '#b98c3e';
    if (rnd() > 0.9) c = shade(c, -14);
    put(x, y, c);
  }
  for (let x = 3; x < 14; x += 5) { put(x, 7, '#fff0b8'); put(x + 1, 7, '#7a5a1e'); }
}

function paintVoidEdge(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.9 ? '#3a2a5c' : n > 0.6 ? '#211832' : n > 0.3 ? '#171124' : '#0c0814');
  }
  for (let i = 0; i < 16; i++) {
    const x = Math.floor(rnd() * 16);
    put(x, 15, '#8d6bdb'); put(x, 14, '#4b3677');
  }
}

function paintLightstone(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.86 ? '#fff8d6' : n > 0.55 ? '#ffe9a8' : n > 0.22 ? '#f2cf74' : '#d9ae4f');
  }
  // Dark inlay border and a hot glowing core.
  for (let i = 0; i < TILE; i++) {
    put(i, 0, '#8a6a2e'); put(i, 15, '#8a6a2e'); put(0, i, '#8a6a2e'); put(15, i, '#8a6a2e');
  }
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5);
    put(x, y, d < 2.2 ? '#fffdf0' : d < 4.4 ? '#ffeeb2' : '#f3d47e');
  }
  for (let i = 0; i < 8; i++) put(1 + Math.floor(rnd() * 14), 1 + Math.floor(rnd() * 14), '#fffbdc');
}

function paintGlass(put, rnd) {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = rnd();
    put(x, y, n > 0.9 ? '#dff6ff' : n > 0.55 ? '#a9dfef' : n > 0.25 ? '#8ecfe4' : '#7bbdd4');
  }
  for (let i = 0; i < TILE; i++) {
    put(i, 0, '#e8fbff'); put(i, 15, '#5d8fa3'); put(0, i, '#e8fbff'); put(15, i, '#5d8fa3');
  }
  // Diagonal specular streaks through the panes.
  for (let s = 0; s < 3; s++) {
    let x = 2 + s * 4, y = 13;
    for (let i = 0; i < 6; i++) {
      put(x, y, i % 2 ? '#f4fdff' : '#cdf2ff');
      x += 1; y -= 2;
      if (x > 14 || y < 1) break;
    }
  }
  for (let i = 0; i < 6; i++) put(2 + Math.floor(rnd() * 12), 2 + Math.floor(rnd() * 12), '#ffffff');
}

export function buildAtlas() {
  if (atlasCanvas) return { canvas: atlasCanvas, texture: atlasTexture };
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS; canvas.height = ATLAS;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  paintTile(ctx, TILES.grassTop, 11, paintGrassTop);
  paintTile(ctx, TILES.grassSide, 23, (put, rnd) => paintGrassSide(put, rnd, false));
  paintTile(ctx, TILES.dirt, 37, paintDirt);
  paintTile(ctx, TILES.stone, 41, paintStone);
  paintTile(ctx, TILES.cobble, 53, paintCobble);
  paintTile(ctx, TILES.logSide, 61, paintLogSide);
  paintTile(ctx, TILES.logTop, 67, paintLogTop);
  paintTile(ctx, TILES.planks, 71, paintPlanks);
  paintTile(ctx, TILES.cloud, 83, (put, rnd) => paintCloud(put, rnd, false));
  paintTile(ctx, TILES.obsidian, 97, paintObsidian);
  paintTile(ctx, TILES.graviton, 101, paintGraviton);
  paintTile(ctx, TILES.zenith, 103, paintZenith);
  paintTile(ctx, TILES.leaves, 107, paintLeaves);
  paintTile(ctx, TILES.cloudDeep, 109, (put, rnd) => paintCloud(put, rnd, true));
  paintTile(ctx, TILES.trim, 113, paintTrim);
  paintTile(ctx, TILES.voidEdge, 127, paintVoidEdge);
  paintTile(ctx, TILES.lightstone, 131, paintLightstone);
  paintTile(ctx, TILES.glass, 137, paintGlass);

  atlasCanvas = canvas;
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.encoding = THREE.sRGBEncoding;
  tex.needsUpdate = true;
  atlasTexture = tex;
  return { canvas, texture: tex };
}

export function atlasCanvasRef() {
  return atlasCanvas;
}

// UV rect for a tile: [u0, v0, u1, v1] with a sub-texel inset so nearest
// sampling never bleeds into the neighbouring tile.
export function tileUV(index) {
  const col = index % COLS, row = Math.floor(index / COLS);
  const u0 = (col * TILE + 0.4) / ATLAS;
  const u1 = ((col + 1) * TILE - 0.4) / ATLAS;
  const v1 = 1 - (row * TILE + 0.4) / ATLAS;
  const v0 = 1 - ((row + 1) * TILE - 0.4) / ATLAS;
  return [u0, v0, u1, v1];
}

// A crisp 16x16 icon (data URL) cut from the atlas, used by the hotbar.
export function tileIcon(index, scale = 3) {
  const src = atlasCanvas || buildAtlas().canvas;
  const c = document.createElement('canvas');
  c.width = TILE; c.height = TILE;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const sx = (index % COLS) * TILE, sy = Math.floor(index / COLS) * TILE;
  ctx.drawImage(src, sx, sy, TILE, TILE, 0, 0, TILE, TILE);
  return c.toDataURL('image/png');
}
